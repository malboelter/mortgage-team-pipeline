/**
 * Durable referral-partner exclusion list.
 * Hides non-partners from Partners tab, Today Going Cold, and voucher partner APIs.
 * Does not delete voucher source rows.
 */

/** Seed names that are not real referral partners (exact, case-insensitive). Add your own from the app. */
export const DEFAULT_PARTNER_EXCLUSIONS = [
  'Family / Friend',
  'Financial Advisor',
  'Search Engine',
  'Past Client - Example',
];

/** Always-on generic / lead-source patterns (case-insensitive). */
const BUILTIN_EXACT = new Set(
  [
    '',
    'past client',
    'n/a',
    'na',
    'none',
    '-',
    'family / friend',
    'family/friend',
    'family friend',
    'search engine',
    'financial advisor',
  ].map((s) => s.toLowerCase())
);

function collapseSpaces(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalize for exact-match exclusion keys. */
export function normExclusionName(s) {
  return collapseSpaces(s)
    .replace(/[./]/g, (ch) => (ch === '/' ? ' / ' : ch))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Pattern rules that always hide a referral_contact, even without a table row.
 * - Past Client / Past Client - *
 * - Family/Friend variants
 * - Search Engine, Financial Advisor
 * - Lead-source-ish and bank suffixes
 */
export function matchesBuiltinPartnerExclusion(name) {
  const raw = String(name || '').trim();
  if (!raw) return true;
  const n = collapseSpaces(raw);
  if (BUILTIN_EXACT.has(n)) return true;
  // Family / Friend with optional slash spacing
  if (/^family\s*\/?\s*friend$/.test(n)) return true;
  if (n === 'past client' || n.startsWith('past client -') || n.startsWith('past client –')) return true;
  if (n === 'search engine' || n === 'financial advisor') return true;
  // Lead sources / channels
  if (
    /^(google|zillow|facebook|instagram|linkedin|website|web lead|online|referral network|open house|sign|yard sign)$/.test(
      n
    )
  )
    return true;
  // Bank / credit union as referral source (not a person)
  if (/(bank|credit union)$/.test(n)) return true;
  return false;
}

export function isExcludedPartnerName(name, exclusionNormSet) {
  if (matchesBuiltinPartnerExclusion(name)) return true;
  const key = normExclusionName(name);
  if (!key) return true;
  if (exclusionNormSet && exclusionNormSet.has(key)) return true;
  // Also check raw lowercase trim for safety
  const loose = collapseSpaces(name);
  if (exclusionNormSet && exclusionNormSet.has(loose)) return true;
  return false;
}

export async function ensurePartnerExclusionsTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS partner_exclusions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        name_norm TEXT NOT NULL UNIQUE,
        reason TEXT,
        created_by TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_partner_exclusions_norm ON partner_exclusions(name_norm)`).run();
}

/** Insert seed rows if missing. Idempotent. */
export async function seedDefaultPartnerExclusions(db, { createdBy = 'system' } = {}) {
  await ensurePartnerExclusionsTable(db);
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO partner_exclusions (name, name_norm, reason, created_by)
     VALUES (?, ?, ?, ?)`
  );
  const batch = [];
  for (const name of DEFAULT_PARTNER_EXCLUSIONS) {
    const name_norm = normExclusionName(name);
    if (!name_norm) continue;
    batch.push(stmt.bind(name, name_norm, 'Seeded non-partner exclusion', createdBy));
  }
  if (batch.length) await db.batch(batch);
  return { seeded: batch.length };
}

export async function loadPartnerExclusionSet(db) {
  await ensurePartnerExclusionsTable(db);
  await seedDefaultPartnerExclusions(db);
  const rows = (await db.prepare(`SELECT name_norm FROM partner_exclusions`).all()).results || [];
  return new Set(rows.map((r) => String(r.name_norm || '').toLowerCase()).filter(Boolean));
}

export async function listPartnerExclusions(db) {
  await ensurePartnerExclusionsTable(db);
  await seedDefaultPartnerExclusions(db);
  const rows =
    (await db.prepare(`SELECT id, name, name_norm, reason, created_by, created_at FROM partner_exclusions ORDER BY name COLLATE NOCASE`).all())
      .results || [];
  return rows;
}

export async function addPartnerExclusion(db, { name, reason = null, createdBy = null } = {}) {
  await ensurePartnerExclusionsTable(db);
  const trimmed = String(name || '').trim();
  if (!trimmed) return { ok: false, error: 'Name required' };
  if (trimmed.length > 200) return { ok: false, error: 'Name too long' };
  const name_norm = normExclusionName(trimmed);
  try {
    const r = await db
      .prepare(
        `INSERT INTO partner_exclusions (name, name_norm, reason, created_by)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(name_norm) DO UPDATE SET
           name = excluded.name,
           reason = COALESCE(excluded.reason, partner_exclusions.reason)`
      )
      .bind(trimmed, name_norm, reason ? String(reason).slice(0, 200) : null, createdBy || null)
      .run();
    const row = await db.prepare(`SELECT id, name, name_norm, reason, created_by, created_at FROM partner_exclusions WHERE name_norm = ?`).bind(name_norm).first();
    return { ok: true, exclusion: row, meta: r.meta };
  } catch (e) {
    return { ok: false, error: e.message || 'Insert failed' };
  }
}

export async function deletePartnerExclusion(db, id) {
  const n = Number(id);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, error: 'Invalid id' };
  const existing = await db.prepare(`SELECT id, name FROM partner_exclusions WHERE id = ?`).bind(n).first();
  if (!existing) return { ok: false, error: 'Not found' };
  await db.prepare(`DELETE FROM partner_exclusions WHERE id = ?`).bind(n).run();
  return { ok: true, deleted: existing };
}

/** Filter an array of partner objects by name field. */
export function filterExcludedPartners(list, exclusionSet, nameKey = 'name') {
  return (list || []).filter((p) => !isExcludedPartnerName(p && p[nameKey], exclusionSet));
}
