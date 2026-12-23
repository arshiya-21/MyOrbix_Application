-- The Studio's process and autosaved draft on process_loop (customer-schema.sql has them for new databases).
-- Apply to every customer database: node tools/migrate-customer-dbs.js migrations/2026-12-23-process-loop-draft.sql process_loop.process_key
ALTER TABLE process_loop
  ADD COLUMN process_key    VARCHAR(40)  NOT NULL COMMENT 'which process of the line: sand, melting … (the Studio''s process)' AFTER name,
  ADD COLUMN draft_layout   LONGTEXT     NULL     COMMENT 'the Studio drawing as autosave left it (not yet published)' AFTER process_key,
  ADD COLUMN draft_saved_at DATETIME(3)  NULL AFTER draft_layout,
  ADD COLUMN draft_saved_by VARCHAR(160) NULL     COMMENT 'user name' AFTER draft_saved_at,
  ADD UNIQUE KEY uq_process_loop_line_process (line_id, process_key);
