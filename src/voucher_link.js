import { TEAM } from './team.js';
import { normalizeOccupancy } from './occupancy.js';
import { voucherTermFields, effectiveTerms, VOUCHER_TERM_COLUMNS } from './loan_terms.js';
/**
 * Auto-link team Closed Loans (Arive) to their Funding Voucher (VOUCHERS_DB, read-only).
 * Links live in company D1 loan_merges (kind 'arive_voucher'); a user "unlink" stores
 * kind 'arive_voucher_reject' so auto-matching never re-creates that pair.
 * Match: borrower last name (required) + loan amount + close date (+ first name).
 * Vouchers have no property address, so address is not used.
 */
const loName = () => TEAM.lo.voucherName; // loan_officer value in the vouchers DB (LO_VOUCHER_NAME)

/** Close date from a voucher: voucher Closing Date (all purposes). */
export function voucherCloseDate(v) {
  const close = v && v.closing_date ? String(v.closing_date).slice(0, 10) : null;
  return { date: close, basis: close ? 'closing' : null };
}

function norm(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9&,]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** [{first:[tokens], last}] people in a household name ("Rufus & Mary Jo Testerton", "Testerton, Rufus"). */
export function householdPeople(raw) {
  let s = norm(raw);
  if (!s) return [];
  if (!s.includes('&') && (s.match(/,/g) || []).length === 1) {
    const [l, f] = s.split(',').map((x) => x.trim());
    s = (f + ' ' + l).trim();
  }
  s = s.replace(/,/g, ' ');
  const parts = s.split(/\s*(?:&|\band\b|\+)\s*/).map((p) => p.split(' ').filter((t) => t && !/^(jr|sr|ii|iii|iv)$/.test(t))).filter((p) => p.length);
  if (!parts.length) return [];
  const lastOfAll = parts[parts.length - 1].length >= 2 ? parts[parts.length - 1][parts[parts.length - 1].length - 1] : null;
  return parts.map((p) => (p.length >= 2 ? { first: p.slice(0, -1), last: p[p.length - 1] } : { first: p, last: lastOfAll })).filter((x) => x.last);
}

function firstsMatch(a, b) {
  for (const x of a) for (const y of b) {
    if (x.length < 2 || y.length < 2) continue;
    if (x === y) return true;
    if (x.length >= 3 && y.length >= 3 && (x.startsWith(y) || y.startsWith(x))) return true;
  }
  return false;
}

export function ariveCloseDate(a) {
  const d = a.est_closing_date || a.estimated_funding_date || null;
  return d ? String(d).slice(0, 10) : null;
}

function dayDiff(a, b) {
  const x = Date.parse(String(a).slice(0, 10));
  const y = Date.parse(String(b).slice(0, 10));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return Math.abs(Math.round((x - y) / 86400000));
}

/** Score one voucher for one Arive loan. null when last names don't overlap. */
export function scoreVoucher(a, v) {
  const pa = householdPeople(a.borrower_name);
  const pv = householdPeople(v.borrower_name);
  if (!pa.length || !pv.length) return null;
  const lastA = new Set(pa.map((p) => p.last));
  if (!pv.some((p) => lastA.has(p.last))) return null;
  const reasons = ['Last Name'];
  let score = 1;
  const first = pa.some((x) => pv.some((y) => x.last === y.last && firstsMatch(x.first, y.first)))
    || firstsMatch(pa.flatMap((p) => p.first), pv.flatMap((p) => p.first));
  if (first) { score += 1; reasons.push('First Name'); }
  const am = Number(a.base_loan_amount);
  const vm = Number(v.base_loan_amount);
  let amountKind = null;
  if (am > 0 && vm > 0) {
    const diff = Math.abs(am - vm);
    const pct = diff / Math.max(am, vm);
    if (diff <= 1) { score += 3; amountKind = 'exact'; reasons.push('Amount'); }
    else if (pct <= 0.01) { score += 2; amountKind = 'close'; reasons.push('Amount ±1%'); }
    else if (pct <= 0.05) { score += 1; amountKind = 'near'; reasons.push('Amount ±5%'); }
    else if (pct > 0.15) { score -= 2; amountKind = 'far'; }
  }
  const ad = ariveCloseDate(a);
  const dd = ad && v.closing_date ? dayDiff(ad, v.closing_date) : null;
  if (dd != null) {
    if (dd <= 10) { score += 2; reasons.push('Close Date'); }
    else if (dd <= 45) { score += 1; reasons.push('Close Date ±45 Days'); }
    else if (dd > 120) score -= 3;
  }
  return { score, reasons, amountKind, dayDiff: dd, first };
}

