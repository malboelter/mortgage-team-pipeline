-- 021: Personal Client Notes (manual-only; the Zapier webhook never writes these columns)
ALTER TABLE loans ADD COLUMN personal_notes TEXT;
ALTER TABLE loans ADD COLUMN personal_notes_updated_at TEXT;
ALTER TABLE loans ADD COLUMN personal_notes_updated_by TEXT;
