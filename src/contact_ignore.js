/**
 * Employee / ignore list (company D1). People here are never matched as a
 * loan, client, or partner contact (Recent Email Activity, calendar tags,
 * Past Clients, Today counts). kind: name | email | domain.
 * A domain entry only blocks client matching for names paired with that
 * domain's addresses (team members cc'd on mail are never "clients").
 */
import { TEAM } from './team.js';
export function defaultContactIgnore() {
  return [{ kind: 'domain', value: TEAM.internalDomain, reason: 'Team Addresses Never Match As Clients' }];
}

export async function ensureContactIgnoreTable(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS contact_ignore (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      value TEXT NOT NULL,
      value_norm TEXT NOT NULL,
      reason TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (kind, value_norm)
    )`
  ).run();
}

function normVal(kind, v) {
  const s = String(v || '').trim().toLowerCase();
  if (kind === 'domain') return s.replace(/^@/, '');
  if (kind === 'name') return s.replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s;
}

/** { names: [display], emails: Set, domains: [] } — falls back to defaults if table missing. */
export async function loadContactIgnore(db) {
  let rows = null;
  try {
    rows = (await db.prepare(`SELECT kind, value FROM contact_ignore`).all()).results || [];
  } catch (_) {
    rows = null;
  }
  rows = (rows || []).concat(defaultContactIgnore());
  const out = { names: [], emails: new Set(), domains: [] };
  for (const r of rows) {
    const k = String(r.kind || '').toLowerCase();
    const v = normVal(k, r.value);
    if (!v) continue;
    if (k === 'name') out.names.push(String(r.value).trim());
    else if (k === 'email') out.emails.add(v);
    else if (k === 'domain') out.domains.push(v);
  }
  return out;
}

export async function listContactIgnore(db) {
  try {
    return (await db.prepare(`SELECT id, kind, value, reason, created_at FROM contact_ignore ORDER BY kind, value`).all()).results || [];
  } catch (_) {
    return [];
  }
}

export async function addContactIgnore(db, { kind, value, reason }, userEmail) {
  await ensureContactIgnoreTable(db);
  const k = String(kind || '').toLowerCase();
  if (!['name', 'email', 'domain'].includes(k)) return { ok: false, error: 'kind must be name, email, or domain' };
  const v = String(value || '').trim().slice(0, 200);
  const n = normVal(k, v);
  if (!n) return { ok: false, error: 'value required' };
  await db.prepare(
    `INSERT INTO contact_ignore (kind, value, value_norm, reason, created_by) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(kind, value_norm) DO UPDATE SET reason = COALESCE(excluded.reason, contact_ignore.reason)`
  ).bind(k, v, n, reason ? String(reason).slice(0, 200) : null, userEmail || null).run();
  return { ok: true };
}

export async function removeContactIgnore(db, id) {
  await ensureContactIgnoreTable(db);
  await db.prepare(`DELETE FROM contact_ignore WHERE id = ?`).bind(Number(id) || 0).run();
  return { ok: true };
}

export function emailInDomains(email, domains) {
  const e = String(email || '').toLowerCase().trim();
  const at = e.lastIndexOf('@');
  if (at < 0) return false;
  const d = e.slice(at + 1);
  return (domains || []).some((x) => d === x || d.endsWith('.' + x));
}
