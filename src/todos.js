import { TEAM, sqlStr } from './team.js';
import { loadContactIgnore } from './contact_ignore.js';
/** Persistent to-dos for the Today view. */

const OWNERS = new Set(['assistant', 'officer', 'processor', 'team']);

function normOwner(v) {
  const o = String(v || '').trim().toLowerCase();
  return OWNERS.has(o) ? o : null;
}

function normText(v) {
  const t = String(v || '').trim();
  if (!t) return null;
  return t.slice(0, 500);
}

function normClient(v, max) {
  const t = String(v == null ? '' : v).trim();
  return t ? t.slice(0, max) : null;
}

function normDue(v) {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  // Accept YYYY-MM-DD or MM-DD-YYYY
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (m) return `${m[3]}-${m[1]}-${m[2]}`;
  return null;
}

async function ensureTodosTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS todos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        text TEXT NOT NULL,
        owner TEXT NOT NULL,
        due_date TEXT,
        loan_id INTEGER,
        done INTEGER NOT NULL DEFAULT 0,
        created_by TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        done_at TEXT
      )`
    )
    .run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_todos_done_due ON todos(done, due_date)`).run();
}

export async function listTodos(db, { includeDone = true } = {}) {
  await ensureTodosTable(db);
  const sql = includeDone
    ? `SELECT t.*, l.borrower_name AS loan_name
       FROM todos t
       LEFT JOIN loans l ON l.id = t.loan_id
       WHERE (t.loan_id IS NULL OR (l.team_match = 1 AND (l.deleted_at IS NULL OR trim(l.deleted_at) = '')))
         AND (t.dismissed_at IS NULL OR t.done = 1)
       ORDER BY t.done ASC,
         CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END,
         t.due_date ASC,
         t.created_at ASC`
    : `SELECT t.*, l.borrower_name AS loan_name
       FROM todos t
       LEFT JOIN loans l ON l.id = t.loan_id
       WHERE (t.loan_id IS NULL OR (l.team_match = 1 AND (l.deleted_at IS NULL OR trim(l.deleted_at) = '')))
         AND t.done = 0 AND t.dismissed_at IS NULL
       ORDER BY CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END,
         t.due_date ASC, t.created_at ASC`;
  const rows = (await db.prepare(sql).all()).results || [];
  return rows.map(shapeTodo);
}

function shapeTodo(r) {
  return {
    id: r.id,
    text: r.text,
    owner: r.owner,
    due_date: r.due_date || null,
    loan_id: r.loan_id || null,
    loan_name: r.loan_name || null,
    client_name: r.client_name || null,
    client_ref: r.client_ref || null,
    kind: r.kind || null,
    auto_key: r.auto_key || null,
    alert_category: r.alert_category || null,
    alert_draft_notes: r.alert_draft_notes || null,
    alert_weblink: r.alert_weblink || null,
    alert_meta: r.alert_meta || null,
    dismissed_at: r.dismissed_at || null,
    done: !!Number(r.done),
    created_by: r.created_by || null,
    created_at: r.created_at || null,
    done_at: r.done_at || null,
  };
}

