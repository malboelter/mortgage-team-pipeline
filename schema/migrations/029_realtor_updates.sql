-- 029: Friday realtor update drafts (additive; NOTHING added to loans, which is at 99 columns)
CREATE TABLE IF NOT EXISTS realtor_update_drafts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  week_of TEXT NOT NULL,                 -- Friday date YYYY-MM-DD (America/Chicago)
  realtor_email TEXT NOT NULL,
  realtor_name TEXT,
  realtor_company TEXT,
  source TEXT NOT NULL,                  -- buyer_agent | referral_partner
  needs_confirm INTEGER NOT NULL DEFAULT 0,
  subject TEXT,
  body TEXT,
  loan_ids TEXT,                         -- JSON array of loan ids
  loan_count INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT,
  dismissed_at TEXT,
  UNIQUE (week_of, realtor_email)
);
CREATE INDEX IF NOT EXISTS idx_realtor_update_week ON realtor_update_drafts (week_of, dismissed_at);
