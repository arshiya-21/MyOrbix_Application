-- MyOrbix 22 Dec 2026 · run in EACH customer database (<name>_orbix), not in orbix_dev.
-- Loops saved per customer and per foundry line: one loop per process (sand, melting, ...) per line.
-- Autosave keeps the draft on the design row; Publish writes a fixed design_version (as Digital Loop).
-- Apply to every customer database with: node tools/migrate-customer-dbs.js migrations/2026-12-22-design-per-line.sql design.process_key
ALTER TABLE design
  ADD COLUMN process_key    VARCHAR(40)  NOT NULL DEFAULT 'sand' AFTER foundry_line_pkey,
  ADD COLUMN draft_layout   LONGTEXT     NULL AFTER published_version_pkey,
  ADD COLUMN draft_saved_on DATETIME     NULL AFTER draft_layout,
  ADD COLUMN draft_saved_by VARCHAR(160) NULL AFTER draft_saved_on,
  ADD COLUMN live_process   VARCHAR(40)  AS (IF(deleted = 0, process_key, NULL)) STORED AFTER draft_saved_by,
  ADD UNIQUE KEY design_per_line_process (customer_pkey, foundry_line_pkey, live_process);
