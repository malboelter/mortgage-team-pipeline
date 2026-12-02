-- Shared team Weekly Tracker. Nothing added to loans (99-col limit).
CREATE TABLE IF NOT EXISTS weekly_tracker_goals (
  metric TEXT PRIMARY KEY,
  goal_min INTEGER NOT NULL,
  goal_max INTEGER,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);
CREATE TABLE IF NOT EXISTS weekly_tracker_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  category TEXT NOT NULL,
  phone_type TEXT,
  asked INTEGER NOT NULL DEFAULT 0,
  theme_yes INTEGER,
  note TEXT,
  partner_name TEXT,
  partner_name_norm TEXT,
  partner_activity_id INTEGER,
  source TEXT NOT NULL DEFAULT 'manual',
  suggestion_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_weekly_tracker_suggestion
  ON weekly_tracker_entries(suggestion_key) WHERE suggestion_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_weekly_tracker_day
  ON weekly_tracker_entries(day, category);
CREATE INDEX IF NOT EXISTS idx_weekly_tracker_partner
  ON weekly_tracker_entries(partner_name_norm, day);
