-- 018: post-close servicing + first payment (additive)
ALTER TABLE loans ADD COLUMN first_payment_date TEXT;      -- YYYY-MM-DD manual override (NULL = auto from close date)
ALTER TABLE loans ADD COLUMN servicer_name TEXT;
ALTER TABLE loans ADD COLUMN servicer_website TEXT;
ALTER TABLE loans ADD COLUMN servicer_phone TEXT;
ALTER TABLE loans ADD COLUMN servicer_email TEXT;
ALTER TABLE loans ADD COLUMN servicing_updated_by TEXT;
ALTER TABLE loans ADD COLUMN servicing_updated_at TEXT;
ALTER TABLE todos ADD COLUMN auto_key TEXT;                -- e.g. first_payment:<loan id> (idempotent auto to-dos)
ALTER TABLE todos ADD COLUMN kind TEXT;                    -- e.g. first_payment
CREATE UNIQUE INDEX IF NOT EXISTS idx_todos_auto_key ON todos(auto_key) WHERE auto_key IS NOT NULL;
