-- Manual Pipeline flow placement (null = auto from board_tab / Arive stage)
ALTER TABLE loans ADD COLUMN pipeline_stage TEXT;
CREATE INDEX IF NOT EXISTS idx_loans_pipeline_stage ON loans(pipeline_stage);
