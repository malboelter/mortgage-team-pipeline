/**
 * Remind Me Later: a dated follow-up on a loan person (borrower / co-borrower / buyer's agent) or a partner.
 * Stored as todos kind='smart_alert', alert_category='remind_later'; shows on Today's Smart Alerts card
 * on/after its due date. The person is resolved server-side from the loan / partner record. Never sends anything.
 */
import { TEAM } from './team.js';
import { todayCT } from './first_payment.js';
import { loanRole } from './smart_alerts.js';

const CAT = 'remind_later';
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
function normDate(v) {
  const s = String(v || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) { const x = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s); if (x) m = [s, x[3], x[1], x[2]]; }
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}
function ownerFor(email) {
  const e = String(email || '').toLowerCase();
  return e === TEAM.loa.email ? 'assistant' : e === TEAM.lo.email ? 'officer' : e === TEAM.processor.email ? 'processor' : 'team';
}
function textFor(p, note) {
  return clean(`Check in with ${p.name || 'them'}${p.role ? ' (' + p.role + ')' : ''}: ${note}`, 300);
}

async function resolvePerson(db, body) {
  const who = String(body.who || '').toLowerCase();
  if (who === 'partner') {
    const name = clean(body.partner_name || body.partnerName, 160);
    if (!name) return { error: 'Partner name is required' };
    const pc = await db.prepare(`SELECT partner_name, company, email FROM partner_contacts WHERE lower(partner_name) = lower(?) LIMIT 1`).bind(name).first().catch(() => null);
    return { person: { name: (pc && pc.partner_name) || name, role: 'Partner', email: (pc && pc.email) || null, partner_name: (pc && pc.partner_name) || name, company: (pc && pc.company) || null, loan_id: null, who: 'partner' }, loanId: null };
  }
  const loanId = Number(body.loan_id || body.loanId);
  if (!Number.isFinite(loanId) || loanId <= 0) return { error: 'Loan is required' };
  const L = await db.prepare(`SELECT id, arive_loan_id, borrower_name, borrower_email, stage, board_tab, co_borrower_first_name, co_borrower_last_name, co_borrower_email,
      buyer_agent_name, buyer_agent_email, buyer_agent_company, referral_name FROM loans WHERE id = ? AND (deleted_at IS NULL OR trim(deleted_at) = '')`).bind(loanId).first();
  if (!L) return { error: 'Loan not found' };
  const role = loanRole(L);
  if (who === 'co_borrower') {
    const nm = clean([L.co_borrower_first_name, L.co_borrower_last_name].filter(Boolean).join(' '), 160);
    if (!nm && !L.co_borrower_email) return { error: 'This loan has no co-borrower' };
    return { person: { name: nm || 'Co-Borrower', role: role === 'Past Client' ? 'Past Client · Co-Borrower' : 'Co-Borrower', email: L.co_borrower_email || null, loan_id: L.id, who: 'co_borrower' }, loanId: L.id };
  }
  if (who === 'buyer_agent') {
    if (!L.buyer_agent_name && !L.buyer_agent_email) return { error: 'Add the buyer’s agent first' };
    return { person: { name: clean(L.buyer_agent_name, 160) || 'Buyer’s Agent', role: 'Buyer’s Agent', email: L.buyer_agent_email || null, company: L.buyer_agent_company || null, loan_id: L.id, client: clean(L.borrower_name, 160), who: 'buyer_agent' }, loanId: L.id };
  }
  return { person: { name: clean(L.borrower_name, 160) || 'Borrower', role, email: L.borrower_email || L.co_borrower_email || null, loan_id: L.id, who: 'borrower' }, loanId: L.id };
}

export async function createReminder(db, body, userEmail) {
  body = body || {};
  const due = normDate(body.due_date || body.dueDate);
  if (!due) return { ok: false, error: 'Pick a valid date (MM-DD-YYYY)' };
  if (due < todayCT()) return { ok: false, error: 'Pick today or a future date' };
  const note = clean(body.note, 1000);
  if (note.length < 3) return { ok: false, error: 'Add a short note about what to follow up on' };
  const r = await resolvePerson(db, body);
  if (r.error) return { ok: false, error: r.error };
  const p = r.person;
  const meta = { person: p, source: null, data: { note, set_on: todayCT(), set_by: String(userEmail || '').toLowerCase() || null }, extra: null };
  const key = 'rl:' + Date.now().toString(36) + ':' + Math.random().toString(36).slice(2, 8);
  const res = await db.prepare(`INSERT INTO todos (text, owner, due_date, loan_id, client_name, done, created_by, kind, auto_key, alert_category, alert_draft_notes, alert_meta)
      VALUES (?, ?, ?, ?, ?, 0, ?, 'smart_alert', ?, ?, ?, ?)`)
    .bind(textFor(p, note), ownerFor(userEmail), due, r.loanId, p.name, userEmail || null, key, CAT, note, JSON.stringify(meta)).run();
  return { ok: true, id: res.meta?.last_row_id || null, due_date: due, person: p };
}

async function getReminder(db, id) {
  return db.prepare(`SELECT id, alert_meta, done FROM todos WHERE id = ? AND kind = 'smart_alert' AND alert_category = ?`).bind(Number(id), CAT).first();
}

export async function updateReminder(db, id, body) {
  body = body || {};
  const row = await getReminder(db, id);
  if (!row) return { ok: false, error: 'Not found' };
  let meta = {};
  try { meta = JSON.parse(row.alert_meta || '{}') || {}; } catch (_) { meta = {}; }
  const p = meta.person || {};
  const sets = [], args = [];
  if (body.due_date != null || body.dueDate != null) {
    const due = normDate(body.due_date || body.dueDate);
    if (!due) return { ok: false, error: 'Pick a valid date (MM-DD-YYYY)' };
    sets.push('due_date = ?'); args.push(due);
  }
  if (body.note != null) {
    const note = clean(body.note, 1000);
    if (note.length < 3) return { ok: false, error: 'Add a short note about what to follow up on' };
    meta.data = Object.assign({}, meta.data || {}, { note });
    sets.push('alert_draft_notes = ?', 'text = ?', 'alert_meta = ?'); args.push(note, textFor(p, note), JSON.stringify(meta));
  }
  if (body.done != null) {
    const d = body.done ? 1 : 0;
    sets.push('done = ?', 'done_at = ' + (d ? "datetime('now')" : 'NULL'), 'dismissed_at = NULL'); args.push(d);
  }
  if (!sets.length) return { ok: false, error: 'Nothing to update' };
  await db.prepare(`UPDATE todos SET ${sets.join(', ')} WHERE id = ?`).bind(...args, Number(id)).run();
  return { ok: true, id: Number(id) };
}

export async function deleteReminder(db, id) {
  const row = await getReminder(db, id);
  if (!row) return { ok: false, error: 'Not found' };
  await db.prepare(`DELETE FROM todos WHERE id = ?`).bind(Number(id)).run();
  return { ok: true };
}
