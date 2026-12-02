-- Mortgage team pipeline (Cloudflare D1)

CREATE TABLE IF NOT EXISTS loans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  arive_loan_id TEXT NOT NULL UNIQUE,
  sys_guid TEXT,
  borrower_name TEXT,
  borrower_email TEXT,
  borrower_phone TEXT,
  stage TEXT,
  stage_date TEXT,
  loan_purpose TEXT,
  mortgage_type TEXT,
  base_loan_amount REAL,
  purchase_price REAL,
  property_address TEXT,
  property_city TEXT,
  property_state TEXT,
  property_postal TEXT,
  lo_email TEXT,
  loa_email TEXT,
  processor_email TEXT,
  lo_name TEXT,
  loa_name TEXT,
  processor_name TEXT,
  referral_name TEXT,
  referral_email TEXT,
  referral_phone TEXT,
  referral_company TEXT,
  deep_link_url TEXT,
  preapproval_expiry TEXT,
  estimated_funding_date TEXT,
  team_match INTEGER NOT NULL DEFAULT 0,
  event_type TEXT,
  created_at TEXT,
  updated_at TEXT,
  ingested_at TEXT NOT NULL DEFAULT (datetime('now')),
  -- Manual board placement overrides Arive stage → tab mapping when set.
  -- Values: applications | hold | refi | preapprovals | loan_setup | in_process | closed
  board_tab TEXT,
  -- Soft-delete: excluded from lists; Zap upsert clears deleted_at to recreate.
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_loans_team_stage ON loans(team_match, stage);
CREATE INDEX IF NOT EXISTS idx_loans_updated ON loans(updated_at);
CREATE INDEX IF NOT EXISTS idx_loans_borrower ON loans(borrower_name);
CREATE INDEX IF NOT EXISTS idx_loans_sys_guid ON loans(sys_guid);
CREATE INDEX IF NOT EXISTS idx_loans_board_tab ON loans(team_match, board_tab);
CREATE INDEX IF NOT EXISTS idx_loans_deleted ON loans(deleted_at);

CREATE TABLE IF NOT EXISTS webhook_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  event_type TEXT,
  arive_loan_id TEXT,
  team_match INTEGER DEFAULT 0,
  action TEXT,
  raw_hash TEXT,
  payload_preview TEXT
);

CREATE INDEX IF NOT EXISTS idx_webhook_received ON webhook_events(received_at);
CREATE INDEX IF NOT EXISTS idx_webhook_loan ON webhook_events(arive_loan_id);

CREATE TABLE IF NOT EXISTS sync_meta (
  key TEXT PRIMARY KEY,
  value TEXT
);

-- Weekly pipeline meeting notes
CREATE TABLE IF NOT EXISTS loan_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id INTEGER NOT NULL,
  arive_loan_id TEXT,
  body TEXT NOT NULL,
  author_email TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (loan_id) REFERENCES loans(id)
);

CREATE INDEX IF NOT EXISTS idx_loan_notes_loan ON loan_notes(loan_id, created_at);

-- 2026-10-12 Occupancy Type (manual > voucher > arive)
-- ALTER TABLE loans ADD COLUMN occupancy_type TEXT;
-- ALTER TABLE loans ADD COLUMN occupancy_source TEXT;
