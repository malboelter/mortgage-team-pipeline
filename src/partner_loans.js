/**
 * Loans tied to one referral partner, grouped by board status (Partner drawer → Loans section).
 *
 * Loans store a free-text referral name (loans.referral_name; vouchers.referral_contact), not a partner id.
 * Match = lower(trim(name)) against the partner's canonical name + every alias that maps to it
 * (partner_aliases + DEFAULT_PARTNER_ALIASES). Case-insensitive, trimmed.
 *
 * Cost: company D1 = 1 batch (aliases are loaded separately, as every partner route does) using the
 * expression index idx_loans_referral_norm
 * (`+team_match` keeps the planner off idx_loans_board_tab; EXPLAIN shows SEARCH USING INDEX idx_loans_referral_norm); vouchers D1 = 1 SELECT; +1 tiny loans-by-id SELECT only
 * when a matching closed voucher is linked to an Arive loan whose own referral name differs. No N+1.
 */
import { TEAM } from './team.js';
import { loadPartnerAliases, canonPartner } from './partner_aliases.js';
import { partnerNorm } from './partner_contacts.js';
import { effectiveTabCase, NOT_DELETED, deriveLastAction, attachLatestNotes } from './db.js';
import { applyVoucherTruth, ariveCloseDate, voucherCloseDate } from './voucher_link.js';
import { attachCalendarClosings } from './calendar_closings.js';
import { normalizeOccupancy } from './occupancy.js';

/** Pipeline order for the partner drawer groups (board tabs). */
export const PARTNER_LOAN_GROUP_ORDER = ['applications', 'preapprovals', 'construction', 'loan_setup', 'in_process', 'closed', 'hold', 'refi', 'dead'];

const loName = () => TEAM.lo.voucherName; // loan_officer value in the vouchers DB (LO_VOUCHER_NAME)

function lt(s) {
  return String(s == null ? '' : s).trim().toLowerCase();
}

/** Names that count as this partner: canonical + aliases (all, incl. one-word aliases like "Pat"). */
export function partnerMatchNames(name, aliases) {
  const canon = canonPartner(String(name || '').trim(), aliases);
  const list = [canon, String(name || '').trim()];
  const extra = (aliases && aliases.byCanon && aliases.byCanon[partnerNorm(canon)]) || [];
  for (const a of extra) list.push(a);
  const seen = new Set();
  const out = [];
  for (const n of list) {
    const k = lt(n);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(String(n).trim());
  }
  return { canon, names: out, keys: out.map(lt) };
}

function shapeArive(L, tab) {
  const closed = tab === 'closed';
  const d = closed ? (L.closing_date || ariveCloseDate(L)) : (L.est_closing_date ? String(L.est_closing_date).slice(0, 10) : null);
  return {
    id: L.id,
    source: L.source || 'arive',
    voucher_id: L.voucher_id || null,
    group: tab,
    borrower_name: L.borrower_name || null,
    borrower_first_name: L.borrower_first_name || null,
    co_borrower_first_name: L.co_borrower_first_name || null,
    co_borrower_last_name: L.co_borrower_last_name || null,
    stage: L.stage || null,
    board_tab: L.board_tab || null,
    loan_purpose: L.loan_purpose || null,
    lender: L.lender || null,
    lender_source: L.lender_source || null,
    base_loan_amount: L.base_loan_amount != null ? L.base_loan_amount : null,
    date: d || null,
    date_kind: closed ? 'close' : 'est',
    date_source: closed ? (L.closing_date_source || (d ? 'arive' : null)) : (L.est_closing_source || null),
    referral_name: L.referral_name || null,
    last_action: L.last_action || null,
    last_action_at: L.last_action_at || null,
    updated_at: L.updated_at || L.ingested_at || null,
  };
}

