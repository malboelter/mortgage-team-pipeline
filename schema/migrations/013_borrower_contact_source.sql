-- Borrower contact provenance so drawer edits win over Zapier/Arive. Additive only.
ALTER TABLE loans ADD COLUMN borrower_name_source TEXT;   -- 'manual' | 'arive' | NULL
ALTER TABLE loans ADD COLUMN borrower_email_source TEXT;  -- 'manual' | 'arive' | NULL
ALTER TABLE loans ADD COLUMN borrower_phone_source TEXT;  -- 'manual' | 'arive' | NULL
-- Backfill: past drawer edits (audit notes) count as manual
UPDATE loans SET borrower_name_source = 'manual' WHERE id IN (SELECT loan_id FROM loan_notes WHERE body LIKE '%Borrower name updated%' OR body LIKE '%Borrower name set to%');
UPDATE loans SET borrower_email_source = 'manual' WHERE id IN (SELECT loan_id FROM loan_notes WHERE body LIKE '%Borrower email updated%');
UPDATE loans SET borrower_phone_source = 'manual' WHERE id IN (SELECT loan_id FROM loan_notes WHERE body LIKE '%Borrower phone updated%');
