-- Weekly Scorecard cache. Separate table; nothing added to loans (99-col limit).
-- Holds the pipeline/voucher outcome aggregates (JSON) so the Weekly Tracker
-- Scorecard view does not recompute them on every open. Tracker activity is
-- always read live. Safe to delete rows at any time; they rebuild on demand.
CREATE TABLE IF NOT EXISTS weekly_scorecard_cache (
  cache_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  computed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