export async function getPartnerLoans(env, rawName) {
  const name = String(rawName || '').trim();
  if (!name) return { error: 'name required' };
  const db = env.DB;
  const aliases = await loadPartnerAliases(db);
  const { canon, names, keys } = partnerMatchNames(name, aliases);
  const ph = keys.map(() => '?').join(',');
  const cols = `loans.*, ${effectiveTabCase()} AS effective_tab`; // 99 + 1 = D1's 100-column cap; latest note attached separately
  const [loanRes, linkRes] = await db.batch([
    db.prepare(
      `SELECT ${cols} FROM loans
       WHERE lower(trim(referral_name)) IN (${ph}) AND +team_match = 1 AND ${NOT_DELETED}
       LIMIT 500`
    ).bind(...keys),
    db.prepare(`SELECT keep_loan_id, voucher_id, reason FROM loan_merges WHERE kind = 'arive_voucher'`),
  ]);
  let loans = loanRes.results || [];
  await attachLatestNotes(db, loans);
  const links = linkRes.results || [];
  const linkByLoan = new Map();
  const loanByVoucher = new Map();
  for (const l of links) {
    if (!linkByLoan.has(Number(l.keep_loan_id))) linkByLoan.set(Number(l.keep_loan_id), l);
    loanByVoucher.set(Number(l.voucher_id), l);
  }

  // Vouchers (read-only): closed loan-officer loans with this referral, plus vouchers linked to matched closed Arive loans
  let vouchers = [];
  const linkedVids = loans
    .filter((L) => L.effective_tab === 'closed' && linkByLoan.has(Number(L.id)))
    .map((L) => Number(linkByLoan.get(Number(L.id)).voucher_id));
  if (env.VOUCHERS_DB) {
    try {
      const idPh = linkedVids.length ? ` OR id IN (${linkedVids.map(() => '?').join(',')})` : '';
      const rows = (await env.VOUCHERS_DB.prepare(
        `SELECT id, borrower, loan_amount, closing_date, status, referral_contact, purchase_refinance, loan_type, state, investor, occupancy
         FROM loans
         WHERE loan_officer = ? AND (
           (lower(COALESCE(status,'')) = 'closed' AND lower(trim(referral_contact)) IN (${ph}))${idPh}
         )
         LIMIT 500`
      ).bind(loName(), ...keys, ...linkedVids).all()).results || [];
      vouchers = rows.map((r) => ({
        source: 'voucher', voucher_id: r.id, borrower_name: r.borrower, base_loan_amount: r.loan_amount,
        closing_date: r.closing_date, status: r.status, referral_name: r.referral_contact,
        loan_purpose: r.purchase_refinance, mortgage_type: r.loan_type, property_state: r.state, stage: 'VOUCHER_CLOSED',
        lender: r.investor ? String(r.investor).trim().slice(0, 200) || null : null,
        occupancy: normalizeOccupancy(r.occupancy),
      }));
    } catch (_) {
      vouchers = [];
    }
  }
  const vById = new Map(vouchers.map((v) => [Number(v.voucher_id), v]));

  // Matching closed vouchers linked to an Arive loan we don't have yet (its own referral name differs)
  const have = new Set(loans.map((L) => Number(L.id)));
  const keySet = new Set(keys);
  const extraIds = [];
  for (const v of vouchers) {
    const l = loanByVoucher.get(Number(v.voucher_id));
    if (l && !have.has(Number(l.keep_loan_id)) && keySet.has(lt(v.referral_name))) extraIds.push(Number(l.keep_loan_id));
  }
  if (extraIds.length) {
    const more = (await db.prepare(
      `SELECT ${cols} FROM loans WHERE id IN (${extraIds.map(() => '?').join(',')}) AND team_match = 1 AND ${NOT_DELETED}`
    ).bind(...extraIds).all()).results || [];
    loans = loans.concat(more);
  }

  try { await attachCalendarClosings(db, loans); } catch (_) { /* non-fatal */ }
  const out = [];
  const usedV = new Set();
  const loadedIds = new Set(loans.map((L) => Number(L.id)));
  for (const row of loans) {
    const derived = deriveLastAction(row.latest_note, row.latest_note_at, row.updated_at || row.ingested_at);
    let L = { ...row, last_action: derived.last_action, last_action_at: derived.last_action_at };
    const tab = PARTNER_LOAN_GROUP_ORDER.includes(row.effective_tab) ? row.effective_tab : 'applications';
    if (tab === 'closed') {
      const l = linkByLoan.get(Number(row.id));
      const v = l ? vById.get(Number(l.voucher_id)) : null;
      if (v) {
        usedV.add(Number(v.voucher_id));
        // Same precedence as the Closed board: manual > closed voucher > calendar > Arive
        L = applyVoucherTruth(L, v, /manual/i.test(l.reason || '') ? 'manual' : 'auto');
      } else {
        L.closing_date = L.resolved_closing_date || ariveCloseDate(L);
        L.closing_date_source = L.resolved_closing_source || (L.closing_date ? 'arive' : null);
      }
    }
    out.push(shapeArive(L, tab));
  }
  // Voucher-only closed loans (not linked to any Arive loan) — read-only rows
  for (const v of vouchers) {
    const vid = Number(v.voucher_id);
    const lk = loanByVoucher.get(vid);
    // Skip when the voucher's Arive loan is already listed; a link to a deleted / non-team loan falls back to the voucher row
    if (usedV.has(vid) || (lk && loadedIds.has(Number(lk.keep_loan_id)))) continue;
    if (lt(v.status) !== 'closed' || !keySet.has(lt(v.referral_name))) continue;
    const vc = voucherCloseDate(v);
    out.push({
      id: null, source: 'voucher', voucher_id: vid, group: 'closed',
      borrower_name: v.borrower_name || null, stage: 'VOUCHER_CLOSED', board_tab: null,
      loan_purpose: v.loan_purpose || null, lender: v.lender || null, lender_source: v.lender ? 'voucher' : null,
      base_loan_amount: v.base_loan_amount != null ? v.base_loan_amount : null,
      date: vc.date || null, date_kind: 'close', date_source: vc.date ? 'voucher' : null,
      referral_name: v.referral_name || null, last_action: 'Funding Voucher', last_action_at: null, updated_at: null,
    });
  }

  const gIdx = (g) => PARTNER_LOAN_GROUP_ORDER.indexOf(g);
  out.sort((a, b) => {
    const gd = gIdx(a.group) - gIdx(b.group);
    if (gd) return gd;
    // Closed / Dead: newest first; open stages: soonest est. close first, then most recently updated
    const da = a.date || '', dbb = b.date || '';
    if (a.group === 'closed' || a.group === 'dead') return dbb < da ? -1 : dbb > da ? 1 : 0;
    if (da && dbb && da !== dbb) return da < dbb ? -1 : 1;
    if (da && !dbb) return -1;
    if (!da && dbb) return 1;
    const ua = a.updated_at || '', ub = b.updated_at || '';
    return ub < ua ? -1 : ub > ua ? 1 : 0;
  });
  const counts = {};
  for (const g of PARTNER_LOAN_GROUP_ORDER) counts[g] = 0;
  for (const L of out) counts[L.group] = (counts[L.group] || 0) + 1;
  return {
    partner: canon,
    match_names: names,
    order: PARTNER_LOAN_GROUP_ORDER,
    counts,
    total: out.length,
    arive_count: out.filter((x) => x.source !== 'voucher').length,
    voucher_only_count: out.filter((x) => x.source === 'voucher').length,
    loans: out,
  };
}
