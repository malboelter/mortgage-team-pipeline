-- 10-26-2026: Buyer's Agent per loan (manual edit wins > Arive > referral partner suggestion)
ALTER TABLE loans ADD COLUMN buyer_agent_name TEXT;
ALTER TABLE loans ADD COLUMN buyer_agent_email TEXT;
ALTER TABLE loans ADD COLUMN buyer_agent_phone TEXT;
ALTER TABLE loans ADD COLUMN buyer_agent_company TEXT;
ALTER TABLE loans ADD COLUMN buyer_agent_source TEXT;
ALTER TABLE loans ADD COLUMN buyer_agent_updated_by TEXT;
ALTER TABLE loans ADD COLUMN buyer_agent_updated_at TEXT;
