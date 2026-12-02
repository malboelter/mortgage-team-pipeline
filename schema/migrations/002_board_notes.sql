-- Meeting notes + indexes. (board_tab and deleted_at columns are already part of schema.sql.)

CREATE INDEX IF NOT EXISTS idx_loans_board_tab ON loans(team_match, board_tab);
CREATE INDEX IF NOT EXISTS idx_loans_deleted ON loans(deleted_at);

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
