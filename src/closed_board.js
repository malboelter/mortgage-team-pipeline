/**
 * Closed Loans board helpers: show one row per actual loan.
 * Match by voucher id, normalized Arive loan id / loan number, borrower +
 * property address, or household name + close within 45 days. Collapse
 * stub-only repeats and duplicate Arive rows of the same loan. Keep
 * genuine second loans (different property, or closes more than ~45 days
 * apart, or a refinance after a purchase). Does not delete loans, todos,
 * or stubs; hidden ids are unioned onto the surviving row as
 * board_alias_loan_ids.
 */

import { householdPeople } from './voucher_link.js';

export function isVoucherStub(L) {
  if (!L) return false;
  const aid = String(L.arive_loan_id || '');
  if (aid.startsWith('voucher:') || aid.startsWith('import:')) return true;
  return String(L.source || '') === 'voucher' && !aid;
}

/** Canonical Arive loan id so backfill vs Status Updated zaps hit the same row. */
export function normalizeAriveLoanId(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^(voucher|import):/i.test(s)) return s;
  const stripped = s.replace(/^(arive[-_]?loan[-_]?|arive[-_]?|loan[-_]?)/i, '').trim();
  const digits = stripped.replace(/[\s-]/g, '');
  if (/^\d+$/.test(digits)) return digits;
  return stripped || s;
}

function firstsOverlap(a, b) {
  for (const x of a || []) {
    for (const y of b || []) {
      if (!x || !y || String(x).length < 2 || String(y).length < 2) continue;
      const xs = String(x).toLowerCase();
      const ys = String(y).toLowerCase();
      if (xs === ys) return true;
      if (xs.length >= 3 && ys.length >= 3 && (xs.startsWith(ys) || ys.startsWith(xs))) return true;
    }
  }
  return false;
}

