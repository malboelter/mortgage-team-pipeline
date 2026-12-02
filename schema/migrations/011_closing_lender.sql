-- Est. Closing Date + Lender (manual entry now; Zapier/Arive later). Additive only.
ALTER TABLE loans ADD COLUMN est_closing_date TEXT;      -- YYYY-MM-DD
ALTER TABLE loans ADD COLUMN est_closing_source TEXT;    -- 'manual' | 'arive'
ALTER TABLE loans ADD COLUMN lender TEXT;
ALTER TABLE loans ADD COLUMN lender_source TEXT;         -- 'manual' | 'arive'
