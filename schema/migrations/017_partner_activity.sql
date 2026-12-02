-- 017: manually logged partner calls / texts (additive). Count as touches (Last Touch, Going Cold).
CREATE TABLE IF NOT EXISTS partner_activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partner_name TEXT NOT NULL,
  partner_name_norm TEXT NOT NULL,
  kind TEXT NOT NULL,
  occurred_on TEXT NOT NULL,
  note TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_partner_activity_norm ON partner_activity(partner_name_norm, occurred_on DESC);
