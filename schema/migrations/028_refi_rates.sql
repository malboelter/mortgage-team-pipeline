-- 028: smart refi alerts (additive; NOTHING added to loans, which is at 99 columns)
CREATE TABLE IF NOT EXISTS rate_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sheet_date TEXT NOT NULL,            -- YYYY-MM-DD the sheet is for (email received date, CT)
  lender TEXT NOT NULL,                -- lender_a | lender_b (your two rate-sheet sources)
  received_at TEXT,                    -- email receivedDateTime (UTC ISO)
  effective_label TEXT,                -- e.g. "Pricing Effective 10:19 AM EST" when the sheet has one
  par_json TEXT NOT NULL,              -- {"30yr":{"p100":6.625,"pmin":6.875,"p102":7.125}, ...}
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (sheet_date, lender)
);
CREATE INDEX IF NOT EXISTS idx_rate_snapshots_date ON rate_snapshots (sheet_date DESC);
CREATE TABLE IF NOT EXISTS refi_watch (
  voucher_id INTEGER PRIMARY KEY,      -- vouchers DB loans.id
  loan_id INTEGER,                     -- pipeline loans.id (voucher stub or merged Arive loan)
  last_alert_at TEXT,                  -- datetime of last rate_refi alert
  last_new_rate REAL,                  -- new rate offered on that alert (percent)
  last_sheet_date TEXT,
  last_todo_id INTEGER,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO sync_meta (key, value) VALUES
  ('refi_closing_cost', '4000'), ('refi_default_ltv', '75'), ('refi_default_fico', '740'),
  ('refi_min_price', '100'), ('refi_min_savings', '150'), ('refi_min_seasoning_days', '210'),
  ('refi_max_breakeven_months', '24'), ('refi_daily_cap', '5'), ('refi_realert_drop', '0.25'), ('refi_realert_days', '30');
