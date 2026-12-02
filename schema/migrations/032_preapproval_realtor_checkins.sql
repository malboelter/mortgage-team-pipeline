-- Monthly pre-approval realtor check-ins. Not stored on loans (99-col limit).
CREATE TABLE IF NOT EXISTS preapproval_realtor_checkins (
  loan_id INTEGER PRIMARY KEY,
  last_checkin_month TEXT NOT NULL,
  last_checkin_week_of TEXT,
  added_on TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_preapproval_checkins_month ON preapproval_realtor_checkins(last_checkin_month);
