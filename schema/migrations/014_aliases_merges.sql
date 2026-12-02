-- Partner aliases (company D1; vouchers DB is read-only) + loan merge tracking. Additive only.
CREATE TABLE IF NOT EXISTS partner_aliases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alias_name TEXT NOT NULL,
  alias_norm TEXT NOT NULL UNIQUE,
  canonical_name TEXT NOT NULL,
  reason TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Example alias rows (generic). Aliases make a duplicate spelling display as one canonical partner.
INSERT OR IGNORE INTO partner_aliases (alias_name, alias_norm, canonical_name, reason, created_by) VALUES
  ('Family / Friend', 'family friend', 'Friend / Family', 'Same lead source label', 'system');

ALTER TABLE loans ADD COLUMN merged_into_id INTEGER;
ALTER TABLE loans ADD COLUMN merged_at TEXT;

CREATE TABLE IF NOT EXISTS loan_merges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,              -- 'arive_voucher' (link Arive loan to its voucher row) | 'arive_arive' (duplicate Arive row hidden)
  keep_loan_id INTEGER,
  merged_loan_id INTEGER,
  voucher_id INTEGER,
  reason TEXT,
  details TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_loan_merges_voucher ON loan_merges(voucher_id) WHERE kind = 'arive_voucher';
CREATE UNIQUE INDEX IF NOT EXISTS idx_loan_merges_merged ON loan_merges(merged_loan_id) WHERE kind = 'arive_arive';
