-- 020: servicer directory keyed to voucher lender names (additive) + per-loan servicer address
CREATE TABLE IF NOT EXISTS servicers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lender_key TEXT NOT NULL UNIQUE,      -- normalized lender name (lowercase alphanumerics)
  lender_name TEXT NOT NULL,            -- display lender name as on vouchers
  aliases TEXT,                         -- comma-separated other spellings
  servicer_name TEXT,
  website TEXT,
  phone TEXT,
  email TEXT,
  mailing_address TEXT,
  notes TEXT,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
ALTER TABLE loans ADD COLUMN servicer_address TEXT;
-- Fictional example servicers. Replace with the servicers you actually deal with (or edit them in the app).
INSERT OR IGNORE INTO servicers (lender_key, lender_name, aliases, servicer_name, website, phone, email, mailing_address, notes, updated_by) VALUES
 ('examplelender', 'Example Lender', 'Example Lender LLC', 'Example Servicing', 'https://servicer.example.com/', '(555) 010-0100', 'help@example.com', 'PO Box 100, Anytown, ST 00000', 'Fictional sample row.', 'seed'),
 ('samplebank', 'Sample Bank', 'Sample Bank NA', 'Sample Bank Mortgage Servicing', 'https://bank.example.com/mortgage', '(555) 010-0200', NULL, 'PO Box 200, Anytown, ST 00000', 'Fictional sample row.', 'seed');
