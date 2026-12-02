/**
 * Manually logged partner calls / texts (company D1). Count as touches for Last Touch + Going Cold.
 */
import { partnerNorm } from './partner_contacts.js';

export async function ensurePartnerActivityTable(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS partner_activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      partner_name TEXT NOT NULL,
      partner_name_norm TEXT NOT NULL,
      kind TEXT NOT NULL,            -- call | text | email (Email Started / Broadcast Started; send not confirmed)
      occurred_on TEXT NOT NULL,     -- YYYY-MM-DD (America/Chicago)
      note TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`
  ).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_partner_activity_norm ON partner_activity(partner_name_norm, occurred_on DESC)`).run();
}

export function todayCT(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export async function listPartnerActivity(db, partnerName, { limit = 50 } = {}) {
  const key = partnerNorm(partnerName);
  if (!key) return [];
  try {
    return (await db.prepare(
      `SELECT id, partner_name, kind, occurred_on, note, created_by, created_at FROM partner_activity
       WHERE partner_name_norm = ? ORDER BY occurred_on DESC, id DESC LIMIT ?`
    ).bind(key, limit).all()).results || [];
  } catch (_) {
    return [];
  }
}

export async function addPartnerActivity(db, { partnerName, kind, date, note, source }, userEmail) {
  await ensurePartnerActivityTable(db);
  const name = String(partnerName || '').trim().slice(0, 160);
  const key = partnerNorm(name);
  if (!key) return { ok: false, error: 'Partner name required' };
  const k = String(kind || '').toLowerCase();
  const allowed = { call:1, text:1, email:1, meeting:1, card:1, tracker:1 };
  if (!allowed[k]) return { ok: false, error: 'Type must be Call, Text or Email' };
  const d = String(date || '').trim() || todayCT();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(Date.parse(d))) return { ok: false, error: 'Invalid date' };
  if (d > todayCT()) return { ok: false, error: 'Date cannot be in the future' };
  const n = String(note || '').trim().slice(0, 1000) || null;
  const src = String(source || 'manual').slice(0, 40) || 'manual';
  const res = await db.prepare(
    `INSERT INTO partner_activity (partner_name, partner_name_norm, kind, occurred_on, note, source, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(name, key, k, d, n, src, userEmail || null).run();
  return { ok: true, id: res && res.meta && res.meta.last_row_id };
}

export async function deletePartnerActivity(db, id) {
  await ensurePartnerActivityTable(db);
  const r = await db.prepare(`DELETE FROM partner_activity WHERE id = ?`).bind(Number(id) || 0).run();
  return { ok: true, deleted: (r && r.meta && r.meta.changes) || 0 };
}

/** norm -> { last_on, kind, count } for every partner with logged calls/texts. */
export async function partnerActivityMap(db) {
  const out = Object.create(null);
  try {
    const rows = (await db.prepare(
      `SELECT partner_name_norm AS k, kind, occurred_on, id FROM partner_activity ORDER BY occurred_on DESC, id DESC`
    ).all()).results || [];
    for (const r of rows) {
      const e = out[r.k];
      if (!e) out[r.k] = { last_on: r.occurred_on, kind: r.kind, count: 1 };
      else e.count += 1;
    }
  } catch (_) { /* table missing */ }
  return out;
}
