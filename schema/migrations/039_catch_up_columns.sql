-- 039: catch-up for columns/tables that exist in the running app but were added out-of-band originally.
-- Safe on a fresh install (schema.sql + 002..038). Do NOT run twice (SQLite has no ADD COLUMN IF NOT EXISTS).

ALTER TABLE loans ADD COLUMN appraisal_delivery_date TEXT;
ALTER TABLE loans ADD COLUMN appraisal_ordered_date TEXT;
ALTER TABLE loans ADD COLUMN co_borrower_email TEXT;
ALTER TABLE loans ADD COLUMN co_borrower_first_name TEXT;
ALTER TABLE loans ADD COLUMN co_borrower_last_name TEXT;
ALTER TABLE loans ADD COLUMN co_borrower_phone TEXT;
ALTER TABLE loans ADD COLUMN co_borrower_source TEXT;
ALTER TABLE loans ADD COLUMN hoi_ordered_date TEXT;
ALTER TABLE loans ADD COLUMN hoi_received_date TEXT;
ALTER TABLE loans ADD COLUMN initial_cd_sent_date TEXT;
ALTER TABLE loans ADD COLUMN initial_cd_signed_date TEXT;
ALTER TABLE loans ADD COLUMN key_dates_at TEXT;
ALTER TABLE loans ADD COLUMN lock_date TEXT;
ALTER TABLE loans ADD COLUMN lock_expiration_date TEXT;
ALTER TABLE loans ADD COLUMN needs_list_sent_date TEXT;
ALTER TABLE loans ADD COLUMN occupancy_source TEXT;
ALTER TABLE loans ADD COLUMN occupancy_type TEXT;
ALTER TABLE loans ADD COLUMN recent_cd_sent_date TEXT;
ALTER TABLE loans ADD COLUMN recent_cd_signed_date TEXT;
ALTER TABLE loans ADD COLUMN title_ordered_date TEXT;
ALTER TABLE loans ADD COLUMN title_received_date TEXT;
ALTER TABLE loan_notes ADD COLUMN kind TEXT;
ALTER TABLE webhook_events ADD COLUMN payload_keys TEXT;
ALTER TABLE webhook_events ADD COLUMN tracker_raw TEXT;

CREATE TABLE IF NOT EXISTS loan_events (id INTEGER PRIMARY KEY AUTOINCREMENT, loan_id INTEGER NOT NULL, kind TEXT NOT NULL, old_value TEXT, new_value TEXT, source TEXT, actor TEXT, webhook_event_id INTEGER, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_loan_events_created ON loan_events(created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_loan_events_wh ON loan_events(webhook_event_id) WHERE webhook_event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_loan_events_loan ON loan_events(loan_id, created_at);
