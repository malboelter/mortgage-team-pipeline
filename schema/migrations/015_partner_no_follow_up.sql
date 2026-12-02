-- 015: per-partner "No Follow-Up" flag (additive). Partner stays on Partners list, referral picker,
-- and keeps referral/closed counts + volume, but never shows as Going Cold or in Today follow-ups.
ALTER TABLE partner_contacts ADD COLUMN no_follow_up INTEGER NOT NULL DEFAULT 0;
UPDATE partner_contacts SET no_follow_up = 1, updated_at = datetime('now')
 WHERE partner_name IN ('Friend / Family', 'Past Client');
