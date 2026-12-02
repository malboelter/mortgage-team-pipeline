-- Arive Loan Trackers (manual now; Zapier loanTrackers later). Additive only.
CREATE TABLE IF NOT EXISTS loan_trackers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id INTEGER NOT NULL,
  tracker_name TEXT NOT NULL,      -- APPRAISAL | HOI | TITLE | CD | FUNDING_WIRE | SIGNED_DOCS_WITH_LENDER | PAYROLL | CLIENT_REVIEW
  status TEXT,
  tracker_date TEXT,               -- YYYY-MM-DD
  notes TEXT,
  source TEXT,                     -- 'manual' | 'arive'
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT,
  UNIQUE (loan_id, tracker_name)
);