export async function createTodo(db, { text, owner, due_date, loan_id, client_name, client_ref, created_by }) {
  await ensureTodosTable(db);
  const t = normText(text);
  const o = normOwner(owner) || 'team';
  if (!t) return { ok: false, error: 'Text is required' };
  const due = normDue(due_date);
  let lid = loan_id != null && loan_id !== '' ? Number(loan_id) : null;
  if (lid != null && (!Number.isFinite(lid) || lid <= 0)) lid = null;
  if (lid != null) {
    const loan = await db.prepare(`SELECT id FROM loans WHERE id = ? AND deleted_at IS NULL`).bind(lid).first();
    if (!loan) return { ok: false, error: 'Loan not found' };
  }
  // Past client (Funding Vouchers) tag — only when not linked to a pipeline loan
  const cname = lid != null ? null : normClient(client_name, 200);
  const cref = cname ? normClient(client_ref, 100) : null;
  const res = await db
    .prepare(
      `INSERT INTO todos (text, owner, due_date, loan_id, client_name, client_ref, done, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .bind(t, o, due, lid, cname, cref, created_by || null)
    .run();
  const id = res.meta?.last_row_id;
  const row = await db
    .prepare(
      `SELECT t.*, l.borrower_name AS loan_name FROM todos t
       LEFT JOIN loans l ON l.id = t.loan_id WHERE t.id = ?`
    )
    .bind(id)
    .first();
  return { ok: true, todo: shapeTodo(row) };
}

export async function updateTodo(db, id, patch) {
  await ensureTodosTable(db);
  const existing = await db.prepare(`SELECT * FROM todos WHERE id = ?`).bind(id).first();
  if (!existing) return { ok: false, error: 'Not found' };

  let text = existing.text;
  let owner = existing.owner;
  let due = existing.due_date;
  let lid = existing.loan_id;
  let cname = existing.client_name || null;
  let cref = existing.client_ref || null;
  let done = Number(existing.done) ? 1 : 0;
  let doneAt = existing.done_at;

  if (patch.text !== undefined) {
    const t = normText(patch.text);
    if (!t) return { ok: false, error: 'Text is required' };
    text = t;
  }
  if (patch.owner !== undefined) {
    const o = normOwner(patch.owner);
    if (!o) return { ok: false, error: 'Invalid owner' };
    owner = o;
  }
  if (patch.due_date !== undefined) {
    due = patch.due_date === null || patch.due_date === '' ? null : normDue(patch.due_date);
    if (patch.due_date && !due) return { ok: false, error: 'Invalid due date' };
  }
  if (patch.loan_id !== undefined) {
    if (patch.loan_id === null || patch.loan_id === '') lid = null;
    else {
      lid = Number(patch.loan_id);
      if (!Number.isFinite(lid) || lid <= 0) return { ok: false, error: 'Invalid loan_id' };
      const loan = await db.prepare(`SELECT id FROM loans WHERE id = ? AND deleted_at IS NULL`).bind(lid).first();
      if (!loan) return { ok: false, error: 'Loan not found' };
    }
  }
  if (patch.client_name !== undefined) {
    cname = normClient(patch.client_name, 200);
    cref = cname ? normClient(patch.client_ref, 100) : null;
  }
  if (lid != null) { cname = null; cref = null; }
  if (patch.done !== undefined) {
    const next = patch.done ? 1 : 0;
    if (next !== done) {
      done = next;
      doneAt = next ? new Date().toISOString() : null;
    }
  }

  await db
    .prepare(
      `UPDATE todos SET text = ?, owner = ?, due_date = ?, loan_id = ?, client_name = ?, client_ref = ?, done = ?, done_at = ?
       WHERE id = ?`
    )
    .bind(text, owner, due, lid, cname, cref, done, doneAt, id)
    .run();

  const row = await db
    .prepare(
      `SELECT t.*, l.borrower_name AS loan_name FROM todos t
       LEFT JOIN loans l ON l.id = t.loan_id WHERE t.id = ?`
    )
    .bind(id)
    .first();
  return { ok: true, todo: shapeTodo(row) };
}

export async function deleteTodo(db, id) {
  await ensureTodosTable(db);
  const existing = await db.prepare(`SELECT id FROM todos WHERE id = ?`).bind(id).first();
  if (!existing) return { ok: false, error: 'Not found' };
  await db.prepare(`DELETE FROM todos WHERE id = ?`).bind(id).run();
  return { ok: true };
}

export async function toggleTodo(db, id) {
  await ensureTodosTable(db);
  const existing = await db.prepare(`SELECT done FROM todos WHERE id = ?`).bind(id).first();
  if (!existing) return { ok: false, error: 'Not found' };
  return updateTodo(db, id, { done: !Number(existing.done) });
}

/** Type-ahead for the Today to-do "Client" field: pipeline loans + past clients. */
export async function searchClients(env, q, { limit = 8 } = {}) {
  const qq = String(q || '').trim();
  if (qq.length < 2) return { results: [] };
  const like = '%' + qq.replace(/[%_]/g, '') + '%';
  let loans = [];
  try {
    loans = (
      await env.DB.prepare(
        `SELECT id, borrower_name, stage, board_tab FROM loans
         WHERE deleted_at IS NULL AND team_match = 1 AND borrower_name LIKE ?
         ORDER BY updated_at DESC LIMIT ?`
      ).bind(like, limit).all()
    ).results || [];
  } catch { loans = []; }
  let past = [];
  try {
    if (env.VOUCHERS_DB) {
      past = (
        await env.VOUCHERS_DB.prepare(
          `SELECT id, borrower, closing_date FROM loans
           WHERE loan_officer = ${sqlStr(TEAM.lo.voucherName)} AND lower(COALESCE(status,'')) = 'closed'
             AND borrower LIKE ?
           ORDER BY closing_date DESC LIMIT ?`
        ).bind(like, limit).all()
      ).results || [];
    }
  } catch { past = []; }
  const results = [];
  for (const l of loans) {
    if (!l.borrower_name) continue;
    results.push({ type: 'loan', id: l.id, name: l.borrower_name, stage: l.stage || null, board_tab: l.board_tab || null });
  }
  let ignoreNames = [];
  try { ignoreNames = (await loadContactIgnore(env.DB)).names.map((n) => String(n).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()); } catch { ignoreNames = []; }
  for (const c of past) {
    if (!c.borrower) continue;
    const bn = String(c.borrower).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (ignoreNames.some((n) => n && (bn === n || bn.includes(n)))) continue;
    results.push({ type: 'client', ref: 'voucher:' + c.id, name: c.borrower, closing_date: c.closing_date || null });
  }
  return { results };
}
