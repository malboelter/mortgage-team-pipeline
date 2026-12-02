-- 019: Arive-supplied first payment date (from Zapier keyDates.firstPaymentDate). Additive.
-- Precedence: loans.first_payment_date (manual override) > loans.first_payment_arive > computed default.
ALTER TABLE loans ADD COLUMN first_payment_arive TEXT;
ALTER TABLE loans ADD COLUMN first_payment_arive_at TEXT;
