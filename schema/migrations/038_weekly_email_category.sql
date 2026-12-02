-- Great Emails category reuses weekly_tracker_entries (category 'email', phone_type = Leads|Referral Partners|Past Clients|Current Clients).
-- Removed auto-added check-in entries are remembered here so they never come back on re-sync or re-toggle.
-- Nothing added to loans (99-col limit).
CREATE TABLE IF NOT EXISTS weekly_tracker_postclose_removed (
  todo_id INTEGER PRIMARY KEY,
  removed_at TEXT NOT NULL DEFAULT (datetime('now')),
  removed_by TEXT
);
