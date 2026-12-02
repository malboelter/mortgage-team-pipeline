-- 023: Loan terms for CRM filters (additive). Effective value precedence: manual > Funding Voucher > Arive.
-- Voucher values are read live from the vouchers DB (read-only) and never copied here.
ALTER TABLE loans ADD COLUMN interest_rate_manual REAL;     -- percent, e.g. 6.875
ALTER TABLE loans ADD COLUMN fico_manual INTEGER;
ALTER TABLE loans ADD COLUMN construction_manual INTEGER;   -- 1 yes / 0 no / NULL = not set
ALTER TABLE loans ADD COLUMN doctor_manual INTEGER;         -- 1 yes / 0 no / NULL = not set
ALTER TABLE loans ADD COLUMN interest_rate_arive REAL;      -- Zapier noteRate (percent)
ALTER TABLE loans ADD COLUMN fico_arive INTEGER;            -- Zapier estimatedFICO / creditScore
ALTER TABLE loans ADD COLUMN loan_terms_updated_at TEXT;
ALTER TABLE loans ADD COLUMN loan_terms_updated_by TEXT;
