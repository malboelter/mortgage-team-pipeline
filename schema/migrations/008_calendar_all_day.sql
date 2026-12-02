-- All-day calendar events are date-only (stored as YYYY-MM-DDT00:00:00Z, no TZ shift)
ALTER TABLE calendar_events ADD COLUMN is_all_day INTEGER NOT NULL DEFAULT 0;
UPDATE calendar_events SET is_all_day = 1
WHERE start_at LIKE '%T00:00:00%' AND end_at LIKE '%T00:00:00%'
  AND julianday(end_at) - julianday(start_at) >= 0.999;
