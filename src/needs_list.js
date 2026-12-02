/**
 * Needs List Sent: one date per loan (loans.needs_list_sent_date, YYYY-MM-DD). Who/when lives on loan_events
 * (kind 'needs_list_sent' / 'needs_list_cleared'; actor + created_at), because the loans table is at D1's column limit.
 */
import { recordLoanEvent } from './db.js';
import { todayCT } from './first_payment.js';

function normDate(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) { const x = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s); if (x) m = [s, x[3], ('0' + x[1]).slice(-2), ('0' + x[2]).slice(-2)]; }
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export async function needsListInfo(db, loanId) {
  try {
    const e = await db.prepare(`SELECT kind, new_value, actor, created_at FROM loan_events WHERE loan_id = ? AND kind IN ('needs_list_sent','needs_list_cleared') ORDER BY created_at DESC LIMIT 1`).bind(Number(loanId)).first();
    return e ? { by: e.actor || null, at: e.created_at || null, kind: e.kind } : null;
  } catch (_) { return null; }
}

export async function setNeedsListSent(db, loanId, value, userEmail) {
  const d = normDate(value);
  if (d === null) return { ok: false, error: 'Use a valid date (MM-DD-YYYY)' };
  if (d && d > todayCT()) return { ok: false, error: 'The Needs List date can’t be in the future' };
  if (d && d < '2015-01-01') return { ok: false, error: 'That date looks too old' };
  const cur = await db.prepare(`SELECT id, needs_list_sent_date FROM loans WHERE id = ? AND (deleted_at IS NULL OR trim(deleted_at) = '')`).bind(Number(loanId)).first();
  if (!cur) return { ok: false, error: 'Loan not found' };
  const prev = cur.needs_list_sent_date || '';
  if (prev === d) return { ok: true, needs_list_sent_date: d || null, unchanged: true, info: await needsListInfo(db, loanId) };
  await db.prepare(`UPDATE loans SET needs_list_sent_date = ? WHERE id = ?`).bind(d || null, Number(loanId)).run();
  await recordLoanEvent(db, { loanId, kind: d ? 'needs_list_sent' : 'needs_list_cleared', oldValue: prev || null, newValue: d || null, source: 'manual', actor: userEmail });
  return { ok: true, needs_list_sent_date: d || null, info: await needsListInfo(db, loanId) };
}
