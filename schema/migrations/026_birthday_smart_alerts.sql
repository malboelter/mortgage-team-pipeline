-- 026: birthday columns + smart alert fields on todos (additive)
ALTER TABLE loans ADD COLUMN borrower_birthday TEXT;           -- YYYY-MM-DD
ALTER TABLE loans ADD COLUMN borrower_birthday_source TEXT;    -- manual | arive | outlook
ALTER TABLE loans ADD COLUMN co_borrower_birthday TEXT;
ALTER TABLE loans ADD COLUMN co_borrower_birthday_source TEXT;
ALTER TABLE todos ADD COLUMN alert_category TEXT;              -- referral_momentum | going_cold | refi_checkin | deferred_ask | praise | life_event | unanswered
ALTER TABLE todos ADD COLUMN alert_draft_notes TEXT;           -- rough notes for Write Email prefill
ALTER TABLE todos ADD COLUMN alert_weblink TEXT;               -- Outlook webLink when available
ALTER TABLE todos ADD COLUMN alert_meta TEXT;                  -- JSON extras (partner name, year, etc.)
ALTER TABLE todos ADD COLUMN dismissed_at TEXT;                -- set on dismiss; blocks recreate by auto_key