function confident(best, second) {
  if (!best || best.s.score < 4) return false;
  // A single exact-amount voucher beats near-amount ones (repeat clients refinancing)
  const exactWins = best.s.amountKind === 'exact' && (!second || second.s.amountKind !== 'exact');
  if (second && best.s.score - second.s.score < 2 && !exactWins) return false;
  const strongAmt = best.s.amountKind === 'exact' || best.s.amountKind === 'close';
  const strongDate = best.s.dayDiff != null && best.s.dayDiff <= 10;
  return strongAmt || (best.s.first && strongDate);
}

/** Ranked candidates for one loan (excluding vouchers in `taken`, and rejected pairs). */
export function rankCandidates(a, vouchers, taken, rejected) {
  const out = [];
  for (const v of vouchers || []) {
    if (taken && taken.has(Number(v.voucher_id))) continue;
    if (rejected && rejected.has(a.id + ':' + v.voucher_id)) continue;
    const s = scoreVoucher(a, v);
    if (s) out.push({ v, s });
  }
  out.sort((x, y) => y.s.score - x.s.score || (x.s.dayDiff ?? 9999) - (y.s.dayDiff ?? 9999));
  return out;
}

export async function listTeamVouchersAll(vdb, { limit = 800 } = {}) {
  if (!vdb) return [];
  const rows = (await vdb.prepare(
    `SELECT id, borrower, loan_amount, closing_date, status, referral_contact, purchase_refinance, loan_type, state, lead_source, date_paid, investor, occupancy, ${VOUCHER_TERM_COLUMNS}
     FROM loans WHERE loan_officer = ? ORDER BY closing_date DESC, id DESC LIMIT ?`
  ).bind(loName(), limit).all()).results || [];
  return rows.map((r) => ({
    source: 'voucher', voucher_id: r.id, borrower_name: r.borrower, base_loan_amount: r.loan_amount,
    closing_date: r.closing_date, status: r.status, referral_name: r.referral_contact,
    loan_purpose: r.purchase_refinance, mortgage_type: r.loan_type, property_state: r.state,
    lead_source: r.lead_source, date_paid: r.date_paid, stage: 'VOUCHER_CLOSED',
    lender: r.investor ? String(r.investor).trim().slice(0, 200) || null : null,
    occupancy: normalizeOccupancy(r.occupancy),
    ...voucherTermFields(r),
  }));
}

export async function loadVoucherLinkState(db) {
  const links = [];
  const rejected = new Set();
  try {
    const rows = (await db.prepare(`SELECT kind, keep_loan_id, voucher_id, reason FROM loan_merges WHERE kind IN ('arive_voucher','arive_voucher_reject')`).all()).results || [];
    for (const r of rows) {
      if (r.kind === 'arive_voucher') links.push(r);
      else rejected.add(Number(r.keep_loan_id) + ':' + Number(r.voucher_id));
    }
  } catch (_) { /* table missing */ }
  return { links, rejected };
}

/**
 * Link unlinked closed Arive loans to a voucher when the match is confident.
 * Returns { links, status: { [loanId]: { status: 'linked'|'ambiguous'|'none', how, candidates } }, created }.
 */