/** Same household: shared last name plus overlapping first name. */
export function householdNamesMatch(a, b) {
  const pa = householdPeople(a);
  const pb = householdPeople(b);
  if (!pa.length || !pb.length) {
    const na = String(a || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const nb = String(b || '').toLowerCase().replace(/\s+/g, ' ').trim();
    return !!na && na === nb;
  }
  const lasts = new Set(pa.map((p) => p.last));
  if (!pb.some((p) => lasts.has(p.last))) return false;
  return pa.some((x) => pb.some((y) => x.last === y.last && firstsOverlap(x.first, y.first)));
}

function normName(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function closeYmd(L) {
  const raw = L && (L.closing_date || L.resolved_closing_date || L.est_closing_date || L.estimated_funding_date || '');
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(raw));
  return m ? m[1] : '';
}

function amount(L) {
  const n = Number(L && L.base_loan_amount);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

export function stubVoucherId(L) {
  const m = /^voucher:(\d+)$/i.exec(String((L && L.arive_loan_id) || ''));
  if (m) return Number(m[1]);
  if (L && L.voucher_id != null && Number(L.voucher_id) > 0) return Number(L.voucher_id);
  return null;
}

function dayDiff(a, b) {
  if (!a || !b) return null;
  const x = Date.parse(a + 'T12:00:00Z');
  const y = Date.parse(b + 'T12:00:00Z');
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return Math.abs(Math.round((x - y) / 86400000));
}

/** True when two rows look like the same closing, not a later/prior file. */
export function sameClosing(a, b) {
  const da = closeYmd(a);
  const db = closeYmd(b);
  if (da && db && da === db) return true;
  const aa = amount(a);
  const ab = amount(b);
  if (aa != null && ab != null && aa === ab) {
    if (!da || !db) return true;
    const d = dayDiff(da, db);
    return d != null && d <= 14;
  }
  return false;
}

function normAddr(L) {
  if (!L) return '';
  const parts = [
    L.property_address || L.address || '',
    L.property_city || L.city || '',
    L.property_postal || L.zip || L.property_zip || '',
  ];
  return parts
    .join(' ')
    .toLowerCase()
    .replace(/[.,#]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b(st|street|ave|avenue|rd|road|ln|lane|dr|drive|blvd|way|ct|court|cir|circle)\b/g, '')
    .trim();
}

function isRefi(L) {
  return /refi/i.test(String((L && (L.loan_purpose || L.purpose || L.purchase_refinance)) || ''));
}

/**
 * True when two Closed-board rows are the same actual loan (not a later file).
 */
export function sameActualLoan(a, b) {
  if (!a || !b) return false;
  const va = stubVoucherId(a) || (Number(a.voucher_id) > 0 ? Number(a.voucher_id) : 0);
  const vb = stubVoucherId(b) || (Number(b.voucher_id) > 0 ? Number(b.voucher_id) : 0);
  if (va && vb && va === vb) return true;

  const ia = !isVoucherStub(a) ? normalizeAriveLoanId(a.arive_loan_id) : '';
  const ib = !isVoucherStub(b) ? normalizeAriveLoanId(b.arive_loan_id) : '';
  if (ia && ib && ia === ib) return true;

  const lnA = String(a.loan_number || a.loanNumber || '').replace(/\s+/g, '');
  const lnB = String(b.loan_number || b.loanNumber || '').replace(/\s+/g, '');
  if (lnA && lnB && lnA === lnB) return true;

  if (!householdNamesMatch(a.borrower_name, b.borrower_name)) return false;

  const addrA = normAddr(a);
  const addrB = normAddr(b);
  if (addrA && addrB) {
    return addrA === addrB;
  }

  const da = closeYmd(a);
  const db = closeYmd(b);
  if (da && db) {
    const d = dayDiff(da, db);
    // Same closing window: collapse even if Purchase/Refinance labels disagree.
    if (d != null && d <= 45) return true;
    return false;
  }
  // A later refinance after a purchase (or any later file) when dates are missing.
  if (isRefi(a) !== isRefi(b) && (isRefi(a) || isRefi(b))) return false;
  const aa = amount(a);
  const ab = amount(b);
  if (aa != null && ab != null && aa === ab) return true;
  return false;
}

function sortKey(L) {
  return closeYmd(L) || String((L && (L.updated_at || L.ingested_at)) || '').slice(0, 10);
}

function byRecent(a, b) {
  const ka = sortKey(a);
  const kb = sortKey(b);
  if (ka !== kb) return kb < ka ? -1 : 1;
  return Number(b.id || 0) - Number(a.id || 0);
}

function loanScore(L) {
  let s = 0;
  if (!isVoucherStub(L)) s += 100;
  const tab = String((L && (L.effective_tab || L.board_tab)) || '').toLowerCase();
  if (tab === 'dead') s -= 50;
  else if (tab === 'closed' || !tab) s += 10;
  if (Number(L && L.team_match) === 1) s += 5;
  if (normAddr(L)) s += 2;
  if (L && L.source === 'arive+voucher') s += 3;
  return s;
}

function pickSurvivor(group) {
  return group.slice().sort((a, b) => {
    const ds = loanScore(b) - loanScore(a);
    if (ds) return ds;
    // Prefer the earlier/original row when scores tie so a later zap id format does not replace it.
    const ta = String((a && (a.ingested_at || a.updated_at)) || '');
    const tb = String((b && (b.ingested_at || b.updated_at)) || '');
    if (ta && tb && ta !== tb) return ta < tb ? -1 : 1;
    return (Number(a && a.id) || 0) - (Number(b && b.id) || 0);
  })[0];
}

/**
 * @param {object[]} loans closed-tab rows (Arive + stubs, after voucher merge)
 * @param {Array<{keep_loan_id, voucher_id}>} [links]
 * @returns {{ loans, hidden, aliasIds, total, hidden_count, arive_count, stub_count }}
 */
export function dedupeClosedBoardLoans(loans, links = []) {
  const list = Array.isArray(loans) ? loans.filter(Boolean) : [];
  const n = list.length;
  const parent = list.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const uni = (i, j) => {
    const a = find(i);
    const b = find(j);
    if (a !== b) parent[a] = b;
  };

  const byId = new Map();
  list.forEach((L, i) => {
    if (L && L.id != null) byId.set(Number(L.id), i);
  });
  for (const l of links || []) {
    const hostIdx = byId.get(Number(l.keep_loan_id));
    const vid = Number(l.voucher_id);
    if (hostIdx == null || !vid) continue;
    list.forEach((L, i) => {
      if (stubVoucherId(L) === vid || Number(L.voucher_id) === vid) uni(hostIdx, i);
    });
  }

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (sameActualLoan(list[i], list[j])) uni(i, j);
    }
  }

  const groups = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(list[i]);
  }

  const visible = [];
  const hidden = [];
  const aliasIds = {};
  for (const g of groups.values()) {
    const keep = pickSurvivor(g);
    visible.push(keep);
    const others = g.filter((L) => L !== keep);
    for (const h of others) {
      hidden.push(h);
      if (keep && keep.id && h && h.id) {
        if (!aliasIds[keep.id]) aliasIds[keep.id] = [];
        aliasIds[keep.id].push(Number(h.id));
      }
    }
    if (keep && keep.id && aliasIds[keep.id]) keep.board_alias_loan_ids = aliasIds[keep.id];
  }

  const real = visible.filter((L) => !isVoucherStub(L));
  const stubs = visible.filter((L) => isVoucherStub(L));
  real.sort(byRecent);
  stubs.sort(byRecent);
  const out = real.concat(stubs);
  return {
    loans: out,
    hidden,
    aliasIds,
    total: out.length,
    hidden_count: hidden.length,
    arive_count: real.length,
    stub_count: stubs.length,
  };
}

export function paginateClosedBoard(deduped, { offset = 0, limit = 200 } = {}) {
  const all = (deduped && deduped.loans) || [];
  const off = Math.max(0, Number(offset) || 0);
  const lim = Math.min(Math.max(Number(limit) || 200, 1), 500);
  // First page always includes every real Arive loan, then newest stubs.
  let end = off + lim;
  if (off === 0 && deduped && deduped.arive_count && end < deduped.arive_count) {
    end = deduped.arive_count;
  }
  const slice = all.slice(off, end);
  return {
    loans: slice,
    offset: off,
    shown: slice.length,
    total: all.length,
    has_more: end < all.length,
    next_offset: end,
    hidden_count: deduped ? deduped.hidden_count : 0,
    arive_count: deduped ? deduped.arive_count : 0,
    stub_count: deduped ? deduped.stub_count : 0,
    aliasIds: (deduped && deduped.aliasIds) || {},
  };
}
