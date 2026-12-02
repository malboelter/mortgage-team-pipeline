-- Editable exclusion list for non-partners (lead sources, friends, banks, etc.)
CREATE TABLE IF NOT EXISTS partner_exclusions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_norm TEXT NOT NULL UNIQUE,
  reason TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_partner_exclusions_norm ON partner_exclusions(name_norm);
