-- Per-loan "No Realtor (N/A)" flag. Not stored on loans (99-col limit).
-- Presence of a row means the loan is marked N/A. Arive/Zap syncs must not delete this row.
CREATE TABLE IF NOT EXISTS loan_no_realtor (
  loan_id INTEGER PRIMARY KEY,
  set_by TEXT,
  set_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
