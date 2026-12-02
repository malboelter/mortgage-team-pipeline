/**
 * Birthday emails: store DOB (manual > Arive > Outlook), auto to-dos due 3 days before.
 * Never sends email — UI preview / mailto / draft only.
 */
import { todayCT, addDays } from './first_payment.js';

const SOURCE_RANK = { manual: 3, arive: 2, outlook: 1 };

export function parseBirthday(v) {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  // Graph birthday often 1604-MM-DD or year with time
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})T/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

export function displayBirthday(iso) {
  const p = parseBirthday(iso);
  if (!p) return '';
  const [y, m, d] = p.split('-');
  return `${m}-${d}-${y}`;
}

/** Next birthday occurrence on or after today (CT), then due = that date - 3 days. */
export function nextBirthdayDue(isoBirthday, today = todayCT()) {
  const p = parseBirthday(isoBirthday);
  if (!p) return null;
  const mmdd = p.slice(5); // MM-DD
  let year = Number(today.slice(0, 4));
  let occ = `${year}-${mmdd}`;
  // handle Feb 29 on non-leap: clamp to 02-28
  if (mmdd === '02-29') {
    const leap = (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0));
    if (!leap) occ = `${year}-02-28`;
  }
  if (occ < today) {
    year += 1;
    occ = `${year}-${mmdd}`;
    if (mmdd === '02-29') {
      const leap = (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0));
      if (!leap) occ = `${year}-02-28`;
    }
  }
  return { birthday: occ, year, due: addDays(occ, -3) };
}

function canOverwrite(currentSource, nextSource) {
  return (SOURCE_RANK[nextSource] || 0) >= (SOURCE_RANK[currentSource] || 0);
}

/** Apply a birthday value with precedence. person = 'borrower' | 'co_borrower'. */
export async function setLoanBirthday(db, loanId, person, dateKey, source) {
  const col = person === 'co_borrower' ? 'co_borrower_birthday' : 'borrower_birthday';
  const scol = col + '_source';
  const parsed = parseBirthday(dateKey);
  if (!parsed && dateKey !== null && dateKey !== '') return { ok: false, error: 'Invalid birthday' };
  const cur = await db.prepare(`SELECT ${col} AS d, ${scol} AS s FROM loans WHERE id = ?`).bind(Number(loanId)).first();
  if (!cur) return { ok: false, error: 'Loan not found' };
  if (parsed && cur.d === parsed && cur.s === source) return { ok: true, unchanged: true };
  if (parsed && cur.d && !canOverwrite(cur.s, source) && source !== 'manual') {
    return { ok: true, skipped: true, reason: 'higher_source', current_source: cur.s };
  }
  // manual clear
  if ((dateKey === null || dateKey === '') && source === 'manual') {
    await db.prepare(`UPDATE loans SET ${col} = NULL, ${scol} = NULL WHERE id = ?`).bind(Number(loanId)).run();
    return { ok: true, cleared: true };
  }
  if (!parsed) return { ok: false, error: 'Invalid birthday' };
  await db.prepare(`UPDATE loans SET ${col} = ?, ${scol} = ? WHERE id = ?`).bind(parsed, source, Number(loanId)).run();
  return { ok: true, birthday: parsed, source };
}

