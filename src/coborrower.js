/** Co-borrower (second borrower) fields. Arive fill-blank-only; drawer edits are manual and win. */
const s = (v) => (v == null ? '' : String(v).trim());
const nk = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');

function listCo(body) {
  let list = body.loanBorrowers ?? body.loan_borrowers ?? body.borrowers;
  if (typeof list === 'string') { try { list = JSON.parse(list); } catch (_) { list = null; } }
  if (Array.isArray(list) && list.length > 1) {
    const isCo = (b) => b && /co.?borrower/i.test(String(b.applicantType || ''));
    const primary = list.find((b) => b && b.isPrimaryBorrower === true) || list.find((b) => b && !isCo(b)) || list[0];
    const co = list.find((b) => b && b !== primary && (isCo(b) || b.isPrimaryBorrower !== true));
    if (co) return { first: s(co.firstName || co.nickName), last: s(co.lastName), email: s(co.emailAddressText || co.email), phone: s(co.mobilePhone10digit || co.mobilePhone || co.workPhone || co.homePhone) };
  }
  return null;
}

export function extractCoBorrower(body) {
  if (!body || typeof body !== 'object') return null;
  const flat = Object.create(null);
  for (const [k, v] of Object.entries(body)) if (v != null && v !== '') flat[nk(k)] = v;
  const pick = (...names) => { for (const n of names) { const v = flat[nk(n)]; if (v != null && s(v)) return s(v); } return ''; };
  const pre = ['coBorrower', 'co_borrower', 'loanBorrower2_', 'loanBorrower2.', 'loanBorrower2__', 'borrower2', 'borrower2_'];
  const P = (suffixes) => pick(...pre.flatMap((p) => suffixes.map((x) => p + x)));
  const out = {
    first: P(['FirstName', 'first_name', 'firstName', 'NickName', 'nickName']),
    last: P(['LastName', 'last_name', 'lastName']),
    email: P(['Email', 'email', 'emailAddressText', 'EmailAddressText', 'emailAddress']),
    phone: P(['Phone', 'phone', 'mobilePhone10digit', 'MobilePhone10digit', 'mobilePhone', 'homePhone', 'workPhone']),
  };
  const lc = listCo(body);
  if (lc) for (const k of Object.keys(out)) if (!out[k]) out[k] = lc[k];
  if (out.email) out.email = out.email.toLowerCase();
  if (out.phone) out.phone = out.phone.replace(/\D/g, '').slice(-10) || out.phone;
  return out.first || out.last || out.email || out.phone ? out : null;
}

/** Arive fill: only blank columns. */
export async function applyCoBorrower(db, loanId, co) {
  if (!db || !loanId || !co) return 0;
  const r = await db.prepare(
    `UPDATE loans SET
      co_borrower_first_name = CASE WHEN COALESCE(co_borrower_first_name,'') = '' THEN ? ELSE co_borrower_first_name END,
      co_borrower_last_name = CASE WHEN COALESCE(co_borrower_last_name,'') = '' THEN ? ELSE co_borrower_last_name END,
      co_borrower_email = CASE WHEN COALESCE(co_borrower_email,'') = '' THEN ? ELSE co_borrower_email END,
      co_borrower_phone = CASE WHEN COALESCE(co_borrower_phone,'') = '' THEN ? ELSE co_borrower_phone END,
      co_borrower_source = COALESCE(co_borrower_source, 'arive')
     WHERE id = ?`
  ).bind(co.first || null, co.last || null, co.email || null, co.phone || null, Number(loanId)).run();
  return Number(r && r.meta && r.meta.changes) || 0;
}

const MAP = { co_borrower_first_name: ['co_borrower_first_name', 'coBorrowerFirstName'], co_borrower_last_name: ['co_borrower_last_name', 'coBorrowerLastName'], co_borrower_email: ['co_borrower_email', 'coBorrowerEmail'], co_borrower_phone: ['co_borrower_phone', 'coBorrowerPhone'] };
const LABEL = { co_borrower_first_name: 'Co-Borrower First Name', co_borrower_last_name: 'Co-Borrower Last Name', co_borrower_email: 'Co-Borrower Email', co_borrower_phone: 'Co-Borrower Phone' };

/** Manual drawer save. Returns {touched, changes[]} */
export async function updateCoBorrowerManual(db, loanId, body) {
  const vals = {};
  for (const [col, keys] of Object.entries(MAP)) for (const k of keys) if (body && k in body) { vals[col] = s(body[k]).slice(0, 200) || null; break; }
  const cols = Object.keys(vals);
  if (!cols.length) return { touched: false, changes: [] };
  if (vals.co_borrower_email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(vals.co_borrower_email)) return { touched: true, error: 'Invalid co-borrower email', changes: [] };
    vals.co_borrower_email = vals.co_borrower_email.toLowerCase();
  }
  const cur = await db.prepare(`SELECT ${cols.join(', ')} FROM loans WHERE id = ?`).bind(Number(loanId)).first();
  if (!cur) return { touched: true, error: 'Loan not found', changes: [] };
  const changed = cols.filter((c) => (cur[c] || null) !== vals[c]);
  if (!changed.length) return { touched: true, changes: [] };
  await db.prepare(`UPDATE loans SET ${changed.map((c) => c + ' = ?').join(', ')}, co_borrower_source = 'manual', updated_at = datetime('now') WHERE id = ?`)
    .bind(...changed.map((c) => vals[c]), Number(loanId)).run();
  return { touched: true, changes: changed.map((c) => `${LABEL[c]}: ${vals[c] || '(cleared)'}`) };
}
