/**
 * CRM logging for Broadcast Email (BCC) and Write Email. Nothing here sends email: the UI opens
 * Outlook (mailto) or copies text, and the user presses Send. Wording always says "send not confirmed".
 * Free plan: Broadcast = ONE db.batch (≤ 2 statements, each a single INSERT…SELECT over json_each),
 * so it's one round trip and no per-row queries (D1 allows ≤ 100 bound params, json_each avoids that).
 */
import { partnerNorm } from './partner_contacts.js';
import { todayCT } from './partner_activity.js';

const clip = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

export async function logBroadcastStarted(db, body, userEmail) {
  const ids = [...new Set((Array.isArray(body.loan_ids) ? body.loan_ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 600);
  const names = [];
  const seen = new Set();
  for (const n of Array.isArray(body.partner_names) ? body.partner_names : []) {
    const name = clip(n, 160);
    const k = partnerNorm(name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    names.push({ n: name, k });
    if (names.length >= 400) break;
  }
  if (!ids.length && !names.length) return { ok: false, error: 'Nothing selected to log' };
  const subject = clip(body.subject, 120);
  const recips = Math.max(0, Math.min(5000, Number(body.recipients) || 0));
  const batches = Math.max(0, Math.min(200, Number(body.batches) || 0));
  const how = body.how === 'copy' ? 'BCC List Copied For Outlook' : body.how === 'draft' ? 'Outlook Draft Created' : 'Opened In Outlook';
  const text = 'Broadcast Email Started (BCC, ' + recips + ' Recipient' + (recips === 1 ? '' : 's') + (batches > 1 ? ', ' + batches + ' Batches' : '') + ', ' + how + ')' +
    (subject ? ': “' + subject + '”' : '') + ' (send not confirmed).';
  const now = new Date().toISOString();
  const who = userEmail ? String(userEmail).toLowerCase() : null;
  const stmts = [];
  if (ids.length) {
    stmts.push(db.prepare(
      `INSERT INTO loan_notes (loan_id, arive_loan_id, body, author_email, created_at, kind)
       SELECT id, arive_loan_id, ?, ?, ?, 'email' FROM loans
       WHERE id IN (SELECT CAST(value AS INTEGER) FROM json_each(?)) AND (deleted_at IS NULL OR trim(deleted_at) = '')`
    ).bind(text, who, now, JSON.stringify(ids)));
  }
  if (names.length) {
    stmts.push(db.prepare(
      `INSERT INTO partner_activity (partner_name, partner_name_norm, kind, occurred_on, note, created_by)
       SELECT json_extract(value, '$.n'), json_extract(value, '$.k'), 'email', ?, ?, ? FROM json_each(?)`
    ).bind(todayCT(), text, who, JSON.stringify(names)));
  }
  const res = await db.batch(stmts);
  const ch = (r) => Number(r && r.meta && r.meta.changes) || 0;
  let li = 0, pi = 0, i = 0;
  if (ids.length) li = ch(res[i++]);
  if (names.length) pi = ch(res[i]);
  return { ok: true, loans_logged: li, partners_logged: pi, note: text, last_action: 'Broadcast Started', last_action_at: now };
}

/** Write Email on a loan: one INSERT…SELECT, like Text Started. */
export async function logEmailStarted(db, loanId, body, userEmail) {
  const TO = { borrower: 'Borrower', co_borrower: 'Co-Borrower', both: 'Borrower + Co-Borrower', agent: 'Buyer’s Agent' };
  let to = TO[String(body.to || 'borrower')] || 'Borrower';
  if (body.to === 'agent' && body.agent_name) to += ' ' + clip(body.agent_name, 80);
  const subject = clip(body.subject, 120);
  const how = body.how === 'copy' ? 'Copied For Outlook' : body.how === 'draft' ? 'Outlook Draft Created' : 'Opened In Outlook';
  const ai = body.ai ? ' · AI Draft' : '';
  const as = body.sender_name ? ' · As ' + clip(body.sender_name, 60) : '';
  const text = 'Email Started (' + (body.to === 'agent' ? 'agent, ' : '') + how + '): To ' + to + (subject ? ' · “' + subject + '”' : '') + ai + as + ' (send not confirmed).';
  const now = new Date().toISOString();
  const r = await db.prepare(
    `INSERT INTO loan_notes (loan_id, arive_loan_id, body, author_email, created_at, kind)
     SELECT id, arive_loan_id, ?, ?, ?, 'email' FROM loans WHERE id = ? AND (deleted_at IS NULL OR trim(deleted_at) = '')`
  ).bind(text, userEmail ? String(userEmail).toLowerCase() : null, now, Number(loanId)).run();
  if (!r.meta || !r.meta.changes) return { ok: false, error: 'Loan not found' };
  return { ok: true, last_action: 'Email Started', last_action_at: now, note: text };
}
