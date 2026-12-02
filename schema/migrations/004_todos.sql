-- Persistent team to-dos for Today view
CREATE TABLE IF NOT EXISTS todos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  owner TEXT NOT NULL CHECK (owner IN ('assistant','officer','processor','team')),
  due_date TEXT,
  loan_id INTEGER,
  done INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  done_at TEXT,
  FOREIGN KEY (loan_id) REFERENCES loans(id)
);
CREATE INDEX IF NOT EXISTS idx_todos_done_due ON todos(done, due_date);
CREATE INDEX IF NOT EXISTS idx_todos_owner ON todos(owner);
CREATE INDEX IF NOT EXISTS idx_todos_loan ON todos(loan_id);
