/**
 * Post-close: first payment date + servicer info (company D1 loans) and the auto
 * "First Payment Email" to-do. Never sends email — the UI builds a preview / mailto.
 * Hooks for later steps (purchase template, servicer follow-up) live in POST_CLOSE_STEPS.
 */
import { ariveCloseDate, householdPeople, listTeamVouchersAll, autoLinkClosedLoans } from './voucher_link.js';
import { mergeClosedLoans } from './vouchers.js';
import { isVoucherStub, sameClosing, sameActualLoan, stubVoucherId } from './closed_board.js';
import { isTeamLoanOfficer } from './access.js';
import { attachCalendarClosings } from './calendar_closings.js';
import { getLoans, getLoanEffectiveTab } from './db.js';
import { TEAM, sqlStr } from './team.js';

// Automatic post-close to-dos (idempotent via todos.auto_key = '<kind>:<loan id>'). Owner is the assistant, tagged to the loan.
//  due(close, fp) -> YYYY-MM-DD; create(close, due, today) -> whether to create a missing to-do.
export const POST_CLOSE_STEPS = [
  { kind: 'first_payment', label: 'First Payment Email', owner: 'assistant',
    due: (close, fp) => (fp ? addDays(fp, -7) : null), create: (close, due, today) => due >= today },
  { kind: 'day_after', label: 'Day After Closing Email / Review Request', owner: 'assistant',
    due: (close) => (close ? addDays(close, 1) : null), create: (close, due, today) => close >= addDays(today, -14) },
  { kind: 'six_month', label: '6 Month Check-In', owner: 'assistant',
    due: (close) => (close ? addMonths(close, 6) : null), create: (close, due, today) => due >= today },
  // Anniversary is handled separately (multi-year). Kept here only for label lookups.
  { kind: 'anniversary', label: 'Year Anniversary', owner: 'assistant',
    due: (close) => (close ? addMonths(close, 12) : null), create: () => false },
];

/** Next anniversary year N (>=1) whose due date (close + N years) is >= today. Null if no close. */
export function nextAnniversaryYear(close, today) {
  if (!close) return null;
  for (let n = 1; n <= 40; n++) {
    const due = addMonths(close, 12 * n);
    if (due >= today) return { year: n, due };
  }
  return null;
}

/** Template slot suffix for anniversary year N (y1, y2, y3, y4, y5a/b/c rotating). */
export function anniversaryTemplateVariant(year) {
  const n = Number(year) || 1;
  if (n <= 1) return 'y1';
  if (n === 2) return 'y2';
  if (n === 3) return 'y3';
  if (n === 4) return 'y4';
  const rot = ['y5a', 'y5b', 'y5c'][(n - 5) % 3];
  return rot;
}

export function anniversaryLabel(year) {
  const n = Number(year) || 1;
  if (n <= 1) return '1 Year Anniversary';
  return n + ' Year Anniversary';
}

export function todayCT(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** 1st of the month after the month following close: close 10-11-2026 -> 12-01-2026. */
export function defaultFirstPaymentDate(closeDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(closeDate || ''));
  if (!m) return null;
  let y = Number(m[1]);
  let mo = Number(m[2]) + 2;
  while (mo > 12) { mo -= 12; y += 1; }
  return `${y}-${String(mo).padStart(2, '0')}-01`;
}

export function addMonths(dateKey, n) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last));
  return t.toISOString().slice(0, 10);
}

export function addDays(dateKey, n) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** Close date for a loan: linked voucher (closing_date on merged row) else Arive/manual. */
export function loanCloseDate(row) {
  // Merged rows carry the precedence-resolved close date (manual > closed voucher > calendar > Arive)
  if (row && row.resolved_closing_date) return String(row.resolved_closing_date).slice(0, 10);
  if (row && row.closing_date) return String(row.closing_date).slice(0, 10);
  if (row && row.calendar_closing_date) return String(row.calendar_closing_date).slice(0, 10);
  return ariveCloseDate(row || {});
}

