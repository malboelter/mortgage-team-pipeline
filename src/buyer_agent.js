/**
 * Buyer's Agent on a loan. Priority: manual drawer edit (source 'manual') > Arive (source 'arive') > referral partner
 * (source 'partner', only when she clicks Use Referral Partner). Arive never overwrites a manual edit.
 * Zapier Get Loan Details / New Loan / Loan Status Updated expose Arive buyer's agent keys
 * REAL_ESTATE_AGENT_BUYERS_AGENT_firstName, _lastName, _emailAddressText, _mobilePhone10digit, _companyName.
 * Map those to buyerAgentName / buyerAgentEmail / buyerAgentPhone / buyerAgentCompany on the New Loan and
 * Status Updated Zaps (confirmed populated on a live Get Loan Details lookup 11-11-2026). This extractor
 * also accepts the raw REAL_ESTATE_AGENT_BUYERS_AGENT_* keys if a Zap forwards them unchanged.
 */
import { partnerNorm } from './partner_contacts.js';
import { todayCT } from './partner_activity.js';
const s = (v) => (v == null ? '' : String(v).trim());
const nk = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const PRE = ['buyerAgent', 'buyersAgent', 'buyerAgent_', 'buyer_agent_', 'buyerRealtor', 'buyersRealtor', 'buyerRealEstateAgent', 'REAL_ESTATE_AGENT_BUYERS_AGENT', 'sellingAgent', 'realtor', 'realEstateAgent'];

export function extractBuyerAgent(body) {
  if (!body || typeof body !== 'object') return null;
  const flat = Object.create(null);
  for (const [k, v] of Object.entries(body)) if (v != null && v !== '' && typeof v !== 'object') flat[nk(k)] = v;
  const P = (suf) => { for (const p of PRE) for (const x of suf) { const v = flat[nk(p + x)]; if (v != null && s(v)) return s(v); } return ''; };
  let name = P(['Name', 'FullName', '']);
  if (!name) name = [P(['FirstName']), P(['LastName'])].filter(Boolean).join(' ');
  const out = {
    name, email: P(['Email', 'EmailAddress', 'EmailAddressText']).toLowerCase(),
    phone: P(['Phone', 'MobilePhone', 'CellPhone', 'OfficePhone', 'MobilePhone10digit', 'Phone10digit']),
    company: P(['Company', 'CompanyName', 'Brokerage', 'BrokerageName', 'Office']),
  };
  if (out.email && !EMAIL_RE.test(out.email)) out.email = '';
  if (out.phone) out.phone = out.phone.replace(/\D/g, '').slice(-10) || out.phone;
  return out.name || out.email || out.phone ? out : null;
}

/** Arive fill: never over a manual edit. */
export async function applyAriveBuyerAgent(db, loanId, a) {
  if (!db || !loanId || !a) return 0;
  const r = await db.prepare(
    `UPDATE loans SET buyer_agent_name = COALESCE(?, buyer_agent_name), buyer_agent_email = COALESCE(?, buyer_agent_email),
       buyer_agent_phone = COALESCE(?, buyer_agent_phone), buyer_agent_company = COALESCE(?, buyer_agent_company),
       buyer_agent_source = 'arive', buyer_agent_updated_by = 'arive', buyer_agent_updated_at = datetime('now')
     WHERE id = ? AND COALESCE(buyer_agent_source, '') <> 'manual'`
  ).bind(a.name || null, a.email || null, a.phone || null, a.company || null, Number(loanId)).run();
  return Number(r && r.meta && r.meta.changes) || 0;
}

const MAP = { buyer_agent_name: 'Name', buyer_agent_email: 'Email', buyer_agent_phone: 'Phone', buyer_agent_company: 'Brokerage' };

/** Drawer save. body.buyer_agent_source === 'partner' when filled with Use Referral Partner (still wins over Arive? no: Arive may refresh it). */
export async function updateBuyerAgentManual(db, loanId, body, userEmail) {
  const vals = {};
  for (const col of Object.keys(MAP)) if (body && col in body) vals[col] = s(body[col]).replace(/\s+/g, ' ').slice(0, 160) || null;
  const cols = Object.keys(vals);
  if (!cols.length) return { touched: false, changes: [] };
  if (vals.buyer_agent_email) {
    vals.buyer_agent_email = vals.buyer_agent_email.toLowerCase().replace(/^mailto:/, '');
    if (!EMAIL_RE.test(vals.buyer_agent_email)) return { touched: true, error: 'Invalid buyer’s agent email', changes: [] };
  }
  if (vals.buyer_agent_phone) { const d = vals.buyer_agent_phone.replace(/\D/g, ''); if (d.length < 10) return { touched: true, error: 'Buyer’s agent phone needs 10 digits', changes: [] }; vals.buyer_agent_phone = d.slice(-10); }
  const cur = await db.prepare(`SELECT ${cols.join(', ')}, buyer_agent_name, buyer_agent_email, buyer_agent_phone, buyer_agent_company FROM loans WHERE id = ?`).bind(Number(loanId)).first();
  if (!cur) return { touched: true, error: 'Loan not found', changes: [] };
  const changed = cols.filter((c) => (cur[c] || null) !== vals[c]);
  if (!changed.length) return { touched: true, changes: [] };
  const after = { ...cur, ...vals };
  const empty = !after.buyer_agent_name && !after.buyer_agent_email && !after.buyer_agent_phone && !after.buyer_agent_company;
  const src = empty ? null : body.buyer_agent_source === 'partner' ? 'partner' : 'manual';
  await db.prepare(`UPDATE loans SET ${changed.map((c) => c + ' = ?').join(', ')}, buyer_agent_source = ?, buyer_agent_updated_by = ?, buyer_agent_updated_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`)
    .bind(...changed.map((c) => vals[c]), src, userEmail ? String(userEmail).toLowerCase() : null, Number(loanId)).run();
  return { touched: true, changes: changed.map((c) => `Buyer’s Agent ${MAP[c]}: ${vals[c] || '(cleared)'}`) };
}

