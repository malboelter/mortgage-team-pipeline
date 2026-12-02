-- 031: personal notes + AI personalize on Friday realtor drafts (NOT on loans)
ALTER TABLE realtor_update_drafts ADD COLUMN personal_note TEXT;
ALTER TABLE realtor_update_drafts ADD COLUMN personal_note_updated_at TEXT;
ALTER TABLE realtor_update_drafts ADD COLUMN personal_note_updated_by TEXT;
ALTER TABLE realtor_update_drafts ADD COLUMN personalized_body TEXT;
ALTER TABLE realtor_update_drafts ADD COLUMN personalized_at TEXT;
ALTER TABLE realtor_update_drafts ADD COLUMN use_personalized INTEGER NOT NULL DEFAULT 0;
ALTER TABLE realtor_update_drafts ADD COLUMN personalize_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE realtor_update_drafts ADD COLUMN personalize_count_on TEXT;
