-- 016: employee / ignore list (additive). Never match these as loan/client/partner contacts.
CREATE TABLE IF NOT EXISTS contact_ignore (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,            -- name | email | domain
  value TEXT NOT NULL,
  value_norm TEXT NOT NULL,
  reason TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (kind, value_norm)
);
-- Seed nothing company-specific here: add your own staff (kind = name | email | domain) from the app,
-- or set INTERNAL_EMAIL_DOMAIN so your own domain is never matched as a client.
