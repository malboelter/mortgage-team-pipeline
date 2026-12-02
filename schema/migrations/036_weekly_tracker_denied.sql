-- Denied Weekly Tracker suggestions (source event/todo id + category). Nothing added to loans.
CREATE TABLE IF NOT EXISTS weekly_tracker_denied (
  source_id TEXT NOT NULL,
  category TEXT NOT NULL,
  suggestion_key TEXT NOT NULL,
  source TEXT,
  denied_at TEXT NOT NULL DEFAULT (datetime('now')),
  denied_by TEXT,
  PRIMARY KEY (source_id, category)
);
CREATE INDEX IF NOT EXISTS idx_weekly_tracker_denied_key
  ON weekly_tracker_denied(suggestion_key);