export async function autoLinkClosedLoans(db, ariveClosed, vouchers) {
  const { links, rejected } = await loadVoucherLinkState(db);
  const byLoan = new Map(links.map((l) => [Number(l.keep_loan_id), l]));
  const taken = new Set(links.map((l) => Number(l.voucher_id)));
  const status = {};
  const vIds = new Set((vouchers || []).map((v) => Number(v.voucher_id)));
  const created = [];
  // Pass 1: collect confident picks; skip vouchers wanted by two loans.
  const picks = [];
  for (const a of ariveClosed || []) {
    const l = byLoan.get(Number(a.id));
    if (l) {
      status[a.id] = { status: vIds.has(Number(l.voucher_id)) ? 'linked' : 'linked_missing', how: /manual/i.test(l.reason || '') ? 'manual' : 'auto', voucher_id: Number(l.voucher_id) };
      continue;
    }
    const ranked = rankCandidates(a, vouchers, taken, rejected);
    const strong = ranked.filter((c) => c.s.score >= 3);
    if (confident(ranked[0], ranked[1])) picks.push({ a, c: ranked[0] });
    else status[a.id] = { status: strong.length ? 'ambiguous' : 'none', candidates: strong.length };
  }
  const wanted = new Map();
  for (const p of picks) wanted.set(p.c.v.voucher_id, (wanted.get(p.c.v.voucher_id) || 0) + 1);
  for (const p of picks) {
    if (wanted.get(p.c.v.voucher_id) > 1) { status[p.a.id] = { status: 'ambiguous', candidates: 2 }; continue; }
    const reason = 'Auto: ' + p.c.s.reasons.join(' + ');
    try {
      const r = await db.prepare(
        `INSERT OR IGNORE INTO loan_merges (kind, keep_loan_id, voucher_id, reason, details, created_by) VALUES ('arive_voucher', ?, ?, ?, ?, 'auto-link')`
      ).bind(Number(p.a.id), Number(p.c.v.voucher_id), reason, JSON.stringify({ score: p.c.s.score, day_diff: p.c.s.dayDiff, amount: p.c.s.amountKind })).run();
      if (r && r.meta && r.meta.changes === 0) { status[p.a.id] = { status: 'ambiguous', candidates: 1 }; continue; }
    } catch (_) { status[p.a.id] = { status: 'ambiguous', candidates: 1 }; continue; }
    const link = { kind: 'arive_voucher', keep_loan_id: Number(p.a.id), voucher_id: Number(p.c.v.voucher_id), reason };
    links.push(link);
    taken.add(Number(p.c.v.voucher_id));
    created.push(link);
    status[p.a.id] = { status: 'linked', how: 'auto', voucher_id: link.voucher_id };
  }
  return { links, status, created };
}

/** Manual link (replaces any existing link for the loan; voucher must not be linked to another loan). */
export async function setManualVoucherLink(db, loanId, voucherId, userEmail) {
  const lid = Number(loanId);
  const vid = Number(voucherId);
  if (!lid || !vid) return { ok: false, error: 'loan and voucher required' };
  const other = await db.prepare(`SELECT keep_loan_id FROM loan_merges WHERE kind = 'arive_voucher' AND voucher_id = ?`).bind(vid).first();
  if (other && Number(other.keep_loan_id) !== lid) return { ok: false, error: 'That voucher is already linked to another loan' };
  await db.batch([
    db.prepare(`DELETE FROM loan_merges WHERE kind = 'arive_voucher' AND keep_loan_id = ?`).bind(lid),
    db.prepare(`DELETE FROM loan_merges WHERE kind = 'arive_voucher_reject' AND keep_loan_id = ? AND voucher_id = ?`).bind(lid, vid),
    db.prepare(`INSERT INTO loan_merges (kind, keep_loan_id, voucher_id, reason, created_by) VALUES ('arive_voucher', ?, ?, 'Manual link', ?)`).bind(lid, vid, userEmail || null),
  ]);
  return { ok: true };
}

/** Unlink; remembers the pair so auto-link won't recreate it. */
export async function removeVoucherLink(db, loanId, userEmail) {
  const lid = Number(loanId);
  const cur = await db.prepare(`SELECT voucher_id FROM loan_merges WHERE kind = 'arive_voucher' AND keep_loan_id = ?`).bind(lid).first();
  if (!cur) return { ok: true, removed: false };
  await db.batch([
    db.prepare(`DELETE FROM loan_merges WHERE kind = 'arive_voucher' AND keep_loan_id = ?`).bind(lid),
    db.prepare(`INSERT INTO loan_merges (kind, keep_loan_id, voucher_id, reason, created_by) VALUES ('arive_voucher_reject', ?, ?, 'Unlinked by user', ?)`).bind(lid, Number(cur.voucher_id), userEmail || null),
  ]);
  return { ok: true, removed: true, voucher_id: Number(cur.voucher_id) };
}