const NOT_PEOPLE = /^(past client|self sourced|self-sourced|branch provided|website|zillow|referral|other|none|n\/a|family|friend)$/i;

/** Referral partner (by loans.referral_name) and whether the buyer's agent is a saved partner. Two indexed lookups. */
export async function buyerAgentInfo(db, loan) {
  const out = { referral_partner: null, agent_partner: null };
  if (!db || !loan) return out;
  const rn = s(loan.referral_name);
  const keys = [];
  if (rn && !NOT_PEOPLE.test(rn)) keys.push(partnerNorm(rn));
  const an = s(loan.buyer_agent_name);
  if (an) keys.push(partnerNorm(an));
  const ae = s(loan.buyer_agent_email).toLowerCase();
  if (!keys.length && !ae) return out;
  try {
    const rows = await db.prepare(`SELECT partner_name, partner_name_norm, company, email, phone FROM partner_contacts WHERE partner_name_norm IN (SELECT value FROM json_each(?)) OR (? <> '' AND lower(email) = ?) LIMIT 6`)
      .bind(JSON.stringify(keys), ae, ae).all();
    const list = (rows && rows.results) || [];
    if (rn && !NOT_PEOPLE.test(rn)) {
      const r = list.find((x) => x.partner_name_norm === partnerNorm(rn));
      out.referral_partner = { name: (r && r.partner_name) || rn, email: (r && r.email) || '', phone: (r && r.phone) || '', company: (r && r.company) || '', saved: !!r };
    }
    const a = list.find((x) => (an && x.partner_name_norm === partnerNorm(an)) || (ae && String(x.email || '').toLowerCase() === ae));
    if (a) out.agent_partner = { name: a.partner_name };
  } catch (_) { /* partner_contacts missing: no suggestion */ }
  return out;
}

/** Partner touch when the agent is a saved partner (name must exist in partner_contacts). */
export async function logAgentPartnerTouch(db, partnerName, kind, note, userEmail) {
  const key = partnerNorm(partnerName);
  if (!key) return false;
  const r = await db.prepare(
    `INSERT INTO partner_activity (partner_name, partner_name_norm, kind, occurred_on, note, created_by)
     SELECT partner_name, partner_name_norm, ?, ?, ?, ? FROM partner_contacts WHERE partner_name_norm = ? LIMIT 1`
  ).bind(kind, todayCT(), String(note || '').slice(0, 1000), userEmail || null, key).run();
  return !!(r && r.meta && r.meta.changes);
}


/** Presence of a row in loan_no_realtor means this loan is marked No Realtor (N/A). */
export async function attachNoRealtor(db, loans) {
  const list = Array.isArray(loans) ? loans : (loans ? [loans] : []);
  if (!db || !list.length) return list;
  const ids = [...new Set(list.map((l) => Number(l && l.id)).filter((n) => n > 0))];
  if (!ids.length) return list;
  let rows = [];
  try {
    const res = await db.prepare(
      `SELECT loan_id FROM loan_no_realtor WHERE loan_id IN (SELECT value FROM json_each(?))`
    ).bind(JSON.stringify(ids)).all();
    rows = (res && res.results) || [];
  } catch (_) { rows = []; }
  const flagged = new Set(rows.map((r) => Number(r.loan_id)));
  for (const l of list) {
    const on = flagged.has(Number(l.id));
    l.no_realtor = on ? 1 : 0;
    l.arive_hint = on ? ariveHint(l) : null;
  }
  return list;
}

function ariveHint(loan) {
  if (!loan) return null;
  const src = s(loan.buyer_agent_source).toLowerCase();
  const name = s(loan.buyer_agent_name);
  const email = s(loan.buyer_agent_email);
  const company = s(loan.buyer_agent_company);
  if (src !== 'arive') return null;
  if (!name && !email) return null;
  return { name: name || email, email, company };
}

export async function getNoRealtor(db, loan) {
  if (!db || !loan || !loan.id) return { no_realtor: 0, arive_hint: null };
  await attachNoRealtor(db, [loan]);
  return { no_realtor: Number(loan.no_realtor) ? 1 : 0, arive_hint: loan.arive_hint || null };
}

export async function setNoRealtor(db, loanId, flagged, userEmail) {
  const id = Number(loanId);
  if (!id) return { ok: false, error: 'Loan not found' };
  const loan = await db.prepare(`SELECT id, buyer_agent_name, buyer_agent_email, buyer_agent_company, buyer_agent_source FROM loans WHERE id = ?`).bind(id).first();
  if (!loan) return { ok: false, error: 'Loan not found' };
  const on = !!flagged;
  if (on) {
    await db.prepare(
      `INSERT INTO loan_no_realtor (loan_id, set_by, set_at, updated_at)
       VALUES (?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(loan_id) DO UPDATE SET set_by=excluded.set_by, updated_at=datetime('now')`
    ).bind(id, userEmail ? String(userEmail).toLowerCase() : null).run();
  } else {
    await db.prepare(`DELETE FROM loan_no_realtor WHERE loan_id = ?`).bind(id).run();
  }
  loan.no_realtor = on ? 1 : 0;
  loan.arive_hint = on ? ariveHint(loan) : null;
  return { ok: true, loan_id: id, no_realtor: on ? 1 : 0, arive_hint: loan.arive_hint };
}
