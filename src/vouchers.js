/**
 * Read-only helpers against the funding-vouchers D1 (VOUCHERS_DB).
 * SELECT only — never INSERT/UPDATE/DELETE.
 */

import { TEAM } from "./team.js";
import { applyVoucherTruth, ariveCloseDate, voucherCloseDate } from "./voucher_link.js";
import { voucherTermFields, effectiveTerms, VOUCHER_TERM_COLUMNS } from "./loan_terms.js";
import { normalizeOccupancy } from "./occupancy.js";

const loName = () => TEAM.lo.voucherName; // loan_officer value in the vouchers DB (LO_VOUCHER_NAME)

function normName(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Closed (funded) voucher loans for the team loan officer. */
export async function listTeamClosedVoucherLoans(vouchersDb, { q = "", limit = 300 } = {}) {
  if (!vouchersDb) return { loans: [], available: false };
  const lim = Math.min(Math.max(Number(limit) || 300, 1), 500);
  let sql = `
    SELECT id, borrower, loan_amount, closing_date, status, referral_contact,
           loan_officer, processor, loa, purchase_refinance, loan_type, state,
           lead_source, application_date, date_paid, investor, occupancy, ${VOUCHER_TERM_COLUMNS}
    FROM loans
    WHERE loan_officer = ?
      AND lower(COALESCE(status,'')) = 'closed'
  `;
  const params = [loName()];
  const qq = String(q || "").trim();
  if (qq) {
    sql += ` AND (
      borrower LIKE ? OR referral_contact LIKE ? OR CAST(id AS TEXT) LIKE ?
    )`;
    const like = `%${qq}%`;
    params.push(like, like, like);
  }
  sql += ` ORDER BY closing_date DESC NULLS LAST, id DESC LIMIT ?`;
  params.push(lim);
  // D1 may not support NULLS LAST — fallback without it
  let rows;
  try {
    rows = await vouchersDb.prepare(sql).bind(...params).all();
  } catch {
    sql = sql.replace(" NULLS LAST", "");
    rows = await vouchersDb.prepare(sql).bind(...params).all();
  }
  const loans = (rows.results || []).map((r) => ({
    source: "voucher",
    voucher_id: r.id,
    borrower_name: r.borrower,
    base_loan_amount: r.loan_amount,
    closing_date: r.closing_date,
    status: r.status,
    referral_name: r.referral_contact,
    loan_officer: r.loan_officer,
    processor: r.processor,
    loa: r.loa,
    loan_purpose: r.purchase_refinance,
    mortgage_type: r.loan_type,
    property_state: r.state,
    lead_source: r.lead_source,
    application_date: r.application_date,
    date_paid: r.date_paid,
    lender: r.investor ? String(r.investor).trim().slice(0, 200) || null : null,
    lender_source: r.investor && String(r.investor).trim() ? "voucher" : null,
    stage: "VOUCHER_CLOSED",
    occupancy: normalizeOccupancy(r.occupancy),
    ...voucherTermFields(r),
  }));
  return { loans, available: true, count: loans.length };
}

/** Referral partners on the loan officer’s voucher loans (closed + projected), with counts. */
export async function listTeamReferralPartners(vouchersDb, { q = "", limit = 200 } = {}) {
  if (!vouchersDb) return { partners: [], available: false };
  const lim = Math.min(Math.max(Number(limit) || 200, 1), 500);
  let sql = `
    SELECT
      trim(referral_contact) AS partner_name,
      COUNT(*) AS referral_count,
      SUM(CASE WHEN lower(COALESCE(status,'')) = 'closed' THEN 1 ELSE 0 END) AS closed_count,
      SUM(CASE WHEN lower(COALESCE(status,'')) = 'closed' THEN COALESCE(loan_amount, 0) ELSE 0 END) AS closed_volume,
      MAX(closing_date) AS last_closing_date,
      MAX(application_date) AS last_application_date
    FROM loans
    WHERE loan_officer = ?
      AND referral_contact IS NOT NULL
      AND trim(referral_contact) != ''
      AND lower(trim(referral_contact)) NOT IN ('past client', 'n/a', 'na', 'none', '-')
  `;
  const params = [loName()];
  const qq = String(q || "").trim();
  if (qq) {
    sql += ` AND referral_contact LIKE ?`;
    params.push(`%${qq}%`);
  }
  sql += `
    GROUP BY trim(referral_contact)
    ORDER BY closed_volume DESC, closed_count DESC, last_closing_date DESC
    LIMIT ?
  `;
  params.push(lim);
  const rows = await vouchersDb.prepare(sql).bind(...params).all();
  const partners = (rows.results || []).map((r) => ({
    partner_name: r.partner_name,
    referral_count: r.referral_count,
    closed_count: r.closed_count,
    closed_volume: Number(r.closed_volume) || 0,
    last_closing_date: r.last_closing_date,
    last_application_date: r.last_application_date,
    last_referral_date: r.last_closing_date || r.last_application_date || null,
  }));
  return { partners, available: true, count: partners.length };
}

function nameTokens(s) {
  return normName(s).split(" ").filter((t) => t && t !== "and");
}

/** Same household: same last name and a shared (or prefix-matching) first-name token. */
export function sameBorrowerHousehold(a, b) {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (ta.length < 2 || tb.length < 2) return false;
  if (ta[ta.length - 1] !== tb[tb.length - 1]) return false;
  const fa = ta.slice(0, -1);
  const fb = tb.slice(0, -1);
  for (const x of fa) {
    for (const y of fb) {
      if (x === y) return true;
      if (x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x))) return true;
      if ((x.length >= 4 && y.startsWith(x)) || (y.length >= 4 && x.startsWith(y))) return true;
    }
  }
  return false;
}

