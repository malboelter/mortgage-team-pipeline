/**
 * Partner notes — keyed by normalized referral partner name (voucher referral_contact).
 */

function partnerNorm(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function ensurePartnerNotesTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS partner_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        partner_name TEXT NOT NULL,
        partner_name_norm TEXT NOT NULL,
        body TEXT NOT NULL,
        author_email TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_partner_notes_norm ON partner_notes(partner_name_norm, created_at DESC)`
    )
    .run();
}

export async function listPartnerNotes(db, partnerName) {
  await ensurePartnerNotesTable(db);
  const key = partnerNorm(partnerName);
  if (!key) return [];
  const rows =
    (
      await db
        .prepare(
          `SELECT id, partner_name, partner_name_norm, body, author_email, created_at
           FROM partner_notes
           WHERE partner_name_norm = ?
           ORDER BY datetime(created_at) DESC
           LIMIT 100`
        )
        .bind(key)
        .all()
    ).results || [];
  return rows;
}

export async function addPartnerNote(db, { partnerName, body, authorEmail }) {
  await ensurePartnerNotesTable(db);
  const name = String(partnerName || '').trim();
  const key = partnerNorm(name);
  const text = String(body || '').trim();
  if (!key) return { ok: false, error: 'Partner name required' };
  if (!text) return { ok: false, error: 'Note required' };
  if (text.length > 4000) return { ok: false, error: 'Note too long' };
  const r = await db
    .prepare(
      `INSERT INTO partner_notes (partner_name, partner_name_norm, body, author_email)
       VALUES (?, ?, ?, ?)`
    )
    .bind(name, key, text, authorEmail || null)
    .run();
  const id = r.meta && r.meta.last_row_id;
  const row = id
    ? await db
        .prepare(
          `SELECT id, partner_name, partner_name_norm, body, author_email, created_at FROM partner_notes WHERE id = ?`
        )
        .bind(id)
        .first()
    : null;
  return { ok: true, note: row };
}
