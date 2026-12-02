-- Outlook sync tables (email metadata + optional calendar for future)
CREATE TABLE IF NOT EXISTS calendar_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  outlook_id TEXT NOT NULL,
  mailbox TEXT NOT NULL, -- assistant | officer
  subject TEXT,
  start_at TEXT,
  end_at TEXT,
  location TEXT,
  attendees_preview TEXT,
  match_type TEXT, -- loan | client | partner | null
  match_id TEXT,
  match_name TEXT,
  synced_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (mailbox, outlook_id)
);

CREATE TABLE IF NOT EXISTS contact_touches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  outlook_id TEXT NOT NULL,
  mailbox TEXT NOT NULL, -- assistant | officer
  folder TEXT, -- inbox | sentitems
  direction TEXT, -- in | out
  occurred_at TEXT NOT NULL,
  subject TEXT,
  preview TEXT,
  from_email TEXT,
  from_name TEXT,
  counterparty_emails TEXT, -- JSON array
  counterparty_names TEXT, -- JSON array
  match_type TEXT, -- loan | client | partner | null
  match_id TEXT,
  match_name TEXT,
  synced_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (mailbox, outlook_id)
);

CREATE INDEX IF NOT EXISTS idx_touches_occurred ON contact_touches(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_touches_match ON contact_touches(match_type, match_name);
CREATE INDEX IF NOT EXISTS idx_touches_mailbox ON contact_touches(mailbox, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_cal_start ON calendar_events(start_at);
ALTER TABLE calendar_events ADD COLUMN is_online_meeting INTEGER NOT NULL DEFAULT 0;
