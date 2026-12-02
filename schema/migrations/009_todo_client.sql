-- Optional past-client tag on to-dos (pipeline loans still use loan_id)
ALTER TABLE todos ADD COLUMN client_name TEXT;
ALTER TABLE todos ADD COLUMN client_ref TEXT;
