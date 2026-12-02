-- 027 CRM clients (10-31-2026). Side tables only; loans stays at 99 columns (D1 caps a result at 100).
CREATE TABLE IF NOT EXISTS clients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  first_name TEXT, last_name TEXT, full_name TEXT, name_norm TEXT,
  email TEXT, phone TEXT, address TEXT, city TEXT, state TEXT, postal TEXT,
  birthday TEXT,                -- YYYY-MM-DD
  tags TEXT,                    -- comma separated, manual
  manual_fields TEXT,           -- JSON array of fields edited by hand (manual wins on merge)
  source TEXT,                  -- backfill | import | sync | manual
  merged_into_id INTEGER, merged_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_clients_name ON clients(name_norm);
CREATE INDEX IF NOT EXISTS idx_clients_merged ON clients(merged_into_id);
CREATE TABLE IF NOT EXISTS client_keys (
  client_id INTEGER NOT NULL, kind TEXT NOT NULL, value TEXT NOT NULL,
  PRIMARY KEY (kind, value, client_id)
);
CREATE INDEX IF NOT EXISTS idx_client_keys_client ON client_keys(client_id);
CREATE TABLE IF NOT EXISTS client_loans (
  client_id INTEGER NOT NULL, loan_id INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'borrower',   -- borrower | co_borrower
  link_source TEXT,                         -- backfill | sync | import | merge | manual
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (client_id, loan_id)
);
CREATE INDEX IF NOT EXISTS idx_client_loans_loan ON client_loans(loan_id);
CREATE TABLE IF NOT EXISTS client_dupes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  a_id INTEGER NOT NULL, b_id INTEGER NOT NULL,   -- a_id < b_id
  score INTEGER NOT NULL, reasons TEXT,
  status TEXT NOT NULL DEFAULT 'open',             -- open | later | not_dupe | merged
  computed_at TEXT NOT NULL DEFAULT (datetime('now')),
  decided_by TEXT, decided_at TEXT,
  UNIQUE (a_id, b_id)
);
CREATE INDEX IF NOT EXISTS idx_client_dupes_status ON client_dupes(status, score);
CREATE TABLE IF NOT EXISTS client_merges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  survivor_id INTEGER NOT NULL, merged_id INTEGER NOT NULL,
  choices TEXT, snapshot TEXT, moved TEXT, actor TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS client_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'note',  -- note | import | edit | merge
  body TEXT NOT NULL, author_email TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_client_notes_client ON client_notes(client_id, created_at);
CREATE TABLE IF NOT EXISTS client_imports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT, row_count INTEGER, client_count INTEGER DEFAULT 0, loan_count INTEGER DEFAULT 0,
  created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
