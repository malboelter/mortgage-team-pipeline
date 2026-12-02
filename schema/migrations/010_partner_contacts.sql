-- Partner contact info + manual partners (company D1 only; vouchers DB stays read-only)
CREATE TABLE IF NOT EXISTS partner_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partner_name TEXT NOT NULL,
  partner_name_norm TEXT NOT NULL UNIQUE,
  company TEXT,
  email TEXT,
  extra_emails TEXT NOT NULL DEFAULT '[]',
  phone TEXT,
  is_manual INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Calendar attendee emails (for partner email matching going forward)
ALTER TABLE calendar_events ADD COLUMN attendee_emails TEXT;
