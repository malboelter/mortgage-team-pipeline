-- 022: expression index for Partner drawer → Loans (GET /api/partners/loans).
-- Query: WHERE lower(trim(referral_name)) IN (...) — the expression must match exactly to use this index.
CREATE INDEX IF NOT EXISTS idx_loans_referral_norm ON loans(lower(trim(referral_name)));
