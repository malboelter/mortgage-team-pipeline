-- Derived closing dates from the assistant's / loan officer's calendar events.
-- Not stored on loans (99-col limit). Recomputed after Outlook calendar ingest.
CREATE TABLE IF NOT EXISTS loan_calendar_closings (
  loan_id INTEGER PRIMARY KEY,
  closing_date TEXT NOT NULL,
  event_id INTEGER,
  outlook_id TEXT,
  mailbox TEXT,
  event_start_at TEXT,
  matched_via TEXT,
  derived_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_loan_calendar_closings_date ON loan_calendar_closings (closing_date);