/** Create next birthday to-dos for closed / past clients with a known DOB. */
export async function syncBirthdayTodos(db, { now = new Date() } = {}) {
  const today = todayCT(now);
  const loans = (await db.prepare(
    `SELECT id, borrower_name, borrower_birthday, co_borrower_birthday, co_borrower_first_name, board_tab, stage
     FROM loans WHERE deleted_at IS NULL AND team_match = 1
       AND (borrower_birthday IS NOT NULL OR co_borrower_birthday IS NOT NULL)
       AND (board_tab = 'closed' OR stage IN ('LOAN_FUNDED','BROKER_CHECK_RECEIVED','COMMISSION_PAID') OR arive_loan_id LIKE 'voucher:%')`
  ).all()).results || [];
  let existing = [];
  try {
    existing = (await db.prepare(`SELECT id, auto_key, due_date, done, dismissed_at FROM todos WHERE kind = 'birthday'`).all()).results || [];
  } catch (_) { return { created: [], error: 'todos.kind missing' }; }
  const byKey = new Map(existing.map((t) => [t.auto_key, t]));
  const created = [];
  const updated = [];
  for (const L of loans) {
    const people = [];
    if (L.borrower_birthday) people.push({ person: 'borrower', bday: L.borrower_birthday, label: L.borrower_name || 'Borrower' });
    if (L.co_borrower_birthday) {
      const cn = (L.co_borrower_first_name || 'Co-Borrower').trim();
      people.push({ person: 'co_borrower', bday: L.co_borrower_birthday, label: cn });
    }
    for (const p of people) {
      const next = nextBirthdayDue(p.bday, today);
      if (!next || next.due < today) continue; // only upcoming (due >= today); due is 3 days before
      // If due is in the past relative to birthday window but birthday still upcoming, still create when due >= today
      const key = `birthday:${L.id}:${p.person}:${next.year}`;
      const t = byKey.get(key);
      const text = `Birthday Email: ${p.label}`;
      if (t) {
        if (t.dismissed_at) continue;
        if (!Number(t.done) && t.due_date !== next.due) {
          await db.prepare(`UPDATE todos SET due_date = ?, text = ? WHERE id = ?`).bind(next.due, text, t.id).run();
          updated.push({ todo_id: t.id, loan_id: L.id, person: p.person, due_date: next.due });
        }
        continue;
      }
      const res = await db.prepare(
        `INSERT OR IGNORE INTO todos (text, owner, due_date, loan_id, done, created_by, auto_key, kind)
         VALUES (?, 'assistant', ?, ?, 0, 'auto:birthday', ?, 'birthday')`
      ).bind(text, next.due, Number(L.id), key).run();
      if (res && res.meta && res.meta.changes) {
        created.push({ todo_id: res.meta.last_row_id, loan_id: L.id, person: p.person, due_date: next.due, year: next.year });
        byKey.set(key, { id: res.meta.last_row_id, auto_key: key, due_date: next.due, done: 0 });
      }
    }
  }
  return { created, updated, loans_with_dob: loans.length };
}

/** Match Outlook contact birthdays onto loans by email. Lower precedence than manual/Arive. */
export async function applyOutlookBirthdays(db, contacts) {
  // contacts: [{email, birthday, name}] — one loans scan, then match in memory (Workers CPU-friendly).
  const updated = [];
  const skipped = [];
  const byEmail = new Map();
  for (const c of contacts || []) {
    const email = String(c.email || '').trim().toLowerCase();
    const bday = parseBirthday(c.birthday);
    if (!email || !bday || !email.includes('@')) continue;
    byEmail.set(email, bday);
  }
  if (!byEmail.size) return { updated, skipped, contacts: (contacts || []).length, matched_emails: 0 };
  const loans = (await db.prepare(
    `SELECT id, borrower_email, co_borrower_email, borrower_birthday, borrower_birthday_source, co_borrower_birthday, co_borrower_birthday_source
     FROM loans WHERE deleted_at IS NULL AND team_match = 1
       AND (borrower_email IS NOT NULL OR co_borrower_email IS NOT NULL)`
  ).all()).results || [];
  let matchedEmails = 0;
  for (const L of loans) {
    const be = String(L.borrower_email || '').trim().toLowerCase();
    const ce = String(L.co_borrower_email || '').trim().toLowerCase();
    if (be && byEmail.has(be)) {
      matchedEmails += 1;
      const r = await setLoanBirthday(db, L.id, 'borrower', byEmail.get(be), 'outlook');
      if (r.ok && !r.skipped && !r.unchanged) updated.push({ loan_id: L.id, person: 'borrower' });
      else if (r.skipped) skipped.push({ loan_id: L.id, person: 'borrower', reason: r.reason });
    }
    if (ce && byEmail.has(ce)) {
      matchedEmails += 1;
      const r = await setLoanBirthday(db, L.id, 'co_borrower', byEmail.get(ce), 'outlook');
      if (r.ok && !r.skipped && !r.unchanged) updated.push({ loan_id: L.id, person: 'co_borrower' });
      else if (r.skipped) skipped.push({ loan_id: L.id, person: 'co_borrower', reason: r.reason });
    }
  }
  return { updated, skipped, contacts: (contacts || []).length, matched_emails: matchedEmails };
}
