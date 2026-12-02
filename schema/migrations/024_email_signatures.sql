-- 024: per-sender email signatures (Send As). Code defaults are used when no row exists.
CREATE TABLE IF NOT EXISTS email_signatures (
  sender_email TEXT PRIMARY KEY,
  html TEXT,
  text TEXT,
  updated_at TEXT,
  updated_by TEXT
);
