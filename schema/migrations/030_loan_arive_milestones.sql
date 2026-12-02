-- 030: Arive stage/checklist dates for Friday realtor updates (nothing added to loans)
CREATE TABLE IF NOT EXISTS loan_arive_milestones (
  loan_id INTEGER PRIMARY KEY,
  stages_json TEXT,          -- {"UNDERWRITING_SUBMITTED":"2026-11-10",...}
  checklist_json TEXT,       -- {"appraisal":{"status":"INSPECTED","date":"2026-11-11"},...}
  current_status TEXT,
  current_status_date TEXT,
  source TEXT,               -- arive | webhook
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