/** Voucher values are the source of truth; Arive fills gaps. */
export function applyVoucherTruth(a, v, how) {
  return {
    ...a,
    // Occupancy precedence: manual > voucher > Arive
    ...(a.occupancy_source === 'manual' && a.occupancy_type ? {} : v.occupancy ? { occupancy_type: v.occupancy, occupancy_source: 'voucher' } : {}),
    // Rate / FICO / Construction / Doctor / State: manual > voucher > Arive
    ...effectiveTerms(a, v),
    source: 'arive+voucher',
    voucher_id: v.voucher_id,
    voucher_link: how || 'auto',
    voucher_status: v.status || null,
    voucher_borrower_name: v.borrower_name,
    voucher_closing_date: v.closing_date,
    voucher_referral: v.referral_name,
    arive_loan_amount: a.base_loan_amount,
    arive_closing_date: ariveCloseDate(a),
    arive_referral_name: a.referral_name || null,
    base_loan_amount: v.base_loan_amount != null && Number(v.base_loan_amount) > 0 ? v.base_loan_amount : a.base_loan_amount,
    // Close date: manual > closed funding voucher > calendar event > Arive.
    // Projected vouchers are estimates, not official close dates. A stored
    // manual value is never written back to loans and always stays official,
    // even when a newer calendar event differs (manual_stale flags the hint).
    ...(() => {
      const manual = a.est_closing_source === 'manual' && a.est_closing_date ? String(a.est_closing_date).slice(0, 10) : null;
      const vc = voucherCloseDate(v);
      const st = String((v && (v.status || v.voucher_status)) || '').trim().toLowerCase();
      const voucherClosed = vc.date && (st === 'closed' || st === 'funded' || st === 'paid' || st === 'commission paid');
      const cal = a.calendar_closing_date ? String(a.calendar_closing_date).slice(0, 10) : null;
      const calAt = a.calendar_event_start_at || a.event_start_at || a.calendar_derived_at || '';
      const manualAt = a.manual_closing_set_at || '';
      const manualStale = !!(manual && cal && manual !== cal && (!manualAt || (calAt && String(calAt) > String(manualAt))));
      const fund = a.estimated_funding_date ? String(a.estimated_funding_date).slice(0, 10) : null;
      const ariveOnly = fund || (a.est_closing_source !== 'manual' && a.est_closing_date ? String(a.est_closing_date).slice(0, 10) : null);
      if (manual) return { closing_date: manual, closing_date_source: 'manual', closing_date_basis: 'manual', manual_closing_stale: manualStale };
      if (voucherClosed) return { closing_date: vc.date, closing_date_source: 'voucher', closing_date_basis: vc.basis };
      if (cal) return { closing_date: cal, closing_date_source: 'calendar', closing_date_basis: 'calendar' };
      if (ariveOnly) return { closing_date: ariveOnly, closing_date_source: 'arive', closing_date_basis: 'arive' };
      const ad = ariveCloseDate(a);
      return { closing_date: ad, closing_date_source: ad ? 'arive' : null, closing_date_basis: ad ? 'arive' : null };
    })(),
    referral_name: v.referral_name || a.referral_name || null,
    loan_purpose: v.loan_purpose || a.loan_purpose,
    mortgage_type: v.mortgage_type || a.mortgage_type,
    lead_source: v.lead_source || null,
    date_paid: v.date_paid || null,
    merge_match: how || 'auto',
    // Lender precedence for closed loans: manual override > voucher (investor) > Arive
    arive_lender: a.lender || null,
    voucher_lender: v.lender || null,
    lender: (a.lender_source === 'manual' && a.lender) ? a.lender : (v.lender || a.lender || null),
    lender_source: (a.lender_source === 'manual' && a.lender) ? 'manual' : (v.lender ? 'voucher' : (a.lender ? (a.lender_source || 'arive') : null)),
  };
}