function amountsMatch(a, b) {
  const x = Number(a);
  const y = Number(b);
  return Number.isFinite(x) && Number.isFinite(y) && x > 0 && Math.abs(x - y) <= 1;
}

/**
 * Merge Arive closed loans with voucher closed loans (one row per real loan).
 * Only saved links (loan_merges kind arive_voucher — auto-linked or manual) merge rows;
 * linked rows show voucher values as the source of truth (Arive fills gaps).
 * opts.allVouchers: every loan-officer voucher (closed + projected) so links to projected vouchers resolve.
 * opts.status: per-loan link status from autoLinkClosedLoans (unlinked rows get voucher_link_status).
 */
export function mergeClosedLoans(ariveLoans, voucherLoans, links, opts = {}) {
  const out = [];
  const usedVoucher = new Set();
  const vList = voucherLoans || [];
  const aList = ariveLoans || [];
  const vById = new Map();
  for (const v of opts.allVouchers || []) vById.set(Number(v.voucher_id), v);
  for (const v of vList) vById.set(Number(v.voucher_id), v);
  const linkByLoan = new Map();
  for (const l of links || []) {
    if (!linkByLoan.has(Number(l.keep_loan_id))) linkByLoan.set(Number(l.keep_loan_id), l);
  }
  const status = opts.status || {};
  for (const a of aList) {
    const l = linkByLoan.get(Number(a.id));
    const v = l ? vById.get(Number(l.voucher_id)) : null;
    if (v && !usedVoucher.has(Number(v.voucher_id))) {
      usedVoucher.add(Number(v.voucher_id));
      out.push(applyVoucherTruth(a, v, /manual/i.test(l.reason || '') ? 'manual' : 'auto'));
    } else {
      const st = status[a.id] || {};
      out.push({
        ...a,
        ...effectiveTerms(a, null),
        source: 'arive',
        closing_date: a.resolved_closing_date || ariveCloseDate(a),
        closing_date_source: a.resolved_closing_source || (ariveCloseDate(a) ? 'arive' : null),
        voucher_link_status: l ? 'linked_missing' : (st.status || 'none'),
        voucher_candidate_count: st.candidates || 0,
      });
    }
  }
  for (const v of vList) {
    if (usedVoucher.has(Number(v.voucher_id))) continue;
    if ((links || []).some((l) => Number(l.voucher_id) === Number(v.voucher_id))) continue;
    const vc = voucherCloseDate(v);
    out.push({ ...v, ...effectiveTerms({}, v), occupancy_type: v.occupancy || null, occupancy_source: v.occupancy ? 'voucher' : null, voucher_closing_raw: v.closing_date, closing_date: vc.date || v.closing_date, closing_date_source: "voucher", closing_date_basis: vc.basis });
  }
  out.sort((x, y) => {
    const dx = x.closing_date || x.voucher_closing_date || x.updated_at || x.ingested_at || "";
    const dy = y.closing_date || y.voucher_closing_date || y.updated_at || y.ingested_at || "";
    return dy < dx ? -1 : dy > dx ? 1 : 0;
  });
  return out;
}

/**
 * Loan officer YTD closed stats from vouchers (source of truth): closed status, by closing_date.
 * Compares the same Jan 1 → today window last year. Dates in America/Chicago.
 */
export async function getTeamVoucherYtd(vouchersDb, now = new Date()) {
  if (!vouchersDb) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const y = Number(today.slice(0, 4));
  const md = today.slice(5);
  const prevEnd = (y - 1) + "-" + (md === "02-29" ? "02-28" : md);
  const q = async (from, to) => {
    const r = await vouchersDb.prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(loan_amount), 0) AS vol FROM loans
       WHERE loan_officer = ? AND lower(COALESCE(status,'')) = 'closed'
         AND substr(closing_date, 1, 10) >= ? AND substr(closing_date, 1, 10) <= ?`
    ).bind(loName(), from, to).first();
    return { count: Number(r && r.n) || 0, volume: Number(r && r.vol) || 0 };
  };
  const cur = await q(y + "-01-01", today);
  const prev = await q((y - 1) + "-01-01", prevEnd);
  return { year: y, through: today, count: cur.count, volume: cur.volume, prior_year: y - 1, prior_through: prevEnd, prior_count: prev.count, prior_volume: prev.volume };
}

export { normName };