/** Precedence: manual override > Arive (Zapier firstPaymentDate) > computed default. */
export function firstPaymentInfo(row) {
  const close = loanCloseDate(row);
  const computed = defaultFirstPaymentDate(close);
  const manual = row && row.first_payment_date ? String(row.first_payment_date).slice(0, 10) : null;
  const arive = row && row.first_payment_arive ? String(row.first_payment_arive).slice(0, 10) : null;
  const date = manual || arive || computed;
  const source = manual ? 'manual' : arive ? 'arive' : computed ? 'computed' : null;
  return { close_date: close, first_payment_auto: computed, first_payment_computed: computed, first_payment_arive: arive, first_payment_manual: manual, first_payment_date: date, first_payment_source: source };
}


function firstsOverlap(a, b) {
  for (const x of a || []) for (const y of b || []) {
    if (!x || !y || String(x).length < 2 || String(y).length < 2) continue;
    const xs = String(x).toLowerCase(), ys = String(y).toLowerCase();
    if (xs === ys) return true;
    if (xs.length >= 3 && ys.length >= 3 && (xs.startsWith(ys) || ys.startsWith(xs))) return true;
  }
  return false;
}

/** Same household: shared last name plus overlapping first name ("Rufus Testerton" ~ "Rufus & Mary Jo Testerton"). */
export function postCloseNamesMatch(a, b) {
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

function rowForCloseMatch(r) {
  const d = loanCloseDate(r);
  return d ? { ...r, closing_date: d, est_closing_date: r.est_closing_date || d } : r;
}

export function anniversaryYearFromKey(autoKey) {
  const m = /:y(\d+)$/.exec(String(autoKey || ''));
  return m ? m[1] : '';
}

export function postCloseGroupKind(kind, autoKey) {
  if (kind === 'anniversary') return 'anniversary:y' + (anniversaryYearFromKey(autoKey) || '1');
  return String(kind || '');
}

function isManualTodo(t) {
  return !String((t && t.created_by) || '').startsWith('auto:');
}

function preferPostCloseLoan(a, b) {
  const as = isVoucherStub(a) ? 1 : 0;
  const bs = isVoucherStub(b) ? 1 : 0;
  if (as !== bs) return as - bs;
  const ad = String(a && a.board_tab || '') === 'dead' ? 1 : 0;
  const bd = String(b && b.board_tab || '') === 'dead' ? 1 : 0;
  if (ad !== bd) return ad - bd;
  return (Number(a && a.id) || 0) - (Number(b && b.id) || 0);
}

/** Rows that should receive post-close to-dos: every real Arive loan, plus one stub per person+closing when no Arive file exists. */
export function pickCanonicalPostCloseRows(rows) {
  const list = (rows || []).filter((r) => r && r.id && r.source !== 'voucher' && Number(r.team_match) !== 0);
  const reals = list.filter((r) => !isVoucherStub(r));
  const stubs = list.filter((r) => isVoucherStub(r));
  const keep = reals.slice();
  const leftover = [];
  for (const s of stubs) {
    const sm = rowForCloseMatch(s);
    const aliased = reals.some((a) => postCloseNamesMatch(a.borrower_name, s.borrower_name) && sameClosing(rowForCloseMatch(a), sm));
    if (!aliased) leftover.push(s);
  }
  const used = new Set();
  for (let i = 0; i < leftover.length; i++) {
    if (used.has(i)) continue;
    const group = [leftover[i]];
    used.add(i);
    for (let j = i + 1; j < leftover.length; j++) {
      if (used.has(j)) continue;
      if (postCloseNamesMatch(leftover[i].borrower_name, leftover[j].borrower_name) && sameClosing(rowForCloseMatch(leftover[i]), rowForCloseMatch(leftover[j]))) {
        group.push(leftover[j]);
        used.add(j);
      }
    }
    group.sort(preferPostCloseLoan);
    keep.push(group[0]);
  }
  return keep;
}

function pickKeeperTodo(items, loansById) {
  const withLoan = items.map((t) => ({ t, L: loansById.get(Number(t.loan_id)) || { id: t.loan_id, borrower_name: t.borrower_name, arive_loan_id: t.arive_loan_id, board_tab: t.board_tab, est_closing_date: t.est_closing_date, closing_date: t.est_closing_date, source: t.source } }));
  const done = withLoan.filter((x) => Number(x.t.done) === 1);
  if (done.length) {
    done.sort((a, b) => preferPostCloseLoan(a.L, b.L) || (Number(a.t.id) - Number(b.t.id)));
    return done[0].t;
  }
  const manuals = withLoan.filter((x) => isManualTodo(x.t));
  const pool = manuals.length ? manuals : withLoan;
  pool.sort((a, b) => preferPostCloseLoan(a.L, b.L) || (Number(a.t.id) - Number(b.t.id)));
  return pool[0].t;
}

/** Group open+done post-close to-dos of the same type for the same person and closing. */
export function planPostCloseTodoDedup(todos, loans) {
  const loansById = new Map();
  for (const L of loans || []) if (L && L.id != null) loansById.set(Number(L.id), L);
  const items = (todos || []).filter((t) => t && POST_CLOSE_STEPS.some((s) => s.kind === t.kind) && !t.dismissed_at);
  const used = new Set();
  const keep = [];
  const dismiss = [];
  for (let i = 0; i < items.length; i++) {
    if (used.has(items[i].id)) continue;
    const Li = loansById.get(Number(items[i].loan_id)) || items[i];
    const group = [items[i]];
    used.add(items[i].id);
    for (let j = i + 1; j < items.length; j++) {
      if (used.has(items[j].id)) continue;
      if (postCloseGroupKind(items[i].kind, items[i].auto_key) !== postCloseGroupKind(items[j].kind, items[j].auto_key)) continue;
      const Lj = loansById.get(Number(items[j].loan_id)) || items[j];
      const ni = (Li && Li.borrower_name) || items[i].borrower_name || items[i].text;
      const nj = (Lj && Lj.borrower_name) || items[j].borrower_name || items[j].text;
      if (!postCloseNamesMatch(ni, nj)) continue;
      if (!sameClosing(rowForCloseMatch(Li), rowForCloseMatch(Lj))) continue;
      group.push(items[j]);
      used.add(items[j].id);
    }
    const keeper = pickKeeperTodo(group, loansById);
    keep.push(keeper.id);
    const keeperDone = group.some((t) => Number(t.done) === 1);
    for (const t of group) {
      if (t.id === keeper.id) continue;
      if (Number(t.done) === 1) continue; // never dismiss a done to-do
      if (isManualTodo(t)) continue;
      // If any copy is already done, also drop leftover open copies of the same item.
      if (keeperDone || group.length > 1) dismiss.push({ id: t.id, kept_id: keeper.id, kind: t.kind, auto_key: t.auto_key, loan_id: t.loan_id });
    }
  }
  return { keep, dismiss };
}

export async function dismissDuplicatePostCloseTodos(db) {
  let todos = [];
  let loans = [];
  try {
    todos = (await db.prepare(
      `SELECT t.id, t.kind, t.auto_key, t.due_date, t.done, t.dismissed_at, t.created_by, t.text, t.loan_id,
              l.borrower_name, l.arive_loan_id, l.board_tab, l.est_closing_date, l.estimated_funding_date, l.base_loan_amount
       FROM todos t LEFT JOIN loans l ON l.id = t.loan_id
       WHERE t.kind IN ('first_payment','day_after','six_month','anniversary')`
    ).all()).results || [];
  } catch (_) { return { dismissed: [] }; }
  try {
    const ids = [...new Set(todos.map((t) => Number(t.loan_id)).filter((n) => n > 0))];
    if (ids.length) {
      loans = (await db.prepare(
        `SELECT id, borrower_name, arive_loan_id, board_tab, est_closing_date, estimated_funding_date, base_loan_amount
         FROM loans WHERE id IN (${ids.map(() => '?').join(',')})`
      ).bind(...ids).all()).results || [];
    }
  } catch (_) { loans = []; }
  const plan = planPostCloseTodoDedup(todos, loans);
  const dismissed = [];
  for (const d of plan.dismiss) {
    try {
      const res = await db.prepare(
        `UPDATE todos SET dismissed_at = COALESCE(dismissed_at, datetime('now'))
         WHERE id = ? AND IFNULL(done,0) = 0 AND dismissed_at IS NULL AND created_by LIKE 'auto:%'`
      ).bind(d.id).run();
      if (res && res.meta && res.meta.changes) dismissed.push(d);
    } catch (_) { /* skip one */ }
  }
  return { dismissed, kept: plan.keep.length, planned: plan.dismiss.length };
}

/** Closed Arive loans merged with voucher truth (auto-links first). */
export async function closedRowsWithTruth(env) {
  const closed = (await getLoans(env.DB, { tab: 'closed', limit: 500 })).loans || [];
  try { await attachCalendarClosings(env.DB, closed); } catch (_) { /* non-fatal */ }
  if (!env.VOUCHERS_DB) return { closed, rows: closed, auto: { status: {}, created: [], links: [] } };
  const allV = await listTeamVouchersAll(env.VOUCHERS_DB);
  const auto = await autoLinkClosedLoans(env.DB, closed, allV);
  const rows = mergeClosedLoans(closed, [], auto.links, { allVouchers: allV, status: auto.status });
  return { closed, rows, auto };
}

/** Webhook: store Arive first payment date; if it changed, move/create that loan's First Payment Email to-do. */
export async function applyAriveFirstPayment(env, loanId, dateKey) {
  if (!loanId || !dateKey) return { changed: false };
  const cur = await env.DB.prepare(`SELECT first_payment_arive FROM loans WHERE id = ?`).bind(Number(loanId)).first();
  if (!cur || cur.first_payment_arive === dateKey) return { changed: false };
  await env.DB.prepare(`UPDATE loans SET first_payment_arive = ?, first_payment_arive_at = datetime('now') WHERE id = ?`).bind(dateKey, Number(loanId)).run();
  let todos = null;
  try {
    const tab = await getLoanEffectiveTab(env.DB, loanId);
    const hasTodo = await env.DB.prepare(`SELECT id FROM todos WHERE auto_key = ?`).bind('first_payment:' + loanId).first();
    if (String(tab || '') === 'closed' || hasTodo) {
      const { rows } = await closedRowsWithTruth(env);
      let mine = rows.filter((x) => Number(x.id) === Number(loanId));
      if (!mine.length && hasTodo) {
        const l = await env.DB.prepare(`SELECT * FROM loans WHERE id = ?`).bind(Number(loanId)).first();
        if (l) mine = [{ ...l, source: 'arive' }];
      }
      todos = await syncFirstPaymentTodos(env.DB, mine);
    }
  } catch (e) { todos = { error: e && e.message }; }
  return { changed: true, previous: cur.first_payment_arive || null, todos };
}

function clean(v, max) {
  if (v === undefined) return undefined;
  const s = String(v == null ? '' : v).trim();
  return s ? s.slice(0, max) : null;
}

/** PATCH servicing fields (+ first payment override; '' clears override back to auto). */
export async function updateServicing(db, loanId, body, userEmail) {
  const sets = [];
  const binds = [];
  if (body.first_payment_date !== undefined) {
    const v = String(body.first_payment_date || '').trim();
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return { ok: false, error: 'First payment date must be YYYY-MM-DD' };
    sets.push('first_payment_date = ?'); binds.push(v || null);
  }
  const fields = { servicer_name: 160, servicer_website: 300, servicer_phone: 60, servicer_email: 200, servicer_address: 300 };
  for (const [k, max] of Object.entries(fields)) {
    const v = clean(body[k], max);
    if (v === undefined) continue;
    if (k === 'servicer_email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { ok: false, error: 'Invalid servicer email' };
    sets.push(`${k} = ?`); binds.push(v);
  }
  if (!sets.length) return { ok: true, unchanged: true };
  sets.push('servicing_updated_by = ?', "servicing_updated_at = datetime('now')");
  binds.push(userEmail || null, Number(loanId));
  await db.prepare(`UPDATE loans SET ${sets.join(', ')} WHERE id = ?`).bind(...binds).run();
  return { ok: true };
}

/**
 * Create / update the "First Payment Email" to-do for closed loans (idempotent via todos.auto_key).
 * closedRows: merged Closed Loans rows (Arive rows carry id; voucher truth applied when linked).
 * Creates only when due date >= today (CT). Updates due date of an open to-do when the first payment date changes.
 */
export async function syncFirstPaymentTodos(db, closedRows, { now = new Date() } = {}) {
  const today = todayCT(now);
  const rows = pickCanonicalPostCloseRows(closedRows);
  if (!rows.length) {
    const d0 = await dismissDuplicatePostCloseTodos(db);
    return { created: [], updated: [], dismissed: d0.dismissed || [] };
  }
  let existing = [];
  try {
    existing = (await db.prepare(`SELECT id, auto_key, due_date, done, text FROM todos WHERE auto_key IS NOT NULL`).all()).results || [];
  } catch (_) { return { created: [], updated: [], error: 'todos.auto_key missing' }; }
  const byKey = new Map(existing.map((t) => [t.auto_key, t]));
  const created = [];
  const updated = [];
  for (const r of rows) {
    const info = firstPaymentInfo(r);
    const close = info.close_date;
    for (const step of POST_CLOSE_STEPS) {
      if (step.kind === 'anniversary') continue; // multi-year path below
      const due = step.due(close, info.first_payment_date);
      if (!due) continue;
      const key = step.kind + ':' + r.id;
      const t = byKey.get(key);
      if (t) {
        if (!Number(t.done) && t.due_date !== due) {
          await db.prepare(`UPDATE todos SET due_date = ? WHERE id = ?`).bind(due, t.id).run();
          updated.push({ todo_id: t.id, kind: step.kind, loan_id: r.id, due_date: due });
        }
        continue;
      }
      if (!step.create(close, due, today)) continue;
      const name = r.borrower_name || 'Borrower';
      const res = await db.prepare(
        `INSERT OR IGNORE INTO todos (text, owner, due_date, loan_id, done, created_by, auto_key, kind)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
      ).bind(`${step.label}: ${name}`, step.owner, due, Number(r.id), 'auto:' + step.kind.replace(/_/g, '-'), key, step.kind).run();
      if (res && res.meta && res.meta.changes) created.push({ todo_id: res.meta.last_row_id, kind: step.kind, loan_id: r.id, borrower: name, close_date: close, due_date: due });
    }
    // Multi-year anniversary: only the next upcoming year (due >= today). auto_key anniversary:<id>:y<N>
    const next = nextAnniversaryYear(close, today);
    if (next) {
      const key = 'anniversary:' + r.id + ':y' + next.year;
      const legacy = byKey.get('anniversary:' + r.id); // pre-migration safety
      const t = byKey.get(key) || legacy;
      const label = anniversaryLabel(next.year);
      const name = r.borrower_name || 'Borrower';
      if (t) {
        if (!Number(t.done) && (t.due_date !== next.due || t.auto_key !== key || !(String(t.text || '').startsWith(label)))) {
          await db.prepare(`UPDATE todos SET due_date = ?, auto_key = ?, text = ?, kind = 'anniversary' WHERE id = ?`)
            .bind(next.due, key, label + ': ' + name, t.id).run();
          updated.push({ todo_id: t.id, kind: 'anniversary', year: next.year, loan_id: r.id, due_date: next.due });
        }
      } else {
        const res = await db.prepare(
          `INSERT OR IGNORE INTO todos (text, owner, due_date, loan_id, done, created_by, auto_key, kind)
           VALUES (?, 'assistant', ?, ?, 0, 'auto:anniversary', ?, 'anniversary')`
        ).bind(label + ': ' + name, next.due, Number(r.id), key).run();
        if (res && res.meta && res.meta.changes) {
          created.push({ todo_id: res.meta.last_row_id, kind: 'anniversary', year: next.year, loan_id: r.id, borrower: name, close_date: close, due_date: next.due });
          byKey.set(key, { id: res.meta.last_row_id, auto_key: key, due_date: next.due, done: 0 });
        }
      }
      // Dismiss older open anniversary keys for this loan (past years) so Action Items stay clean.
      for (const [k, ot] of byKey.entries()) {
        if (!k.startsWith('anniversary:' + r.id + ':')) continue;
        if (k === key) continue;
        if (Number(ot.done)) continue;
        await db.prepare(`UPDATE todos SET done = 1, done_at = datetime('now'), dismissed_at = COALESCE(dismissed_at, datetime('now')) WHERE id = ?`).bind(ot.id).run();
        updated.push({ todo_id: ot.id, kind: 'anniversary', loan_id: r.id, retired: true });
      }
    }
  }
  const dups = await dismissDuplicatePostCloseTodos(db);
  let nonTeam = { dismissed: [] };
  try { nonTeam = await dismissOpenTodosForNonTeamLoans(db); } catch (_) { nonTeam = { dismissed: [] }; }
  return { created, updated, dismissed: [...(dups.dismissed || []), ...(nonTeam.dismissed || [])] };
}

export async function dismissOpenTodosForNonTeamLoans(db) {
  if (!db) return { dismissed: [] };
  const rows = (await db.prepare(
    `SELECT t.id FROM todos t
     JOIN loans l ON l.id = t.loan_id
     WHERE t.done = 0 AND t.dismissed_at IS NULL
       AND t.created_by LIKE 'auto:%'
       AND COALESCE(l.team_match, 1) = 0`
  ).all()).results || [];
  const now = new Date().toISOString();
  const dismissed = [];
  for (const r of rows) {
    await db.prepare(`UPDATE todos SET dismissed_at = ? WHERE id = ? AND done = 0 AND dismissed_at IS NULL`).bind(now, r.id).run();
    dismissed.push(r.id);
  }
  return { dismissed };
}

/**
 * Decide which voucher stubs should stay visible (team LO) vs hidden
 * (team_match=0, not deleted). Live vouchers use the officer on the voucher.
 * Orphans (voucher id gone) are hidden only when they match a assistant-as-LO
 * closed file, so historical team-LO stubs stay put.
 */
export function planStubTeamMatch(stubs, vouchersById, assistantClosed) {
  const hidden = [];
  const kept = [];
  const closed = Array.isArray(assistantClosed) ? assistantClosed : [];
  for (const s of stubs || []) {
    const vid = stubVoucherId(s);
    const v = vid && vouchersById ? vouchersById.get(Number(vid)) : null;
    if (v) {
      if (isTeamLoanOfficer(v.loan_officer || v.lo_email || v.lo_name)) kept.push(s);
      else hidden.push(s);
      continue;
    }
    const row = {
      borrower_name: s.borrower_name,
      est_closing_date: s.est_closing_date || s.closing_date,
      closing_date: s.closing_date || s.est_closing_date,
      base_loan_amount: s.base_loan_amount,
      loan_purpose: s.loan_purpose,
      property_address: s.property_address,
    };
    const match = closed.some((m) => sameActualLoan(row, {
      borrower_name: m.borrower_name || m.borrower,
      est_closing_date: m.est_closing_date || m.closing_date,
      closing_date: m.closing_date || m.est_closing_date,
      base_loan_amount: m.base_loan_amount || m.loan_amount,
      loan_purpose: m.loan_purpose || m.purchase_refinance,
      property_address: m.property_address,
    }));
    if (match) hidden.push(s);
    else kept.push(s);
  }
  return { hidden, kept };
}

export async function dismissOpenTodosForLoans(db, loanIds) {
  const ids = [...new Set((loanIds || []).map((n) => Number(n)).filter((n) => n > 0))];
  if (!db || !ids.length) return { dismissed: [] };
  const dismissed = [];
  const now = new Date().toISOString();
  for (let i = 0; i < ids.length; i += 40) {
    const part = ids.slice(i, i + 40);
    const rows = (await db.prepare(
      `SELECT id FROM todos
       WHERE loan_id IN (${part.map(() => '?').join(',')})
         AND done = 0 AND dismissed_at IS NULL
         AND created_by LIKE 'auto:%'`
    ).bind(...part).all()).results || [];
    for (const r of rows) {
      await db.prepare(`UPDATE todos SET dismissed_at = ? WHERE id = ? AND done = 0 AND dismissed_at IS NULL`).bind(now, r.id).run();
      dismissed.push(r.id);
    }
  }
  return { dismissed };
}

async function loadAssistantClosedFiles(env) {
  const out = [];
  if (env.VOUCHERS_DB) {
    try {
      const rows = (await env.VOUCHERS_DB.prepare(
        `SELECT id, borrower, loan_amount, closing_date, purchase_refinance, loan_officer
         FROM loans WHERE loan_officer LIKE ${sqlStr(TEAM.loa.first + '%')} AND lower(COALESCE(status,'')) = 'closed' LIMIT 200`
      ).all()).results || [];
      for (const r of rows) {
        out.push({
          borrower_name: r.borrower,
          closing_date: r.closing_date,
          base_loan_amount: r.loan_amount,
          loan_purpose: r.purchase_refinance,
          voucher_id: r.id,
        });
      }
    } catch (_) { /* ignore */ }
  }
  try {
    const rows = (await env.DB.prepare(
      `SELECT id, borrower_name, est_closing_date, estimated_funding_date, base_loan_amount, loan_purpose, property_address, stage
       FROM loans
       WHERE (deleted_at IS NULL OR trim(deleted_at) = '')
         AND arive_loan_id NOT LIKE 'voucher:%' AND arive_loan_id NOT LIKE 'import:%'
         AND lower(COALESCE(lo_email,'')) = ${sqlStr(TEAM.loa.email)}
         AND (
           upper(COALESCE(stage,'')) IN ('LOAN_FUNDED','BROKER_CHECK_RECEIVED','COMMISSION_PAID')
           OR (est_closing_date IS NOT NULL AND trim(est_closing_date) != '')
           OR (estimated_funding_date IS NOT NULL AND trim(estimated_funding_date) != '')
         )`
    ).all()).results || [];
    for (const r of rows) {
      out.push({
        borrower_name: r.borrower_name,
        est_closing_date: r.est_closing_date,
        closing_date: r.estimated_funding_date,
        base_loan_amount: r.base_loan_amount,
        loan_purpose: r.loan_purpose,
        property_address: r.property_address,
      });
    }
  } catch (_) { /* ignore */ }
  return out;
}

export async function syncStubTeamMatch(env) {
  if (!env || !env.DB) return { hidden: [], kept: 0, updated: 0 };
  const stubs = (await env.DB.prepare(
    `SELECT id, arive_loan_id, borrower_name, est_closing_date, base_loan_amount, loan_purpose, property_address, team_match, board_tab
     FROM loans
     WHERE (deleted_at IS NULL OR trim(deleted_at) = '')
       AND (arive_loan_id LIKE 'voucher:%' OR arive_loan_id LIKE 'import:%')`
  ).all()).results || [];
  const vids = stubs.map((s) => stubVoucherId(s)).filter(Boolean);
  const vouchersById = new Map();
  if (env.VOUCHERS_DB && vids.length) {
    for (let i = 0; i < vids.length; i += 80) {
      const part = vids.slice(i, i + 80);
      try {
        const rows = (await env.VOUCHERS_DB.prepare(
          `SELECT id, borrower, loan_officer, loan_amount, closing_date, purchase_refinance, status
           FROM loans WHERE id IN (${part.map(() => '?').join(',')})`
        ).bind(...part).all()).results || [];
        for (const r of rows) vouchersById.set(Number(r.id), r);
      } catch (_) { /* ignore batch */ }
    }
  }
  const assistantClosed = await loadAssistantClosedFiles(env);
  const plan = planStubTeamMatch(stubs, vouchersById, assistantClosed);
  let updated = 0;
  for (const s of plan.hidden) {
    if (Number(s.team_match) === 0) continue;
    await env.DB.prepare(`UPDATE loans SET team_match = 0 WHERE id = ? AND (arive_loan_id LIKE 'voucher:%' OR arive_loan_id LIKE 'import:%')`).bind(s.id).run();
    updated += 1;
    s.team_match = 0;
  }
  for (const s of plan.kept) {
    if (Number(s.team_match) === 1) continue;
    await env.DB.prepare(`UPDATE loans SET team_match = 1 WHERE id = ? AND (arive_loan_id LIKE 'voucher:%' OR arive_loan_id LIKE 'import:%')`).bind(s.id).run();
    updated += 1;
    s.team_match = 1;
  }
  const hideIds = plan.hidden.map((s) => s.id);
  const todos = await dismissOpenTodosForLoans(env.DB, hideIds);
  return { hidden: plan.hidden, kept: plan.kept.length, updated, dismissed_todos: todos.dismissed || [] };
}

/**
 * Upsert pipeline loan stubs for team-LO closed vouchers that have no Arive loan,
 * so multi-year anniversary (and birthday later) can attach to a real loans.id.
 * Idempotent on arive_loan_id = 'voucher:<id>'. Only team-LO vouchers; assistant-as-LO
 * files stay in D1 if they already exist but are hidden via team_match=0.
 */
export async function ensureVoucherClosedLoans(env) {
  if (!env.VOUCHERS_DB) return { created: 0, linked: 0 };
  const vouchers = await listTeamVouchersAll(env.VOUCHERS_DB, { limit: 800 });
  const allV = (vouchers || []).filter((v) => /closed/i.test(String(v.status || 'closed')) && isTeamLoanOfficer(v.loan_officer || ''));
  const existing = (await env.DB.prepare(
    `SELECT id, arive_loan_id FROM loans WHERE arive_loan_id LIKE 'voucher:%' AND deleted_at IS NULL`
  ).all()).results || [];
  const byKey = new Map(existing.map((r) => [r.arive_loan_id, r.id]));
  // Linked voucher ids (already have an Arive loan)
  const linkedVids = new Set(
    ((await env.DB.prepare(`SELECT voucher_id FROM loan_merges WHERE kind = 'arive_voucher'`).all()).results || [])
      .map((r) => Number(r.voucher_id))
  );
  let created = 0, linked = 0;
  for (const v of allV) {
    const vid = Number(v.voucher_id);
    if (!vid || linkedVids.has(vid)) continue;
    const key = 'voucher:' + vid;
    let loanId = byKey.get(key);
    if (!loanId) {
      const close = String(v.closing_date || '').slice(0, 10) || null;
      const purpose = /refi/i.test(String(v.loan_purpose || '')) ? 'Refinance' : (/purch/i.test(String(v.loan_purpose || '')) ? 'Purchase' : (v.loan_purpose || null));
      const res = await env.DB.prepare(
        `INSERT INTO loans (arive_loan_id, borrower_name, stage, board_tab, team_match, base_loan_amount, loan_purpose, referral_name, est_closing_date, est_closing_source, property_state, occupancy_type, occupancy_source, ingested_at, updated_at)
         VALUES (?, ?, 'COMMISSION_PAID', 'closed', 1, ?, ?, ?, ?, 'voucher', ?, ?, ?, datetime('now'), datetime('now'))`
      ).bind(key, v.borrower_name || 'Borrower', v.base_loan_amount ?? null, purpose, v.referral_name || null, close, v.property_state || null, v.occupancy || null, v.occupancy ? 'voucher' : null).run();
      loanId = res && res.meta && res.meta.last_row_id;
      if (loanId) { created += 1; byKey.set(key, loanId); }
    }
    if (loanId) {
      const link = await env.DB.prepare(
        `INSERT OR IGNORE INTO loan_merges (kind, keep_loan_id, voucher_id, reason, created_by) VALUES ('arive_voucher', ?, ?, 'voucher-stub', 'auto-voucher-stub')`
      ).bind(Number(loanId), vid).run();
      if (link && link.meta && link.meta.changes) linked += 1;
      linkedVids.add(vid);
    }
  }
  let team = { hidden: [], kept: 0, updated: 0, dismissed_todos: [] };
  try { team = await syncStubTeamMatch(env); } catch (_) { /* non-fatal */ }
  return { created, linked, stubs: byKey.size, hidden_team: (team.hidden || []).length, team_updated: team.updated || 0, dismissed_todos: team.dismissed_todos || [] };
}
