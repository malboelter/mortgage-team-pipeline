/**
 * Loan terms for CRM filters: Interest Rate, FICO, Construction Loan, Doctor Loan, State.
 * Precedence: manual drawer edit (loans.*_manual) > linked Funding Voucher (VOUCHERS_DB, read-only)
 *             > Arive webhook (loans.interest_rate_arive / fico_arive / property_state).
 * Rates are stored and returned as percent numbers (6.875). Vouchers store fractions (0.06875).
 * CPU: pure in-memory mapping; no extra queries (the voucher SELECTs already exist).
 */

const STATES = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT',
  delaware: 'DE', 'district of columbia': 'DC', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL',
  indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD',
  massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT',
  nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA',
  'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT',
  vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY',
};
const CODES = new Set(Object.values(STATES));

/** 'Minnesota' / 'mn' / 'MN ' -> 'MN'; unknown -> null. */
export function normalizeState(s) {
  const t = String(s == null ? '' : s).trim();
  if (!t) return null;
  const up = t.toUpperCase();
  if (up.length === 2 && CODES.has(up)) return up;
  return STATES[t.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim()] || null;
}

/** 0.06875 -> 6.875, 6.875 -> 6.875, '6.875%' -> 6.875. Outside 0.5–20% -> null. */
export function normalizeRate(v) {
  if (v == null || v === '') return null;
  let n = Number(String(v).replace(/[%\s,]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 0.5) n = n * 100;
  n = Math.round(n * 10000) / 10000;
  return n >= 0.5 && n <= 20 ? n : null;
}

export function normalizeFico(v) {
  if (v == null || v === '') return null;
  const n = Math.round(Number(String(v).replace(/[^\d.]/g, '')));
  return Number.isFinite(n) && n >= 300 && n <= 850 ? n : null;
}

function flag(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const s = String(v).trim().toLowerCase();
  if (['1', 'y', 'yes', 'true'].includes(s)) return 1;
  if (['0', 'n', 'no', 'false'].includes(s)) return 0;
  return null;
}

/** Voucher row (raw SELECT columns) -> term fields used by both voucher mappers. */
export function voucherTermFields(r) {
  return {
    interest_rate: normalizeRate(r.interest_rate),
    fico: normalizeFico(r.fico),
    construction_loan: r.construction_loan == null ? null : (Number(r.construction_loan) ? 1 : 0),
    doctor_loan: r.doctor_loan == null ? null : (Number(r.doctor_loan) ? 1 : 0),
    product_type: r.product_type ? String(r.product_type).trim() || null : null,
    state_code: normalizeState(r.state),
  };
}

export const VOUCHER_TERM_COLUMNS = 'interest_rate, fico, construction_loan, doctor_loan, product_type';

/**
 * Effective terms for an Arive (company D1) loan, optionally with its linked voucher v
 * (mapped by listTeamVouchersAll / listTeamClosedVoucherLoans).
 */
export function effectiveTerms(a, v) {
  const out = {};
  const pick = (manual, voucher, arive) => {
    if (manual != null && manual !== '') return { val: manual, src: 'manual' };
    if (voucher != null && voucher !== '') return { val: voucher, src: 'voucher' };
    if (arive != null && arive !== '') return { val: arive, src: 'arive' };
    return { val: null, src: null };
  };
  const r = pick(normalizeRate(a && a.interest_rate_manual), v ? v.interest_rate : null, normalizeRate(a && a.interest_rate_arive));
  out.interest_rate = r.val; out.interest_rate_source = r.src;
  const f = pick(normalizeFico(a && a.fico_manual), v ? v.fico : null, normalizeFico(a && a.fico_arive));
  out.fico = f.val; out.fico_source = f.src;
  const c = pick(a && a.construction_manual != null ? Number(a.construction_manual) : null, v ? v.construction_loan : null, null);
  out.construction_loan = c.val; out.construction_source = c.src;
  // Construction Loan board tab counts as construction when nothing else says so
  if (out.construction_loan == null && a && String(a.board_tab || '').toLowerCase() === 'construction') { out.construction_loan = 1; out.construction_source = 'board'; }
  const d = pick(a && a.doctor_manual != null ? Number(a.doctor_manual) : null, v ? v.doctor_loan : null, null);
  out.doctor_loan = d.val; out.doctor_source = d.src;
  // State: voucher > Arive property_state (no manual state field; the drawer edits the address in Arive)
  const ariveState = normalizeState(a && a.property_state);
  const vs = v ? v.state_code || normalizeState(v.property_state) : null;
  out.state_code = vs || ariveState || null;
  out.state_source = vs ? 'voucher' : (ariveState ? 'arive' : null);
  if (v && v.product_type) out.product_type = v.product_type;
  return out;
}

/**
 * True when a loan type / purpose / program / product string looks like construction,
 * construction-to-perm, a one-time close, or a lot/build (or lot) loan.
 */
export function looksLikeConstructionText(...vals) {
  const t = vals
    .filter((v) => v != null && String(v).trim())
    .map((v) => String(v))
    .join(' ')
    .toLowerCase()
    .replace(/[_]+/g, ' ');
  if (!t) return false;
  if (/\bconstruction(?:\s*[-\/to]+\s*perm(?:anent)?)?\b/.test(t)) return true;
  if (/\bone[\s-]*time[\s-]*close\b/.test(t) || /\b1[\s-]*time[\s-]*close\b/.test(t)) return true;
  if (/\blot\s*(?:\/|&|and)\s*build\b/.test(t) || /\blot[\s-]+(?:loan|build)\b/.test(t)) return true;
  return false;
}

/**
 * Construction loan for 6-month check-in (and similar): manual Construction Loan
 * flag wins, then voucher construction flag, Construction Loan board tab, then
 * Arive/voucher type, purpose, program, or product text.
 */
export function isConstructionLoan(loan, voucher) {
  if (loan && loan.construction_manual != null && String(loan.construction_manual).trim() !== '') {
    return Number(loan.construction_manual) === 1;
  }
  if (loan && Number(loan.construction_loan) === 1) return true;
  if (voucher && Number(voucher.construction_loan) === 1) return true;
  if (loan && String(loan.board_tab || '').toLowerCase() === 'construction') return true;
  return looksLikeConstructionText(
    loan && loan.mortgage_type,
    loan && loan.loan_purpose,
    loan && (loan.loan_program || loan.program),
    loan && loan.product_type,
    voucher && (voucher.loan_type || voucher.mortgage_type),
    voucher && voucher.product_type,
    voucher && (voucher.loan_purpose || voucher.purchase_refinance),
    voucher && (voucher.loan_program || voucher.program)
  );
}

/** Arive webhook: noteRate / estimatedFICO (and common aliases). Returns {} when absent. */
const nk = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
const RATE_KEYS = ['noteRate', 'interestRate', 'noteRatePercent', 'rate', 'lockedRate'].map(nk);
const FICO_KEYS = ['estimatedFICO', 'creditScore', 'fico', 'ficoScore', 'qualifyingFico', 'qualifyingCreditScore', 'representativeFico', 'loanFico'].map(nk);
export function extractAriveTerms(body) {
  if (!body || typeof body !== 'object') return {};
  const out = {};
  for (const o of [body, body.data, body.loan]) {
    if (!o || typeof o !== 'object') continue;
    const flat = Object.create(null);
    for (const [k, v] of Object.entries(o)) if (v != null && v !== '' && typeof v !== 'object') flat[nk(k)] = v;
    if (out.rate == null) for (const k of RATE_KEYS) { const n = normalizeRate(flat[k]); if (n != null) { out.rate = n; break; } }
    if (out.fico == null) for (const k of FICO_KEYS) { const n = normalizeFico(flat[k]); if (n != null) { out.fico = n; break; } }
  }
  return out;
}

/** Arive fill: blank values never wipe. One UPDATE only when the payload had a value. */
export async function applyAriveTerms(db, loanId, t) {
  if (!db || !loanId || !t || (t.rate == null && t.fico == null)) return 0;
  const r = await db.prepare(
    `UPDATE loans SET interest_rate_arive = COALESCE(?, interest_rate_arive), fico_arive = COALESCE(?, fico_arive) WHERE id = ?`
  ).bind(t.rate ?? null, t.fico ?? null, Number(loanId)).run();
  return Number(r && r.meta && r.meta.changes) || 0;
}

/**
 * Manual drawer save. Body keys (any subset): interest_rate, fico, construction_loan, doctor_loan.
 * '' / null clears the manual value so the voucher / Arive fill again.
 */
export async function updateTermsManual(db, loanId, body, userEmail) {
  const keys = ['interest_rate', 'fico', 'construction_loan', 'doctor_loan'].filter((k) => body && k in body);
  if (!keys.length) return { touched: false, changes: [] };
  const cur = await db.prepare(`SELECT interest_rate_manual, fico_manual, construction_manual, doctor_manual FROM loans WHERE id = ? AND (deleted_at IS NULL OR trim(deleted_at) = '')`).bind(Number(loanId)).first();
  if (!cur) return { touched: true, error: 'Loan not found', changes: [] };
  const COL = { interest_rate: 'interest_rate_manual', fico: 'fico_manual', construction_loan: 'construction_manual', doctor_loan: 'doctor_manual' };
  const sets = [];
  const binds = [];
  const changes = [];
  for (const k of keys) {
    const raw = body[k];
    const blank = raw == null || String(raw).trim() === '';
    let val = null;
    if (k === 'interest_rate') { val = blank ? null : normalizeRate(raw); if (!blank && val == null) return { touched: true, error: 'Interest rate must be a percent like 6.875', changes: [] }; sets.push('interest_rate_manual = ?'); changes.push('Interest Rate: ' + (val == null ? '(cleared)' : val + '%')); }
    if (k === 'fico') { val = blank ? null : normalizeFico(raw); if (!blank && val == null) return { touched: true, error: 'FICO must be 300–850', changes: [] }; sets.push('fico_manual = ?'); changes.push('FICO: ' + (val == null ? '(cleared)' : val)); }
    if (k === 'construction_loan') { val = blank ? null : flag(raw); sets.push('construction_manual = ?'); changes.push('Construction Loan: ' + (val == null ? '(cleared)' : val ? 'Yes' : 'No')); }
    if (k === 'doctor_loan') { val = blank ? null : flag(raw); sets.push('doctor_manual = ?'); changes.push('Doctor Loan: ' + (val == null ? '(cleared)' : val ? 'Yes' : 'No')); }
    const before = cur[COL[k]] == null ? null : Number(cur[COL[k]]);
    if ((before == null && val == null) || (before != null && val != null && Number(val) === before)) { sets.pop(); changes.pop(); continue; }
    binds.push(val);
  }
  if (!sets.length) return { touched: true, changes: [] };
  const r = await db.prepare(
    `UPDATE loans SET ${sets.join(', ')}, loan_terms_updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now'), loan_terms_updated_by = ? WHERE id = ? AND (deleted_at IS NULL OR trim(deleted_at) = '')`
  ).bind(...binds, userEmail || null, Number(loanId)).run();
  if (!r.meta || !r.meta.changes) return { touched: true, error: 'Loan not found', changes: [] };
  return { touched: true, changes };
}
