CREATE TABLE IF NOT EXISTS partner_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partner_name TEXT NOT NULL,
  partner_name_norm TEXT NOT NULL,
  body TEXT NOT NULL,
  author_email TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_partner_notes_norm ON partner_notes(partner_name_norm, created_at DESC);
