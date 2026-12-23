-- MyOrbix 23 Dec 2026 · run in EACH customer database (<name>_orbix), not in orbix_dev.
-- Holidays (Administration › Holidays) are whole-plant No Production Days: area_id NULL.
-- As SandMan's holidays: for every line (line_id NULL) or one line, all shifts ('All') or some, and "Holiday but worked".
-- Apply to every customer database with:
--   node tools/migrate-customer-dbs.js migrations/2026-12-23-no-production-day-holidays.sql no_production_day.line_id
ALTER TABLE no_production_day
  ADD COLUMN line_id   BIGINT UNSIGNED NULL     COMMENT 'production_line.id; NULL = every line' AFTER area_id,
  ADD COLUMN shifts    VARCHAR(500)    NOT NULL DEFAULT 'All' COMMENT '''All'' or shift names, comma separated' AFTER line_id,
  ADD COLUMN is_worked TINYINT(1)      NOT NULL DEFAULT 0     COMMENT 'holiday but worked' AFTER shifts,
  ADD KEY ix_no_production_day_day (day),
  ADD CONSTRAINT fk_no_production_day_line FOREIGN KEY (line_id) REFERENCES production_line (id);
