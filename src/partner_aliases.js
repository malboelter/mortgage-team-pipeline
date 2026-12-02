/**
 * Partner aliases: map a referral name (as typed in vouchers / Arive) to one canonical partner.
 * Company D1 only — the Funding Vouchers DB stays read-only; aliases are applied when reading.
 */
import { partnerNorm } from './partner_contacts.js';

// [alias spelling, canonical partner name]. Add your own from the app; this seed is intentionally minimal.
export const DEFAULT_PARTNER_ALIASES = [
  ['Family / Friend', 'Friend / Family'],
];

export async function ensurePartnerAliasesTable(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS partner_aliases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      alias_name TEXT NOT NULL,
      alias_norm TEXT NOT NULL UNIQUE,
      canonical_name TEXT NOT NULL,
      reason TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`
  ).run();
}

/** { map: aliasNorm -> canonical name, byCanon: canonicalNorm -> [alias names] } */
export async function loadPartnerAliases(db) {
  const map = Object.create(null);
  const byCanon = Object.create(null);
  const add = (alias, canon) => {
    const k = partnerNorm(alias);
    if (!k || !canon) return;
    map[k] = canon;
    const ck = partnerNorm(canon);
    (byCanon[ck] = byCanon[ck] || []);
    if (!byCanon[ck].includes(alias) && k !== ck) byCanon[ck].push(alias);
  };
  for (const [a, c] of DEFAULT_PARTNER_ALIASES) add(a, c);
  if (db) {
    try {
      const rows = (await db.prepare('SELECT alias_name, canonical_name FROM partner_aliases').all()).results || [];
      for (const r of rows) add(r.alias_name, r.canonical_name);
    } catch (_) { /* table missing before migration 014 */ }
  }
  return { map, byCanon };
}

/** Canonical partner display name for a raw referral name (unchanged when no alias). */
export function canonPartner(name, aliases) {
  const raw = String(name == null ? '' : name).trim();
  if (!raw) return name;
  const hit = aliases && aliases.map ? aliases.map[partnerNorm(raw)] : null;
  return hit || raw;
}

/** Alias names usable for email/name matching (multi-word only — a single first name is too loose). */
export function matchAliasNames(canonName, aliases) {
  const list = (aliases && aliases.byCanon && aliases.byCanon[partnerNorm(canonName)]) || [];
  return list.filter((n) => String(n).trim().split(/\s+/).length >= 2);
}

export async function listPartnerAliases(db) {
  const a = await loadPartnerAliases(db);
  return Object.keys(a.map).map((k) => ({ alias_norm: k, canonical_name: a.map[k] }));
}
