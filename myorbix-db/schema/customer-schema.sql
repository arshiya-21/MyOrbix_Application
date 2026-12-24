-- =============================================================================
-- STANDARD CUSTOMER DATABASE (<customer code>_orbix): the same tables for every customer
-- 60 tables. This file is the only place the customer tables are defined:
--   - a new customer's database is built from it when the super admin creates the database;
--   - at every server start, each customer database is first backed up, then made the same as this
--     file (missing tables, columns, indexes and keys added; changed columns altered; columns and
--     tables no longer here dropped).
-- So: change a table here, restart the server, and every customer has it. A RENAME also needs a
-- named update in myorbix-db/lib/schema-updates.js, so the data moves with it. Default rows: INSERT runs only when
-- its table is first created; INSERT IGNORE runs at every start.
--
--    1. plant
--    2. production_line
--    3. process_loop
--    4. process_loop_version
--    5. process_loop_tag
--    6. process_loop_monitor_tag
--    7. sop
--    8. sop_step
--    9. sop_reaction
--   10. sop_document
--   11. data_source
--   12. data_source_table
--   13. tag_last_value
--   14. equipment_qr
--   15. category_qr
--   16. category_qr_tag
--   17. alarm
--   18. alert_ticket
--   19. alert_event
--   20. alert_state
--   21. alert_active_day
--   22. alert_email
--   23. kpi_document
--   24. trace_setting
--   25. trace_booking_cache
--   26. maintenance_master
--   27. maintenance_team
--   28. maintenance_team_member
--   29. work_order_type
--   30. file_upload
--   31. equipment
--   32. equipment_spec
--   33. equipment_meter_reading
--   34. condition_rule
--   35. material
--   36. purchase_request
--   37. pm_plan
--   38. pm_plan_checklist_item
--   39. pm_plan_part
--   40. work_order
--   41. work_order_crew
--   42. work_order_checklist_item
--   43. work_order_part
--   44. work_order_history
--   45. stock_transaction
--   46. notification_rule
--   47. notification_recipient
--   48. notification_log
--   49. no_production_day
--   50. app_setting
--   51. process_check_record
--   52. sop_run
--   53. studio_library_item
--   54. data_gateway
--   55. plant_data_file
--   56. dashboard
--   57. loop_alert
--   58. app_store
--   59. app_file
--   60. schema_update
-- =============================================================================

-- Normally created by the super admin console (customer > Create database).
-- To run this file by hand, create the database first and select it, for example:
--   CREATE DATABASE acme_orbix CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
--   USE acme_orbix;

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- ---- customer/migrations/001_plants_lines.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · 001 · Plants and lines
-- =============================================================================
-- Every customer has its own database, <customer code>_orbix, with the same
-- tables. It holds the customer's plant data only. Users, roles, subscription
-- and module access are in the Orbix database; created_by / updated_by here
-- hold the Orbix customer_user.id (no foreign key across databases).
--
-- Same rules as the Orbix database: BIGINT UNSIGNED AUTO_INCREMENT ids,
-- fk_ / uq_ / idx_ names, DATETIME(3) in UTC, created_* / updated_* columns.
--
-- Names used in every industry:
--   plant            a site (a foundry, a cement plant, a pharma unit)
--   production_line  a line inside a plant (moulding line, kiln line, packing line)
--   process_loop     the drawing of a line's process in the Studio (Digital Twin)
-- =============================================================================

CREATE TABLE IF NOT EXISTS plant (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code         VARCHAR(30)     NOT NULL,
  name         VARCHAR(160)    NOT NULL,
  plant_type   VARCHAR(80)     NULL      COMMENT 'foundry, cement, steel, pharma, food, power …',
  address      VARCHAR(500)    NULL,
  city         VARCHAR(120)    NULL,
  state        VARCHAR(120)    NULL,
  country      VARCHAR(80)     NULL,
  timezone     VARCHAR(64)     NULL      COMMENT 'NULL = the customer''s timezone',
  is_active    TINYINT(1)      NOT NULL DEFAULT 1,
  created_by   BIGINT UNSIGNED NULL,
  created_at   DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by   BIGINT UNSIGNED NULL,
  updated_at   DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_plant_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='A site of the customer';

CREATE TABLE IF NOT EXISTS production_line (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  plant_id          BIGINT UNSIGNED NOT NULL,
  code              VARCHAR(30)     NOT NULL,
  name              VARCHAR(160)    NOT NULL,
  line_type         VARCHAR(80)     NULL      COMMENT 'moulding, melting, sand plant, kiln, packing …',
  capacity          DECIMAL(12,2)   NULL,
  capacity_unit     VARCHAR(30)     NULL      COMMENT 'moulds/hour, t/day …',
  shifts_per_day    TINYINT UNSIGNED NULL,
  sort_order        INT             NOT NULL DEFAULT 0,
  is_active         TINYINT(1)      NOT NULL DEFAULT 1,
  created_by        BIGINT UNSIGNED NULL,
  created_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by        BIGINT UNSIGNED NULL,
  updated_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_production_line_plant_code (plant_id, code),
  CONSTRAINT fk_production_line_plant FOREIGN KEY (plant_id) REFERENCES plant (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='A line inside a plant';

-- ---- customer/migrations/002_process_loops.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · 002 · Process loops (Digital Twin Studio drawings)
-- Tables: process_loop, process_loop_version, process_loop_tag, process_loop_monitor_tag
-- =============================================================================

CREATE TABLE IF NOT EXISTS process_loop (
  id                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  line_id               BIGINT UNSIGNED NOT NULL,
  name                  VARCHAR(200)    NOT NULL,
  process_key           VARCHAR(40)     NOT NULL  COMMENT 'which process of the line: sand, melting … (the Studio''s process)',
  draft_layout          LONGTEXT        NULL      COMMENT 'the Studio drawing as autosave left it (not yet published)',
  draft_saved_at        DATETIME(3)     NULL,
  draft_saved_by        BIGINT UNSIGNED NULL      COMMENT 'users.pkey (orbix) of who saved the draft',
  draft_saved_by_name   VARCHAR(160)    NULL      COMMENT 'name of who saved the draft, as shown',
  draft_sha256          CHAR(64)        NULL      COMMENT 'SHA-256 of draft_layout',
  status                VARCHAR(20)     NOT NULL DEFAULT 'draft',
  published_version_id  BIGINT UNSIGNED NULL      COMMENT 'process_loop_version.id that is live',
  ticket_sequence       INT UNSIGNED    NOT NULL DEFAULT 0  COMMENT 'last alert ticket number given out (TK-0007)',
  created_by            BIGINT UNSIGNED NULL,
  created_at            DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by            BIGINT UNSIGNED NULL,
  updated_at            DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_process_loop_line_process (line_id, process_key),
  KEY idx_process_loop_line_status (line_id, status),
  CONSTRAINT chk_process_loop_status CHECK (status IN ('draft', 'published', 'archived')),
  CONSTRAINT fk_process_loop_line FOREIGN KEY (line_id) REFERENCES production_line (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='A drawn process of a line. A line may have several; one is published at a time';

CREATE TABLE IF NOT EXISTS process_loop_version (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id      BIGINT UNSIGNED NOT NULL,
  version_no   INT UNSIGNED    NOT NULL,
  loop_name    VARCHAR(200)    NULL      COMMENT 'the loop''s name in this version',
  layout       LONGTEXT        NOT NULL  COMMENT 'the whole Studio drawing as JSON',
  equipment_count INT UNSIGNED NOT NULL DEFAULT 0,
  stream_count INT UNSIGNED    NOT NULL DEFAULT 0,
  tag_count    INT UNSIGNED    NOT NULL DEFAULT 0  COMMENT 'data tags defined in the loop',
  layout_bytes INT UNSIGNED    NOT NULL DEFAULT 0,
  layout_sha256 CHAR(64)       NULL      COMMENT 'SHA-256 of layout',
  note         VARCHAR(500)    NULL,
  created_by   BIGINT UNSIGNED NULL,
  created_by_name VARCHAR(160) NULL      COMMENT 'name of who published it, as shown',
  created_at   DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_process_loop_version (loop_id, version_no),
  CONSTRAINT fk_process_loop_version_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Every saved version of a loop. Never changed once written';

ALTER TABLE process_loop
  ADD CONSTRAINT fk_process_loop_published_version FOREIGN KEY (published_version_id)
    REFERENCES process_loop_version (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS process_loop_tag (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  version_id   BIGINT UNSIGNED NOT NULL,
  node_key     VARCHAR(120)    NOT NULL  COMMENT 'the Studio''s id of the block',
  tag_name     VARCHAR(200)    NOT NULL  COMMENT 'the data tag the block reads',
  PRIMARY KEY (id),
  UNIQUE KEY uq_process_loop_tag (version_id, node_key, tag_name),
  KEY idx_process_loop_tag_name (tag_name),
  CONSTRAINT fk_process_loop_tag_version FOREIGN KEY (version_id) REFERENCES process_loop_version (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Data tags used by each block of a version (one row per tag)';

CREATE TABLE IF NOT EXISTS process_loop_monitor_tag (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id     BIGINT UNSIGNED NOT NULL,
  tag_key     VARCHAR(160)    NOT NULL,
  sort_order  INT             NOT NULL DEFAULT 0,
  updated_by  BIGINT UNSIGNED NULL,
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_process_loop_monitor_tag (loop_id, tag_key),
  CONSTRAINT fk_process_loop_monitor_tag_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Readings chosen for the loop''s live monitor';

-- ---- customer/migrations/003_sop.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · 003 · Standard operating procedures
-- Tables: sop, sop_step, sop_reaction, sop_document
-- =============================================================================

CREATE TABLE IF NOT EXISTS sop (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id           BIGINT UNSIGNED NOT NULL,
  process_key       VARCHAR(80)     NOT NULL  COMMENT 'the Studio''s id of the process, e.g. cp_sp',
  process_name      VARCHAR(255)    NOT NULL DEFAULT '',
  sop_no            VARCHAR(80)     NOT NULL DEFAULT '',
  title             VARCHAR(255)    NOT NULL DEFAULT '',
  revision          VARCHAR(20)     NOT NULL DEFAULT '1.0',
  status            VARCHAR(40)     NOT NULL DEFAULT 'Draft',
  owner_name        VARCHAR(160)    NOT NULL DEFAULT '',
  approver_name     VARCHAR(160)    NOT NULL DEFAULT '',
  effective_date    DATE            NULL,
  review_months     INT UNSIGNED    NULL,
  purpose           TEXT            NULL,
  scope             TEXT            NULL,
  responsibilities  JSON            NULL      COMMENT 'who does what',
  ppe               JSON            NULL      COMMENT 'protective equipment',
  prestart_checks   JSON            NULL,
  references_list   JSON            NULL,
  revision_history  JSON            NULL,
  created_by        BIGINT UNSIGNED NULL,
  created_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by        BIGINT UNSIGNED NULL,
  updated_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sop_loop_process (loop_id, process_key),
  CONSTRAINT fk_sop_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='The written procedure for one process of a loop';

CREATE TABLE IF NOT EXISTS sop_step (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sop_id       BIGINT UNSIGNED NOT NULL,
  step_no      INT UNSIGNED    NOT NULL,
  instruction  TEXT            NOT NULL,
  key_point    VARCHAR(255)    NOT NULL DEFAULT '',
  is_critical  TINYINT(1)      NOT NULL DEFAULT 0,
  linked_tag   VARCHAR(160)    NULL      COMMENT 'a reading shown beside the step, e.g. tag:MX-1.MOIST',
  PRIMARY KEY (id),
  UNIQUE KEY uq_sop_step (sop_id, step_no),
  CONSTRAINT fk_sop_step_sop FOREIGN KEY (sop_id) REFERENCES sop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Numbered steps of a procedure';

CREATE TABLE IF NOT EXISTS sop_reaction (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sop_id          BIGINT UNSIGNED NOT NULL,
  reaction_no     INT UNSIGNED    NOT NULL,
  condition_text  TEXT            NOT NULL  COMMENT 'what went wrong',
  action_text     TEXT            NOT NULL  COMMENT 'what to do',
  escalate_to     VARCHAR(255)    NOT NULL DEFAULT '',
  PRIMARY KEY (id),
  UNIQUE KEY uq_sop_reaction (sop_id, reaction_no),
  CONSTRAINT fk_sop_reaction_sop FOREIGN KEY (sop_id) REFERENCES sop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Reaction plan: what to do when a check fails, and who to tell';

CREATE TABLE IF NOT EXISTS sop_document (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id      BIGINT UNSIGNED NOT NULL,
  sop_id       BIGINT UNSIGNED NULL,
  file_name    VARCHAR(255)    NOT NULL,
  mime_type    VARCHAR(160)    NOT NULL,
  size_bytes   INT UNSIGNED    NOT NULL,
  file_path    VARCHAR(255)    NOT NULL  COMMENT 'under uploads/<customer code>/sop',
  uploaded_by  BIGINT UNSIGNED NULL,
  uploaded_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_sop_document_loop (loop_id),
  CONSTRAINT fk_sop_document_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE,
  CONSTRAINT fk_sop_document_sop FOREIGN KEY (sop_id) REFERENCES sop (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Uploaded SOP files (PDF, Word, Excel). The file is on disk, not in the database';

-- ---- customer/migrations/004_data_sources.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · 004 · Data sources and readings
-- Tables: data_source, data_source_table, tag_last_value
-- =============================================================================

CREATE TABLE IF NOT EXISTS data_source (
  id                         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  plant_id                   BIGINT UNSIGNED NULL      COMMENT 'NULL = every plant of the customer may use it',
  name                       VARCHAR(160)    NOT NULL,
  is_plant_database          TINYINT(1)      NOT NULL DEFAULT 0  COMMENT '1 = the plant''s own historian / SCADA database',
  engine                     VARCHAR(20)     NOT NULL  COMMENT 'mysql, mariadb, mssql, postgres, oracle …',
  host                       VARCHAR(255)    NOT NULL,
  port                       INT UNSIGNED    NOT NULL,
  database_name              VARCHAR(160)    NOT NULL,
  user_name                  VARCHAR(160)    NOT NULL,
  password_encrypted         TEXT            NULL      COMMENT 'AES-256-GCM',
  use_tls                    TINYINT(1)      NOT NULL DEFAULT 0,
  ssh_host                   VARCHAR(255)    NULL      COMMENT 'jump box, when the database is not reachable directly',
  ssh_port                   INT UNSIGNED    NULL,
  ssh_user                   VARCHAR(160)    NULL,
  ssh_private_key_encrypted  TEXT            NULL,
  ssh_public_key             TEXT            NULL,
  ssh_passphrase_encrypted   TEXT            NULL,
  last_tested_at             DATETIME(3)     NULL,
  last_test_ok               TINYINT(1)      NULL,
  last_test_error            VARCHAR(500)    NULL,
  created_by                 BIGINT UNSIGNED NULL,
  created_at                 DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by                 BIGINT UNSIGNED NULL,
  updated_at                 DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_data_source_name (name),
  KEY idx_data_source_plant (plant_id),
  CONSTRAINT fk_data_source_plant FOREIGN KEY (plant_id) REFERENCES plant (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='A plant database Orbix reads readings from. Secrets are encrypted';

CREATE TABLE IF NOT EXISTS data_source_table (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  data_source_id  BIGINT UNSIGNED NOT NULL,
  table_name      VARCHAR(160)    NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_data_source_table (data_source_id, table_name),
  CONSTRAINT fk_data_source_table_source FOREIGN KEY (data_source_id) REFERENCES data_source (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Tables offered in "Add reading". No rows for a source = all its tables';

CREATE TABLE IF NOT EXISTS tag_last_value (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id       BIGINT UNSIGNED NOT NULL,
  tag_key       VARCHAR(160)    NOT NULL,
  number_value  DOUBLE          NULL,
  text_value    VARCHAR(200)    NULL,
  source_time   DATETIME(3)     NULL      COMMENT 'time of the value in the plant database',
  read_at       DATETIME(3)     NOT NULL  COMMENT 'when Orbix read it',
  PRIMARY KEY (id),
  UNIQUE KEY uq_tag_last_value (loop_id, tag_key),
  CONSTRAINT fk_tag_last_value_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Last real value of each reading (QR phone pages). History stays in the plant database';

-- ---- customer/migrations/005_qr_codes.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · 005 · QR codes for phones
-- Tables: equipment_qr, category_qr, category_qr_tag
-- A QR token is random, never changes and is unique across the database. A
-- retired code keeps its row, so an old sticker says the item was removed.
-- =============================================================================

CREATE TABLE IF NOT EXISTS equipment_qr (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id         BIGINT UNSIGNED NOT NULL,
  equipment_key   VARCHAR(80)     NOT NULL  COMMENT 'the Studio''s id of the block',
  tag             VARCHAR(160)    NOT NULL,
  equipment_type  VARCHAR(80)     NOT NULL,
  description     VARCHAR(300)    NULL,
  qr_token        CHAR(32)        NOT NULL,
  retired_at      DATETIME(3)     NULL,
  created_at      DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at      DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_equipment_qr_token (qr_token),
  UNIQUE KEY uq_equipment_qr_loop_equipment (loop_id, equipment_key),
  KEY idx_equipment_qr_loop_tag (loop_id, tag),
  CONSTRAINT fk_equipment_qr_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='QR sticker of one machine';

CREATE TABLE IF NOT EXISTS category_qr (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id       BIGINT UNSIGNED NOT NULL,
  category_key  VARCHAR(80)     NOT NULL,
  name          VARCHAR(160)    NOT NULL  COMMENT 'Sand lab, Melting, Pouring …',
  color         VARCHAR(20)     NULL,
  description   VARCHAR(300)    NULL,
  qr_token      CHAR(32)        NOT NULL,
  retired_at    DATETIME(3)     NULL,
  created_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_category_qr_token (qr_token),
  UNIQUE KEY uq_category_qr_loop_key (loop_id, category_key),
  CONSTRAINT fk_category_qr_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='QR sticker of an area that lists readings from any machine; opens /c/<token>';

CREATE TABLE IF NOT EXISTS category_qr_tag (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_qr_id  BIGINT UNSIGNED NOT NULL,
  tag_key         VARCHAR(160)    NOT NULL,
  sort_order      INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_category_qr_tag (category_qr_id, tag_key),
  CONSTRAINT fk_category_qr_tag_category FOREIGN KEY (category_qr_id) REFERENCES category_qr (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Readings shown on a category QR page';

-- ---- customer/migrations/006_alarms_alerts.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · 006 · Alarms and alerts
-- Tables: alarm, alert_ticket, alert_event, alert_state, alert_active_day, alert_email
-- Alert rules and teams are part of the loop drawing (process_loop_version.layout).
-- These tables hold what happens while the loop runs. Where the Studio keeps a
-- richer record, it is stored whole in `details` beside the columns that are searched on.
-- =============================================================================

CREATE TABLE IF NOT EXISTS alarm (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id           BIGINT UNSIGNED NOT NULL,
  line_id           BIGINT UNSIGNED NOT NULL,
  tag_key           VARCHAR(160)    NOT NULL,
  equipment_name    VARCHAR(160)    NULL,
  severity          TINYINT UNSIGNED NOT NULL COMMENT '1 advisory, 2 warning, 3 critical',
  message           VARCHAR(500)    NULL,
  value             DOUBLE          NULL      COMMENT 'reading that raised it',
  unit              VARCHAR(40)     NULL,
  raised_at         DATETIME(3)     NOT NULL,
  returned_at       DATETIME(3)     NULL      COMMENT 'back inside its limits',
  acknowledged_at   DATETIME(3)     NULL,
  acknowledged_by   BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_alarm_line_time (line_id, raised_at),
  KEY idx_alarm_loop_time (loop_id, raised_at),
  CONSTRAINT chk_alarm_severity CHECK (severity BETWEEN 1 AND 3),
  CONSTRAINT fk_alarm_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE,
  CONSTRAINT fk_alarm_line FOREIGN KEY (line_id) REFERENCES production_line (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Alarm history: one row each time a reading left its limits';

CREATE TABLE IF NOT EXISTS alert_ticket (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id        BIGINT UNSIGNED NOT NULL,
  ticket_key     VARCHAR(40)     NOT NULL  COMMENT 'the Studio''s id of the ticket',
  ticket_no      VARCHAR(20)     NOT NULL  COMMENT 'TK-0007, from process_loop.ticket_sequence',
  alert_key      VARCHAR(200)    NULL,
  status         VARCHAR(20)     NOT NULL,
  equipment_key  VARCHAR(80)     NULL,
  owner_name     VARCHAR(160)    NULL,
  details        JSON            NOT NULL  COMMENT 'the Studio''s full ticket record',
  revision       INT UNSIGNED    NOT NULL DEFAULT 1,
  created_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_alert_ticket_key (loop_id, ticket_key),
  UNIQUE KEY uq_alert_ticket_no (loop_id, ticket_no),
  KEY idx_alert_ticket_alert_status (loop_id, alert_key, status),
  CONSTRAINT fk_alert_ticket_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Alert tickets';

CREATE TABLE IF NOT EXISTS alert_event (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id     BIGINT UNSIGNED NOT NULL,
  event_key   VARCHAR(80)     NOT NULL,
  rule_key    VARCHAR(80)     NOT NULL,
  started_at  DATETIME(3)     NOT NULL,
  cleared_at  DATETIME(3)     NULL,
  details     JSON            NOT NULL  COMMENT 'values, teams told',
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_alert_event_key (loop_id, event_key),
  KEY idx_alert_event_time (loop_id, started_at),
  KEY idx_alert_event_open (loop_id, rule_key, cleared_at),
  CONSTRAINT fk_alert_event_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Engineered alerts that fired';

CREATE TABLE IF NOT EXISTS alert_state (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id     BIGINT UNSIGNED NOT NULL,
  alert_key   VARCHAR(200)    NOT NULL,
  details     JSON            NOT NULL  COMMENT 'since when, how bad, open event',
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_alert_state (loop_id, alert_key),
  CONSTRAINT fk_alert_state_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Alerts the server checker has on now, so a restart carries on. Removed when the alert clears';

CREATE TABLE IF NOT EXISTS alert_active_day (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id     BIGINT UNSIGNED NOT NULL,
  alert_key   VARCHAR(200)    NOT NULL,
  active_on   DATE            NOT NULL,
  active_seconds INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_alert_active_day (loop_id, alert_key, active_on),
  CONSTRAINT fk_alert_active_day_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Days an alert was active and for how long, for "ticket after N days" rules';

CREATE TABLE IF NOT EXISTS alert_email (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id     BIGINT UNSIGNED NOT NULL,
  email_key   VARCHAR(60)     NOT NULL,
  alert_key   VARCHAR(200)    NULL,
  subject     VARCHAR(300)    NULL,
  status      VARCHAR(200)    NULL,
  details     JSON            NOT NULL  COMMENT 'recipients and body',
  queued_at   DATETIME(3)     NOT NULL,
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_alert_email_key (loop_id, email_key),
  KEY idx_alert_email_time (loop_id, queued_at),
  CONSTRAINT fk_alert_email_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Alert and ticket emails, and what happened to each';

-- ---- customer/migrations/007_kpi_traceability.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · 007 · Equipment KPI and component traceability
-- Tables: kpi_document, trace_setting, trace_booking_cache
-- =============================================================================

CREATE TABLE IF NOT EXISTS kpi_document (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  scope_type     VARCHAR(10)     NOT NULL  COMMENT 'loop: KPIs of a loop''s machines · plant: the formula library',
  scope_id       BIGINT UNSIGNED NOT NULL  COMMENT 'process_loop.id or plant.id',
  doc_path       VARCHAR(200)    NOT NULL  COMMENT 'kpis/<id>, typelib/<id>, nameplate/<block>, settings/builtin …',
  content        JSON            NOT NULL,
  updated_by     BIGINT UNSIGNED NULL,
  updated_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_kpi_document (scope_type, scope_id, doc_path),
  CONSTRAINT chk_kpi_document_scope CHECK (scope_type IN ('loop', 'plant'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Documents of the Equipment KPI module';

CREATE TABLE IF NOT EXISTS trace_setting (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id             BIGINT UNSIGNED NOT NULL,
  booking_source      JSON            NULL      COMMENT 'data_source id, table, column names, line mapping of Production Booking',
  consumption_source  JSON            NULL      COMMENT 'data_source id, table and columns of the consumption table',
  line_settings       JSON            NULL      COMMENT 'moulding lines, mixer cycle, pouring gap per line',
  marker_style        JSON            NULL      COMMENT 'where the markers sit on the drawing and how they look',
  updated_by          BIGINT UNSIGNED NULL,
  updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_trace_setting_loop (loop_id),
  CONSTRAINT fk_trace_setting_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Component traceability set-up of a loop';

CREATE TABLE IF NOT EXISTS trace_booking_cache (
  id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id   BIGINT UNSIGNED NOT NULL,
  runs      JSON            NOT NULL,
  read_at   DATETIME(3)     NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_trace_booking_cache_loop (loop_id),
  CONSTRAINT fk_trace_booking_cache_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Last good read of Production Booking, shown at once after a restart';

-- ---- customer/migrations/008_maintenance_equipment.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · 008 · Maintenance: master data, files, equipment
-- Tables: maintenance_master, maintenance_team, maintenance_team_member,
--         work_order_type, file_upload, equipment, equipment_spec,
--         equipment_meter_reading, condition_rule
-- =============================================================================

CREATE TABLE IF NOT EXISTS maintenance_master (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  master_type  VARCHAR(20)     NOT NULL,
  code         VARCHAR(40)     NOT NULL,
  name         VARCHAR(160)    NOT NULL,
  sort_order   INT             NOT NULL DEFAULT 0,
  is_active    TINYINT(1)      NOT NULL DEFAULT 1,
  created_by   BIGINT UNSIGNED NULL,
  created_at   DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by   BIGINT UNSIGNED NULL,
  updated_at   DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_maintenance_master (master_type, code),
  CONSTRAINT chk_maintenance_master_type CHECK (master_type IN ('area', 'department', 'skill', 'equipment_type', 'warehouse', 'plan_type', 'failure_problem', 'failure_cause', 'failure_remedy'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Short lists used in Maintenance: areas, departments, skills, equipment types, warehouses, plan types, failure codes (problem, cause, remedy)';

CREATE TABLE IF NOT EXISTS maintenance_team (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(120)    NOT NULL  COMMENT 'e.g. Mechanical team',
  description   VARCHAR(500)    NULL,
  lead_user_id  BIGINT UNSIGNED NULL      COMMENT 'Orbix customer_user.id',
  is_active     TINYINT(1)      NOT NULL DEFAULT 1,
  created_by    BIGINT UNSIGNED NULL,
  created_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by    BIGINT UNSIGNED NULL,
  updated_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_maintenance_team_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Maintenance teams that plans are given to';

CREATE TABLE IF NOT EXISTS maintenance_team_member (
  id       BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  team_id  BIGINT UNSIGNED NOT NULL,
  user_id  BIGINT UNSIGNED NOT NULL  COMMENT 'Orbix customer_user.id',
  PRIMARY KEY (id),
  UNIQUE KEY uq_maintenance_team_member (team_id, user_id),
  CONSTRAINT fk_maintenance_team_member_team FOREIGN KEY (team_id) REFERENCES maintenance_team (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Technicians in each team';

CREATE TABLE IF NOT EXISTS work_order_type (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code              VARCHAR(10)     NOT NULL  COMMENT 'BD, CM, PM, INS, CAL …',
  name              VARCHAR(80)     NOT NULL,
  trigger_text      VARCHAR(255)    NULL,
  is_planned        TINYINT(1)      NOT NULL DEFAULT 1,
  default_priority  VARCHAR(10)     NOT NULL DEFAULT 'Medium',
  needs_approval    TINYINT(1)      NOT NULL DEFAULT 1,
  stops_machine     VARCHAR(40)     NULL      COMMENT 'Yes, Usually yes, Usually no, As per plan',
  is_active         TINYINT(1)      NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_work_order_type_code (code),
  CONSTRAINT chk_work_order_type_priority CHECK (default_priority IN ('Critical', 'High', 'Medium', 'Low'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Kinds of work order: Breakdown, Corrective, Preventive, Inspection, Calibration';

CREATE TABLE IF NOT EXISTS file_upload (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  owner_type   VARCHAR(20)     NOT NULL,
  owner_id     BIGINT UNSIGNED NOT NULL,
  file_name    VARCHAR(255)    NOT NULL,
  mime_type    VARCHAR(160)    NOT NULL,
  size_bytes   INT UNSIGNED    NOT NULL,
  file_path    VARCHAR(255)    NOT NULL  COMMENT 'under uploads/<customer code>/',
  uploaded_by  BIGINT UNSIGNED NULL,
  uploaded_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_file_upload_owner (owner_type, owner_id),
  CONSTRAINT chk_file_upload_owner CHECK (owner_type IN ('equipment', 'pm_plan', 'work_order', 'work_order_report', 'material'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Pictures and documents uploaded in Maintenance. Files are on disk, not in the database';

CREATE TABLE IF NOT EXISTS equipment (
  id                        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  plant_id                  BIGINT UNSIGNED NOT NULL,
  line_id                   BIGINT UNSIGNED NULL,
  loop_id                   BIGINT UNSIGNED NULL      COMMENT 'set when the machine comes from a Digital Twin drawing',
  equipment_key             VARCHAR(80)     NULL      COMMENT 'the Studio''s id of the block',
  tag                       VARCHAR(60)     NOT NULL  COMMENT 'e.g. MX-1, Moulding-1',
  name                      VARCHAR(200)    NOT NULL,
  equipment_type_id         BIGINT UNSIGNED NULL,
  area_id                   BIGINT UNSIGNED NULL,
  department_id             BIGINT UNSIGNED NULL,
  location                  VARCHAR(160)    NULL,
  make                      VARCHAR(120)    NULL,
  model                     VARCHAR(120)    NULL,
  serial_no                 VARCHAR(120)    NULL,
  drawing_no                VARCHAR(120)    NULL,
  sap_code                  VARCHAR(40)     NULL,
  power_rating              VARCHAR(60)     NULL      COMMENT 'e.g. 110 kW',
  installed_on              DATE            NULL,
  supplier_name             VARCHAR(200)    NULL,
  supplier_contact          VARCHAR(200)    NULL,
  supplier_phone            VARCHAR(40)     NULL,
  supplier_email            VARCHAR(255)    NULL,
  criticality               VARCHAR(10)     NOT NULL DEFAULT 'Medium'  COMMENT 'High (A), Medium (B), Low',
  running_hours_source      VARCHAR(20)     NOT NULL DEFAULT 'manual'  COMMENT 'manual meter entry, a PLC / SCADA tag, or not tracked',
  running_hours_tag         VARCHAR(120)    NULL      COMMENT 'the tag read when the source is plc_tag',
  running_hours             DECIMAL(12,1)   NULL,
  hours_per_day             DECIMAL(4,1)    NULL,
  running_hours_updated_at  DATETIME(3)     NULL,
  specification             TEXT            NULL,
  image_file_id             BIGINT UNSIGNED NULL,
  source                    VARCHAR(20)     NOT NULL DEFAULT 'manual',
  status                    VARCHAR(20)     NOT NULL DEFAULT 'active',
  created_by                BIGINT UNSIGNED NULL,
  created_at                DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by                BIGINT UNSIGNED NULL,
  updated_at                DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_equipment_plant_tag (plant_id, tag),
  UNIQUE KEY uq_equipment_loop_key (loop_id, equipment_key),
  KEY idx_equipment_line (line_id),
  CONSTRAINT chk_equipment_criticality CHECK (criticality IN ('High', 'Medium', 'Low')),
  CONSTRAINT chk_equipment_hours_source CHECK (running_hours_source IN ('manual', 'plc_tag', 'not_tracked')),
  CONSTRAINT chk_equipment_source CHECK (source IN ('manual', 'digital_twin', 'import')),
  CONSTRAINT chk_equipment_status CHECK (status IN ('active', 'inactive', 'removed_from_loop', 'retired')),
  CONSTRAINT fk_equipment_plant FOREIGN KEY (plant_id) REFERENCES plant (id),
  CONSTRAINT fk_equipment_line FOREIGN KEY (line_id) REFERENCES production_line (id),
  CONSTRAINT fk_equipment_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE SET NULL,
  CONSTRAINT fk_equipment_type FOREIGN KEY (equipment_type_id) REFERENCES maintenance_master (id),
  CONSTRAINT fk_equipment_area FOREIGN KEY (area_id) REFERENCES maintenance_master (id),
  CONSTRAINT fk_equipment_department FOREIGN KEY (department_id) REFERENCES maintenance_master (id),
  CONSTRAINT fk_equipment_image FOREIGN KEY (image_file_id) REFERENCES file_upload (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Equipment register';

CREATE TABLE IF NOT EXISTS equipment_spec (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  equipment_id  BIGINT UNSIGNED NOT NULL,
  spec_name     VARCHAR(120)    NOT NULL,
  spec_value    VARCHAR(255)    NOT NULL,
  unit          VARCHAR(30)     NULL,
  sort_order    INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_equipment_spec (equipment_id, spec_name),
  CONSTRAINT fk_equipment_spec_equipment FOREIGN KEY (equipment_id) REFERENCES equipment (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Name-value specifications of a machine (power, capacity, size …)';

CREATE TABLE IF NOT EXISTS equipment_meter_reading (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  equipment_id   BIGINT UNSIGNED NOT NULL,
  running_hours  DECIMAL(12,1)   NOT NULL,
  read_at        DATETIME(3)     NOT NULL,
  read_by        BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_equipment_meter_reading (equipment_id, read_at),
  CONSTRAINT fk_equipment_meter_reading_equipment FOREIGN KEY (equipment_id) REFERENCES equipment (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Running-hours readings, for plans triggered by hours';

CREATE TABLE IF NOT EXISTS condition_rule (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  equipment_id      BIGINT UNSIGNED NOT NULL,
  reading_name      VARCHAR(160)    NOT NULL  COMMENT 'e.g. Main motor current',
  operator          VARCHAR(2)      NOT NULL,
  limit_value       DOUBLE          NOT NULL,
  unit              VARCHAR(20)     NULL,
  duration_minutes  INT UNSIGNED    NOT NULL DEFAULT 0  COMMENT 'how long the reading must stay past the limit',
  work_order_type_id BIGINT UNSIGNED NOT NULL,
  priority          VARCHAR(10)     NOT NULL DEFAULT 'Medium',
  action_text       VARCHAR(500)    NOT NULL,
  is_active         TINYINT(1)      NOT NULL DEFAULT 1,
  created_by        BIGINT UNSIGNED NULL,
  created_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by        BIGINT UNSIGNED NULL,
  updated_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_condition_rule_equipment (equipment_id),
  CONSTRAINT chk_condition_rule_operator CHECK (operator IN ('>', '>=', '<', '<=', '=')),
  CONSTRAINT chk_condition_rule_priority CHECK (priority IN ('Critical', 'High', 'Medium', 'Low')),
  CONSTRAINT fk_condition_rule_equipment FOREIGN KEY (equipment_id) REFERENCES equipment (id) ON DELETE CASCADE,
  CONSTRAINT fk_condition_rule_type FOREIGN KEY (work_order_type_id) REFERENCES work_order_type (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Condition parameters: raise a work order when a reading stays past a limit';

-- ---- customer/migrations/009_maintenance_inventory.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · 009 · Maintenance: store and spare parts
-- Tables: material, purchase_request
-- Free stock = on_hand_qty - blocked_qty - reserved_qty (main store).
-- other_warehouse_qty is only shown: it is not reserved for work orders.
-- =============================================================================

CREATE TABLE IF NOT EXISTS material (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  material_code  VARCHAR(40)     NOT NULL  COMMENT 'SAP / ERP code, e.g. 10004552',
  name           VARCHAR(200)    NOT NULL,
  category       VARCHAR(80)     NULL,
  unit           VARCHAR(20)     NOT NULL DEFAULT 'Nos',
  specification  VARCHAR(500)    NULL,
  warehouse_id   BIGINT UNSIGNED NULL,
  bin_location   VARCHAR(80)     NULL,
  min_qty        DECIMAL(12,3)   NULL,
  max_qty        DECIMAL(12,3)   NULL,
  reorder_qty    DECIMAL(12,3)   NULL,
  criticality    VARCHAR(10)     NULL      COMMENT 'High, Medium, Low',
  supplier       VARCHAR(200)    NULL,
  unit_cost      DECIMAL(12,2)   NULL      COMMENT 'in the customer''s currency; used for work order part costs',
  on_hand_qty    DECIMAL(12,3)   NOT NULL DEFAULT 0  COMMENT 'main store, from SAP / ERP',
  blocked_qty    DECIMAL(12,3)   NOT NULL DEFAULT 0,
  other_warehouse_qty DECIMAL(12,3) NOT NULL DEFAULT 0,
  stock_synced_at DATETIME(3)    NULL      COMMENT 'last time the quantities came from SAP / ERP',
  reserved_qty   DECIMAL(12,3)   NOT NULL DEFAULT 0  COMMENT 'held for work orders by priority',
  is_active      TINYINT(1)      NOT NULL DEFAULT 1,
  created_by     BIGINT UNSIGNED NULL,
  created_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by     BIGINT UNSIGNED NULL,
  updated_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_material_code (material_code),
  KEY idx_material_category (category),
  CONSTRAINT chk_material_criticality CHECK (criticality IS NULL OR criticality IN ('High', 'Medium', 'Low')),
  CONSTRAINT fk_material_warehouse FOREIGN KEY (warehouse_id) REFERENCES maintenance_master (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Spare parts and consumables in the store';

CREATE TABLE IF NOT EXISTS purchase_request (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_no     VARCHAR(20)     NOT NULL  COMMENT 'e.g. PRQ-0001',
  material_id    BIGINT UNSIGNED NOT NULL,
  work_order_id  BIGINT UNSIGNED NULL      COMMENT 'set when raised for a work order''s shortage',
  quantity       DECIMAL(12,3)   NOT NULL,
  need_by_date   DATE            NULL,
  pr_no          VARCHAR(40)     NULL      COMMENT 'SAP purchase requisition',
  po_no          VARCHAR(40)     NULL      COMMENT 'SAP purchase order',
  expected_date  DATE            NULL,
  delivered_date DATE            NULL,
  received_qty   DECIMAL(12,3)   NOT NULL DEFAULT 0,
  status         VARCHAR(20)     NOT NULL DEFAULT 'shortage_raised',
  note           VARCHAR(500)    NULL,
  created_by     BIGINT UNSIGNED NULL,
  created_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by     BIGINT UNSIGNED NULL,
  updated_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_purchase_request_no (request_no),
  KEY idx_purchase_request_material (material_id, status),
  KEY idx_purchase_request_work_order (work_order_id),
  CONSTRAINT chk_purchase_request_status CHECK (status IN ('shortage_raised', 'pr_raised', 'ordered', 'partly_received', 'received', 'covered_from_stock', 'cancelled')),
  CONSTRAINT fk_purchase_request_material FOREIGN KEY (material_id) REFERENCES material (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Parts asked for because the store was short (Material shortages page). The link to work_order is added in 010';

-- ---- customer/migrations/010_maintenance_work.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · 010 · Maintenance: plans and work orders
-- Tables: pm_plan, pm_plan_checklist_item, pm_plan_part,
--         work_order, work_order_crew, work_order_checklist_item, work_order_part,
--         work_order_history, stock_transaction
--
-- Work order stages, in order: registered (a maintenance request, MR number),
-- planned, material_check, approval, assigned, in_progress, closure_review,
-- closed. Off the line: on_hold, rejected, cancelled.
-- =============================================================================

CREATE TABLE IF NOT EXISTS pm_plan (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_no             VARCHAR(20)     NOT NULL,
  equipment_id        BIGINT UNSIGNED NOT NULL,
  plan_type           VARCHAR(40)     NOT NULL  COMMENT 'Preventive, Inspection, Lubrication, Calibration …',
  activity            VARCHAR(300)    NOT NULL,
  description         TEXT            NULL,
  assembly            VARCHAR(160)    NULL      COMMENT 'part of the machine, e.g. Gearbox',
  trigger_type        VARCHAR(20)     NOT NULL DEFAULT 'calendar',
  interval_value      INT UNSIGNED    NOT NULL,
  interval_unit       VARCHAR(10)     NOT NULL,
  last_done_date      DATE            NULL,
  last_done_hours     DECIMAL(12,1)   NULL,
  next_due_date       DATE            NULL,
  next_due_hours      DECIMAL(12,1)   NULL,
  schedule_basis      VARCHAR(20)     NOT NULL DEFAULT 'fixed'  COMMENT 'fixed: from the last due date · completion: from the day it was done · float',
  lead_days           INT UNSIGNED    NOT NULL DEFAULT 0  COMMENT 'work order is raised this many days before due',
  tolerance_days      INT UNSIGNED    NOT NULL DEFAULT 0  COMMENT 'done within this many days of due counts as on time',
  team_id             BIGINT UNSIGNED NULL,
  skill_id            BIGINT UNSIGNED NULL,
  technicians_needed  TINYINT UNSIGNED NOT NULL DEFAULT 1,
  duration_hours      DECIMAL(6,2)    NULL,
  needs_shutdown      TINYINT(1)      NOT NULL DEFAULT 0,
  downtime_hours      DECIMAL(6,2)    NULL,
  needs_permit        TINYINT(1)      NOT NULL DEFAULT 0  COMMENT 'safety permit / lock-out needed',
  priority            VARCHAR(10)     NULL      COMMENT 'NULL = from equipment criticality',
  sop_reference       VARCHAR(160)    NULL      COMMENT 'SOP number or title',
  sop_file_id         BIGINT UNSIGNED NULL,
  status              VARCHAR(20)     NOT NULL DEFAULT 'pending'  COMMENT 'pending approval, active, paused',
  approved_by         BIGINT UNSIGNED NULL,
  approved_at         DATETIME(3)     NULL,
  created_by          BIGINT UNSIGNED NULL,
  created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by          BIGINT UNSIGNED NULL,
  updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_pm_plan_no (plan_no),
  KEY idx_pm_plan_equipment (equipment_id),
  KEY idx_pm_plan_due (status, next_due_date),
  CONSTRAINT chk_pm_plan_trigger CHECK (trigger_type IN ('calendar', 'running_hours')),
  CONSTRAINT chk_pm_plan_basis CHECK (schedule_basis IN ('fixed', 'completion', 'float')),
  CONSTRAINT chk_pm_plan_status CHECK (status IN ('pending', 'active', 'paused')),
  CONSTRAINT chk_pm_plan_unit CHECK (interval_unit IN ('days', 'weeks', 'months', 'years', 'hours')),
  CONSTRAINT chk_pm_plan_priority CHECK (priority IS NULL OR priority IN ('Critical', 'High', 'Medium', 'Low')),
  CONSTRAINT fk_pm_plan_equipment FOREIGN KEY (equipment_id) REFERENCES equipment (id),
  CONSTRAINT fk_pm_plan_team FOREIGN KEY (team_id) REFERENCES maintenance_team (id),
  CONSTRAINT fk_pm_plan_skill FOREIGN KEY (skill_id) REFERENCES maintenance_master (id),
  CONSTRAINT fk_pm_plan_sop_file FOREIGN KEY (sop_file_id) REFERENCES file_upload (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Preventive maintenance plans';

CREATE TABLE IF NOT EXISTS pm_plan_checklist_item (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_id    BIGINT UNSIGNED NOT NULL,
  item_no    INT UNSIGNED    NOT NULL,
  step_text  VARCHAR(500)    NOT NULL,
  key_point  VARCHAR(255)    NULL,
  reading_name VARCHAR(160)  NULL      COMMENT 'a value to record at this step, e.g. System pressure (bar)',
  reading_unit VARCHAR(20)   NULL,
  limit_min  DOUBLE          NULL,
  limit_max  DOUBLE          NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_pm_plan_checklist_item (plan_id, item_no),
  CONSTRAINT fk_pm_plan_checklist_item_plan FOREIGN KEY (plan_id) REFERENCES pm_plan (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Checklist steps of a plan, copied into each work order';

CREATE TABLE IF NOT EXISTS pm_plan_part (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_id           BIGINT UNSIGNED NOT NULL,
  material_id       BIGINT UNSIGNED NOT NULL,
  quantity          DECIMAL(12,3)   NOT NULL,
  is_mandatory      TINYINT(1)      NOT NULL DEFAULT 1,
  alternative_code  VARCHAR(40)     NULL,
  warehouse_id      BIGINT UNSIGNED NULL,
  remark            VARCHAR(255)    NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_pm_plan_part (plan_id, material_id),
  CONSTRAINT fk_pm_plan_part_plan FOREIGN KEY (plan_id) REFERENCES pm_plan (id) ON DELETE CASCADE,
  CONSTRAINT fk_pm_plan_part_warehouse FOREIGN KEY (warehouse_id) REFERENCES maintenance_master (id),
  CONSTRAINT fk_pm_plan_part_material FOREIGN KEY (material_id) REFERENCES material (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Spare parts a plan needs (bill of materials)';

CREATE TABLE IF NOT EXISTS work_order (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  wo_no               VARCHAR(20)     NULL      COMMENT 'given when the request is planned, e.g. WO-2026-0142',
  request_no          VARCHAR(20)     NOT NULL  COMMENT 'maintenance request number, e.g. MR-2026-0101',
  source              VARCHAR(20)     NOT NULL DEFAULT 'manual'  COMMENT 'manual request, a plan falling due, or a condition rule',
  requested_by        BIGINT UNSIGNED NULL      COMMENT 'Orbix customer_user.id; NULL when raised by Orbix',
  requested_by_name   VARCHAR(160)    NULL      COMMENT 'as shown, e.g. MyOrbix (plan due)',
  work_order_type_id  BIGINT UNSIGNED NOT NULL,
  equipment_id        BIGINT UNSIGNED NOT NULL,
  plan_id             BIGINT UNSIGNED NULL,
  condition_rule_id   BIGINT UNSIGNED NULL,
  task                VARCHAR(300)    NOT NULL,
  description         TEXT            NULL,
  stage               VARCHAR(20)     NOT NULL DEFAULT 'registered',
  priority            VARCHAR(10)     NOT NULL DEFAULT 'Medium',
  planned_date        DATE            NULL,
  due_date            DATE            NULL,
  technician_id       BIGINT UNSIGNED NULL      COMMENT 'lead technician, Orbix customer_user.id; others in work_order_crew',
  skill_id            BIGINT UNSIGNED NULL,
  planned_hours       DECIMAL(6,2)    NULL,
  actual_hours        DECIMAL(6,2)    NULL      COMMENT 'labour hours booked at closure',
  progress_percent    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  needs_shutdown      TINYINT(1)      NOT NULL DEFAULT 0,
  needs_permit        TINYINT(1)      NOT NULL DEFAULT 0,
  downtime_minutes    INT UNSIGNED    NULL,
  production_release_by VARCHAR(160)  NULL      COMMENT 'who in production agreed to stop the machine',
  production_release_date DATE        NULL,
  safety_checked_by   BIGINT UNSIGNED NULL,
  safety_checked_at   DATETIME(3)     NULL,
  safety_items        JSON            NULL      COMMENT 'checks confirmed before starting, e.g. ["Lock-out / tag-out"]',
  material_status     VARCHAR(10)     NOT NULL DEFAULT 'pending'  COMMENT 'pending, ready (every part reserved), short',
  meter_reading       DECIMAL(12,1)   NULL,
  findings            TEXT            NULL,
  work_note           VARCHAR(1000)   NULL      COMMENT 'technician''s note when the work is done',
  failure_problem_id  BIGINT UNSIGNED NULL,
  failure_cause_id    BIGINT UNSIGNED NULL,
  failure_remedy_id   BIGINT UNSIGNED NULL,
  parts_cost          DECIMAL(12,2)   NULL,
  labour_cost         DECIMAL(12,2)   NULL,
  total_cost          DECIMAL(12,2)   NULL,
  close_remarks       VARCHAR(1000)   NULL,
  hold_reason         VARCHAR(255)    NULL,
  hold_until          DATE            NULL,
  hold_note           VARCHAR(500)    NULL,
  held_by             BIGINT UNSIGNED NULL,
  held_at             DATETIME(3)     NULL,
  rejection_reason    VARCHAR(500)    NULL      COMMENT 'why it was rejected or cancelled',
  sap_document_no     VARCHAR(40)     NULL      COMMENT 'set when the closure is posted to SAP',
  sap_posted_by       BIGINT UNSIGNED NULL,
  sap_posted_at       DATETIME(3)     NULL,
  escalated_at        DATETIME(3)     NULL      COMMENT 'when the overdue escalation was sent',
  approved_by         BIGINT UNSIGNED NULL,
  approved_at         DATETIME(3)     NULL,
  started_at          DATETIME(3)     NULL,
  completed_at        DATETIME(3)     NULL,
  closed_by           BIGINT UNSIGNED NULL,
  closed_at           DATETIME(3)     NULL,
  created_by          BIGINT UNSIGNED NULL,
  created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by          BIGINT UNSIGNED NULL,
  updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_work_order_no (wo_no),
  UNIQUE KEY uq_work_order_request_no (request_no),
  KEY idx_work_order_stage_due (stage, due_date),
  KEY idx_work_order_equipment (equipment_id, stage),
  KEY idx_work_order_technician (technician_id, stage),
  KEY idx_work_order_plan (plan_id),
  CONSTRAINT chk_work_order_stage CHECK (stage IN ('registered', 'planned', 'material_check', 'approval', 'assigned', 'in_progress', 'closure_review', 'closed', 'on_hold', 'rejected', 'cancelled')),
  CONSTRAINT chk_work_order_source CHECK (source IN ('manual', 'plan', 'condition')),
  CONSTRAINT chk_work_order_material_status CHECK (material_status IN ('pending', 'ready', 'short')),
  CONSTRAINT chk_work_order_progress CHECK (progress_percent <= 100),
  CONSTRAINT chk_work_order_priority CHECK (priority IN ('Critical', 'High', 'Medium', 'Low')),
  CONSTRAINT fk_work_order_type FOREIGN KEY (work_order_type_id) REFERENCES work_order_type (id),
  CONSTRAINT fk_work_order_equipment FOREIGN KEY (equipment_id) REFERENCES equipment (id),
  CONSTRAINT fk_work_order_plan FOREIGN KEY (plan_id) REFERENCES pm_plan (id) ON DELETE SET NULL,
  CONSTRAINT fk_work_order_condition_rule FOREIGN KEY (condition_rule_id) REFERENCES condition_rule (id) ON DELETE SET NULL,
  CONSTRAINT fk_work_order_skill FOREIGN KEY (skill_id) REFERENCES maintenance_master (id),
  CONSTRAINT fk_work_order_failure_problem FOREIGN KEY (failure_problem_id) REFERENCES maintenance_master (id),
  CONSTRAINT fk_work_order_failure_cause FOREIGN KEY (failure_cause_id) REFERENCES maintenance_master (id),
  CONSTRAINT fk_work_order_failure_remedy FOREIGN KEY (failure_remedy_id) REFERENCES maintenance_master (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Maintenance requests and the work orders they become';

ALTER TABLE purchase_request
  ADD CONSTRAINT fk_purchase_request_work_order FOREIGN KEY (work_order_id) REFERENCES work_order (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS work_order_crew (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  work_order_id  BIGINT UNSIGNED NOT NULL,
  user_id        BIGINT UNSIGNED NOT NULL  COMMENT 'Orbix customer_user.id',
  hours          DECIMAL(6,2)    NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_work_order_crew (work_order_id, user_id),
  CONSTRAINT fk_work_order_crew_work_order FOREIGN KEY (work_order_id) REFERENCES work_order (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='People working on a work order besides the technician';

CREATE TABLE IF NOT EXISTS work_order_checklist_item (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  work_order_id  BIGINT UNSIGNED NOT NULL,
  item_no        INT UNSIGNED    NOT NULL,
  step_text      VARCHAR(500)    NOT NULL,
  key_point      VARCHAR(255)    NULL,
  reading_name   VARCHAR(160)    NULL,
  reading_unit   VARCHAR(20)     NULL,
  limit_min      DOUBLE          NULL,
  limit_max      DOUBLE          NULL,
  reading_value  VARCHAR(60)     NULL      COMMENT 'what the technician recorded',
  result         VARCHAR(10)     NULL,
  remark         VARCHAR(500)    NULL,
  done_by        BIGINT UNSIGNED NULL,
  done_at        DATETIME(3)     NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_work_order_checklist_item (work_order_id, item_no),
  CONSTRAINT chk_work_order_checklist_result CHECK (result IS NULL OR result IN ('done', 'ok', 'not_ok', 'na')),
  CONSTRAINT fk_work_order_checklist_item_work_order FOREIGN KEY (work_order_id) REFERENCES work_order (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Checklist of a work order and what the technician recorded';

CREATE TABLE IF NOT EXISTS work_order_part (
  id                   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  work_order_id        BIGINT UNSIGNED NOT NULL,
  material_id          BIGINT UNSIGNED NOT NULL,
  quantity_required    DECIMAL(12,3)   NOT NULL,
  quantity_reserved    DECIMAL(12,3)   NOT NULL DEFAULT 0,
  quantity_short       DECIMAL(12,3)   NOT NULL DEFAULT 0,
  quantity_issued      DECIMAL(12,3)   NOT NULL DEFAULT 0,
  is_mandatory         TINYINT(1)      NOT NULL DEFAULT 1,
  alternative_code     VARCHAR(40)     NULL,
  warehouse_id         BIGINT UNSIGNED NULL,
  is_auto_added        TINYINT(1)      NOT NULL DEFAULT 0  COMMENT 'copied from the plan''s parts list',
  short_notified_at    DATETIME(3)     NULL      COMMENT 'when the shortage email went out',
  status               VARCHAR(20)     NOT NULL DEFAULT 'pending',
  purchase_request_id  BIGINT UNSIGNED NULL,
  remark               VARCHAR(255)    NULL,
  updated_at           DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_work_order_part (work_order_id, material_id),
  KEY idx_work_order_part_material_status (material_id, status),
  CONSTRAINT chk_work_order_part_status CHECK (status IN ('pending', 'reserved', 'short', 'issued', 'direct', 'not_needed')),
  CONSTRAINT fk_work_order_part_work_order FOREIGN KEY (work_order_id) REFERENCES work_order (id) ON DELETE CASCADE,
  CONSTRAINT fk_work_order_part_material FOREIGN KEY (material_id) REFERENCES material (id),
  CONSTRAINT fk_work_order_part_warehouse FOREIGN KEY (warehouse_id) REFERENCES maintenance_master (id),
  CONSTRAINT fk_work_order_part_purchase_request FOREIGN KEY (purchase_request_id) REFERENCES purchase_request (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Spare parts of a work order: reserved from stock by priority, or short';

CREATE TABLE IF NOT EXISTS work_order_history (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  work_order_id  BIGINT UNSIGNED NOT NULL,
  action         VARCHAR(40)     NOT NULL  COMMENT 'created, stage_changed, rescheduled, assigned, part_reserved …',
  from_stage     VARCHAR(20)     NULL,
  to_stage       VARCHAR(20)     NULL,
  note           VARCHAR(1000)   NULL,
  created_by     BIGINT UNSIGNED NULL,
  created_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_work_order_history (work_order_id, created_at),
  CONSTRAINT fk_work_order_history_work_order FOREIGN KEY (work_order_id) REFERENCES work_order (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Everything that happened to a work order, in order';

CREATE TABLE IF NOT EXISTS stock_transaction (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  material_id       BIGINT UNSIGNED NOT NULL,
  transaction_type  VARCHAR(20)     NOT NULL,
  quantity          DECIMAL(12,3)   NOT NULL,
  work_order_id     BIGINT UNSIGNED NULL,
  purchase_request_id BIGINT UNSIGNED NULL,
  reference         VARCHAR(80)     NULL,
  note              VARCHAR(500)    NULL,
  created_by        BIGINT UNSIGNED NULL,
  created_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_stock_transaction_material_time (material_id, created_at),
  KEY idx_stock_transaction_work_order (work_order_id),
  CONSTRAINT chk_stock_transaction_type CHECK (transaction_type IN ('receipt', 'issue', 'return', 'adjustment', 'reserve', 'release', 'block', 'unblock')),
  CONSTRAINT fk_stock_transaction_material FOREIGN KEY (material_id) REFERENCES material (id),
  CONSTRAINT fk_stock_transaction_work_order FOREIGN KEY (work_order_id) REFERENCES work_order (id) ON DELETE SET NULL,
  CONSTRAINT fk_stock_transaction_purchase_request FOREIGN KEY (purchase_request_id) REFERENCES purchase_request (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Every stock movement, so on_hand / reserved can be explained';

-- ---- customer/migrations/011_notifications_settings.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · 011 · Email alerts, plant calendar, settings
-- Tables: notification_rule, notification_recipient, notification_log,
--         no_production_day, app_setting
-- Who did what (the Audit Log page) is in the Orbix database, table user_activity.
-- =============================================================================

CREATE TABLE IF NOT EXISTS notification_rule (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  rule_key         VARCHAR(40)     NOT NULL  COMMENT 'wo_created, wo_assigned, wo_overdue, material_short, material_available, resched, npd …',
  name             VARCHAR(160)    NOT NULL,
  rule_kind        VARCHAR(20)     NOT NULL DEFAULT 'event'  COMMENT 'event: sent when something happens · announcement: sent on a date',
  description      VARCHAR(500)    NULL,
  days_before      INT UNSIGNED    NULL      COMMENT 'announcements: send this many days before',
  by_department    TINYINT(1)      NOT NULL DEFAULT 0  COMMENT '1 = only people of the department concerned',
  is_enabled       TINYINT(1)      NOT NULL DEFAULT 1,
  updated_by       BIGINT UNSIGNED NULL,
  updated_at       DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_notification_rule_key (rule_key),
  CONSTRAINT chk_notification_rule_kind CHECK (rule_kind IN ('event', 'announcement'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Email alerts of Maintenance (Users & alerts › Maintenance alerts, Plant communication)';

CREATE TABLE IF NOT EXISTS notification_recipient (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  rule_id         BIGINT UNSIGNED NOT NULL,
  recipient_type  VARCHAR(10)     NOT NULL,
  recipient       VARCHAR(255)    NOT NULL  COMMENT 'role_key, Orbix customer_user.id, an email address, or "technician" for the assignee',
  PRIMARY KEY (id),
  UNIQUE KEY uq_notification_recipient (rule_id, recipient_type, recipient),
  CONSTRAINT chk_notification_recipient_type CHECK (recipient_type IN ('role', 'user', 'email', 'assignee')),
  CONSTRAINT fk_notification_recipient_rule FOREIGN KEY (rule_id) REFERENCES notification_rule (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Who gets each alert: every user of a role, one user, an outside address, or the assigned technician';

CREATE TABLE IF NOT EXISTS notification_log (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  rule_id       BIGINT UNSIGNED NULL,
  subject       VARCHAR(300)    NOT NULL,
  body          TEXT            NULL,
  recipients    JSON            NOT NULL  COMMENT 'addresses it went to',
  entity_type   VARCHAR(20)     NULL      COMMENT 'work_order, material, pm_plan …',
  entity_id     BIGINT UNSIGNED NULL,
  status        VARCHAR(20)     NOT NULL DEFAULT 'queued',
  error         VARCHAR(500)    NULL,
  created_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  sent_at       DATETIME(3)     NULL,
  PRIMARY KEY (id),
  KEY idx_notification_log_time (created_at),
  KEY idx_notification_log_entity (entity_type, entity_id),
  CONSTRAINT chk_notification_log_status CHECK (status IN ('queued', 'sent', 'failed', 'logged_only')),
  CONSTRAINT fk_notification_log_rule FOREIGN KEY (rule_id) REFERENCES notification_rule (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Email log: every maintenance email and whether it went';

CREATE TABLE IF NOT EXISTS no_production_day (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  plant_id    BIGINT UNSIGNED NOT NULL,
  day         DATE            NOT NULL,
  area_id     BIGINT UNSIGNED NULL      COMMENT 'NULL = whole plant',
  line_id     BIGINT UNSIGNED NULL      COMMENT 'production_line.id; NULL = every line',
  shifts      VARCHAR(500)    NOT NULL DEFAULT 'All' COMMENT '''All'' or shift names, comma separated',
  is_worked   TINYINT(1)      NOT NULL DEFAULT 0 COMMENT 'holiday but worked',
  reason      VARCHAR(300)    NOT NULL,
  created_by  BIGINT UNSIGNED NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_no_production_day (plant_id, day, area_id),
  CONSTRAINT fk_no_production_day_plant FOREIGN KEY (plant_id) REFERENCES plant (id),
  KEY ix_no_production_day_day (day),
  CONSTRAINT fk_no_production_day_area FOREIGN KEY (area_id) REFERENCES maintenance_master (id),
  CONSTRAINT fk_no_production_day_line FOREIGN KEY (line_id) REFERENCES production_line (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='No Production Days (NPD): planned stops when maintenance can be done; holidays are whole-plant days (area_id NULL)';

CREATE TABLE IF NOT EXISTS app_setting (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  setting_key    VARCHAR(80)     NOT NULL  COMMENT 'e.g. stock_check_minutes, work_order_prefix, plan_prefix',
  setting_value  VARCHAR(1000)   NOT NULL,
  value_type     VARCHAR(10)     NOT NULL DEFAULT 'string',
  updated_by     BIGINT UNSIGNED NULL,
  updated_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_app_setting_key (setting_key),
  CONSTRAINT chk_app_setting_type CHECK (value_type IN ('string', 'number', 'boolean', 'json'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Settings of this customer''s Orbix (Administration › System Settings)';

-- ---- customer/migrations/012_studio_records.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · 012 · Studio records, gateways, plant data files, dashboards
-- Tables: process_check_record, sop_run, studio_library_item, data_gateway,
--         plant_data_file, dashboard
-- The Studio keeps these in the browser today; these tables replace that.
-- =============================================================================

CREATE TABLE IF NOT EXISTS process_check_record (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id         BIGINT UNSIGNED NOT NULL,
  check_item_key  VARCHAR(120)    NOT NULL  COMMENT 'the Studio''s id of the check point',
  number_value    DOUBLE          NULL,
  is_ok           TINYINT(1)      NULL      COMMENT 'OK / Not OK checks',
  checked_by_name VARCHAR(160)    NOT NULL,
  checked_by      BIGINT UNSIGNED NULL,
  note            VARCHAR(500)    NULL,
  checked_at      DATETIME(3)     NOT NULL,
  PRIMARY KEY (id),
  KEY idx_process_check_record (loop_id, check_item_key, checked_at),
  CONSTRAINT fk_process_check_record_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Manual check results entered on a process (control plan checks)';

CREATE TABLE IF NOT EXISTS sop_run (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sop_id          BIGINT UNSIGNED NOT NULL,
  sop_no          VARCHAR(80)     NOT NULL,
  revision        VARCHAR(20)     NOT NULL,
  run_by_name     VARCHAR(160)    NOT NULL,
  run_by          BIGINT UNSIGNED NULL,
  started_at      DATETIME(3)     NOT NULL,
  finished_at     DATETIME(3)     NULL,
  result          VARCHAR(20)     NOT NULL DEFAULT 'in_progress',
  step_results    JSON            NULL      COMMENT 'per step: done, value, note, time',
  PRIMARY KEY (id),
  KEY idx_sop_run (sop_id, started_at),
  CONSTRAINT chk_sop_run_result CHECK (result IN ('in_progress', 'completed', 'stopped')),
  CONSTRAINT fk_sop_run_sop FOREIGN KEY (sop_id) REFERENCES sop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Guided runs of an SOP: who followed it, when, and each step''s result';

CREATE TABLE IF NOT EXISTS studio_library_item (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_type   VARCHAR(20)     NOT NULL,
  name        VARCHAR(200)    NOT NULL,
  content     JSON            NOT NULL,
  created_by  BIGINT UNSIGNED NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by  BIGINT UNSIGNED NULL,
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_studio_library_item (item_type, name),
  CONSTRAINT chk_studio_library_item_type CHECK (item_type IN ('template', 'equipment', 'module'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='The customer''s own Studio templates, equipment and process modules';

CREATE TABLE IF NOT EXISTS data_gateway (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  plant_id          BIGINT UNSIGNED NOT NULL,
  name              VARCHAR(120)    NOT NULL,
  host              VARCHAR(255)    NOT NULL  COMMENT 'e.g. sandman-gw.local',
  port              INT UNSIGNED    NULL,
  protocol          VARCHAR(20)     NOT NULL DEFAULT 'https',
  token_encrypted   TEXT            NULL,
  settings          JSON            NULL,
  last_seen_at      DATETIME(3)     NULL,
  created_by        BIGINT UNSIGNED NULL,
  created_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by        BIGINT UNSIGNED NULL,
  updated_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_data_gateway_plant_name (plant_id, name),
  CONSTRAINT fk_data_gateway_plant FOREIGN KEY (plant_id) REFERENCES plant (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='The MPM gateway that sends live machine data from a plant';

CREATE TABLE IF NOT EXISTS plant_data_file (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id       BIGINT UNSIGNED NOT NULL,
  file_name     VARCHAR(255)    NOT NULL,
  file_path     VARCHAR(255)    NOT NULL  COMMENT 'under uploads/<customer code>/plant-data',
  row_count     INT UNSIGNED    NULL,
  shift_start   TIME            NULL,
  line_mapping  JSON            NULL      COMMENT 'which column value is which line of the drawing',
  uploaded_by   BIGINT UNSIGNED NULL,
  uploaded_at   DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_plant_data_file_loop (loop_id),
  CONSTRAINT fk_plant_data_file_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Plant data uploaded as files (Excel / CSV) when there is no database to read';

CREATE TABLE IF NOT EXISTS dashboard (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  owner_id    BIGINT UNSIGNED NOT NULL  COMMENT 'Orbix customer_user.id',
  name        VARCHAR(160)    NOT NULL,
  layout      JSON            NOT NULL  COMMENT 'cards, positions, filters',
  is_shared   TINYINT(1)      NOT NULL DEFAULT 0  COMMENT '1 = every user of the customer can open it',
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_dashboard_owner (owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Dynamic Dashboard layouts (the builder in previews/dashboard-builder.html)';

-- ---- customer/seeds/001_defaults.sql ----

-- =============================================================================
-- CUSTOMER DATABASE · seed 001 · Defaults every new customer starts with
-- Safe to run again: rows are matched on their keys and updated, never duplicated.
-- Plants and lines are not seeded: the super admin enters them for each customer.
-- =============================================================================

INSERT INTO work_order_type (code, name, trigger_text, is_planned, default_priority, needs_approval, stops_machine) VALUES
  ('BD',  'Breakdown',   'Equipment failure, operator report',               0, 'Critical', 0, 'Yes'),
  ('CM',  'Corrective',  'Defect report, inspection finding',                0, 'Medium',   1, 'Usually yes'),
  ('PM',  'Preventive',  'Calendar, running hours, cycles',                  1, 'Medium',   1, 'As per plan'),
  ('PdM', 'Predictive',  'Health score, condition limit',                    1, 'High',     1, 'As per plan'),
  ('INS', 'Inspection',  'Calendar, every shift, manual',                    1, 'Low',      0, 'Usually no'),
  ('CAL', 'Calibration', 'Calendar: calibration due date of the instrument', 1, 'Medium',   1, 'Usually no')
ON DUPLICATE KEY UPDATE name = VALUES(name), trigger_text = VALUES(trigger_text);

INSERT INTO notification_rule (rule_key, name, rule_kind, description, days_before) VALUES
  ('reg',     'New request registered',          'event',        NULL, NULL),
  ('asg',     'Work order assigned',             'event',        NULL, NULL),
  ('val',     'Work submitted for validation',   'event',        NULL, NULL),
  ('over',    'Work order overdue',              'event',        NULL, NULL),
  ('resched', 'Work order rescheduled',          'event',        NULL, NULL),
  ('short',   'Material shortage',               'event',        NULL, NULL),
  ('ready',   'All materials available',         'event',        NULL, NULL),
  ('npd',     'NPD announcement',                'announcement', 'No Production Day: date, area and reason', NULL),
  ('npdplan', 'NPD maintenance plan',            'announcement', 'Machines under maintenance on the NPD, work and stop hours', 2)
ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description);

INSERT IGNORE INTO notification_recipient (rule_id, recipient_type, recipient)
SELECT r.id, x.recipient_type, x.recipient
FROM notification_rule r
JOIN (
  SELECT 'reg' AS rule_key, 'role' AS recipient_type, 'maintenance_manager' AS recipient
  UNION ALL SELECT 'asg',     'assignee', 'technician'
  UNION ALL SELECT 'val',     'role', 'maintenance_manager'
  UNION ALL SELECT 'over',    'role', 'maintenance_manager'
  UNION ALL SELECT 'resched', 'role', 'maintenance_manager'
  UNION ALL SELECT 'resched', 'role', 'supervisor'
  UNION ALL SELECT 'short',   'role', 'store_manager'
  UNION ALL SELECT 'short',   'role', 'maintenance_manager'
  UNION ALL SELECT 'ready',   'role', 'maintenance_manager'
  UNION ALL SELECT 'npd',     'role', 'plant_manager'
  UNION ALL SELECT 'npd',     'role', 'production_manager'
  UNION ALL SELECT 'npd',     'role', 'maintenance_manager'
  UNION ALL SELECT 'npdplan', 'role', 'plant_manager'
  UNION ALL SELECT 'npdplan', 'role', 'production_manager'
  UNION ALL SELECT 'npdplan', 'role', 'maintenance_manager'
) x ON x.rule_key = r.rule_key;

-- Standard lists every customer starts with; each customer can change them in Master Data.
INSERT INTO maintenance_master (master_type, code, name, sort_order) VALUES
  ('plan_type', 'preventive', 'Preventive', 10),
  ('plan_type', 'predictive', 'Predictive', 20),
  ('plan_type', 'inspection', 'Inspection', 30),
  ('plan_type', 'calibration', 'Calibration', 40),
  ('plan_type', 'lubrication', 'Lubrication', 50),
  ('skill', 'mechanical', 'Mechanical', 10),
  ('skill', 'electrical', 'Electrical', 20),
  ('skill', 'hydraulic', 'Hydraulic', 30),
  ('skill', 'utility', 'Utility', 40),
  ('skill', 'instrumentation', 'Instrumentation', 50),
  ('failure_problem', 'not_running', 'Not running', 10),
  ('failure_problem', 'noise_or_vibration', 'Noise or vibration', 20),
  ('failure_problem', 'leak', 'Leak', 30),
  ('failure_problem', 'overheating', 'Overheating', 40),
  ('failure_problem', 'electrical_fault', 'Electrical fault', 50),
  ('failure_problem', 'wear', 'Wear', 60),
  ('failure_problem', 'low_output', 'Low output', 70),
  ('failure_problem', 'other', 'Other', 80),
  ('failure_cause', 'wear_and_tear', 'Wear and tear', 10),
  ('failure_cause', 'lubrication', 'Lubrication', 20),
  ('failure_cause', 'misalignment', 'Misalignment', 30),
  ('failure_cause', 'loose_fastener', 'Loose fastener', 40),
  ('failure_cause', 'electrical', 'Electrical', 50),
  ('failure_cause', 'hydraulic', 'Hydraulic', 60),
  ('failure_cause', 'operator_handling', 'Operator handling', 70),
  ('failure_cause', 'material_defect', 'Material defect', 80),
  ('failure_cause', 'other', 'Other', 90),
  ('failure_remedy', 'replaced_part', 'Replaced part', 10),
  ('failure_remedy', 'repaired', 'Repaired', 20),
  ('failure_remedy', 'adjusted_or_aligned', 'Adjusted or aligned', 30),
  ('failure_remedy', 'tightened', 'Tightened', 40),
  ('failure_remedy', 'lubricated', 'Lubricated', 50),
  ('failure_remedy', 'cleaned', 'Cleaned', 60),
  ('failure_remedy', 'reset', 'Reset', 70),
  ('failure_remedy', 'other', 'Other', 80)
ON DUPLICATE KEY UPDATE code = code;

INSERT INTO app_setting (setting_key, setting_value, value_type) VALUES
  ('stock_check_minutes', '15',   'number'),
  ('request_prefix',      'MR-',  'string'),
  ('work_order_prefix',   'WO-',  'string'),
  ('plan_prefix',         'P',    'string'),
  ('purchase_request_prefix', 'PRQ-', 'string'),
  ('labour_rate_per_hour', '450', 'number'),
  ('maintenance_email',   '{"is_enabled":false,"mode":"SMTP","host":"","port":587,"security":"STARTTLS","from_name":"MyOrbix Maintenance","from_address":"","reply_to":"","daily_send_time":"07:00","is_digest":false,"quiet_hours":""}', 'json')
ON DUPLICATE KEY UPDATE setting_key = setting_key;

-- ---- customer/migrations/013_loop_alerts.sql ----
-- Alerts of published loops, checked on the server (lib/alert-engine.js, lib/alerts.js). Added to older databases
-- the first time the server checks them.
CREATE TABLE IF NOT EXISTS loop_alert (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id        BIGINT UNSIGNED NOT NULL,
  line_id        BIGINT UNSIGNED NOT NULL,
  process_key    VARCHAR(40)     NOT NULL,
  version_id     BIGINT UNSIGNED NULL      COMMENT 'process_loop_version.id that was live when it fired',
  alert_key      VARCHAR(200)    NOT NULL  COMMENT 'lim:<tag>, rule:<id>, eng:<rule id>, ext:<key from the API>',
  kind           VARCHAR(20)     NOT NULL  COMMENT 'limit, eng (calculated field alert), external',
  source         VARCHAR(12)     NOT NULL DEFAULT 'engine'  COMMENT 'engine (server check) or api (raised by another system)',
  severity       TINYINT UNSIGNED NOT NULL COMMENT '1 Advisory, 2 Warning, 3 Critical',
  peak_severity  TINYINT UNSIGNED NOT NULL,
  name           VARCHAR(200)    NULL,
  message        VARCHAR(500)    NOT NULL,
  tag_id         VARCHAR(200)    NULL,
  equipment      VARCHAR(200)    NULL,
  zone           VARCHAR(200)    NULL,
  value          DOUBLE          NULL      COMMENT 'value when it fired',
  status         VARCHAR(12)     NOT NULL DEFAULT 'active',
  started_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  cleared_at     DATETIME(3)     NULL,
  mails_sent     INT UNSIGNED    NOT NULL DEFAULT 0,
  last_mail_at   DATETIME(3)     NULL,
  raised_by      VARCHAR(160)    NULL      COMMENT 'user name, for alerts raised or cleared through the API',
  PRIMARY KEY (id),
  KEY idx_loop_alert_loop_status (loop_id, status),
  KEY idx_loop_alert_key (loop_id, alert_key, started_at),
  KEY idx_loop_alert_started (started_at),
  CONSTRAINT chk_loop_alert_status CHECK (status IN ('active', 'cleared')),
  CONSTRAINT fk_loop_alert_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Alerts of published loops: each row one alert from start to back to normal';


-- ---- customer/migrations/014_app_store.sql ----
-- Page data the screens used to keep only in the browser, and files uploaded in Maintenance (lib/app-store.js).
CREATE TABLE IF NOT EXISTS app_store (
  store_key        VARCHAR(60)     NOT NULL  COMMENT 'which data: orbix-mpm-v1 (Maintenance), orbix-mnt-v2, orbix.kpi.v1, ...',
  part             VARCHAR(190)    NOT NULL  COMMENT 'document path, top-level field, or empty for the whole value',
  value            LONGTEXT        NOT NULL  COMMENT 'JSON',
  updated_at       DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  updated_by_pkey  BIGINT UNSIGNED NULL,
  updated_by_name  VARCHAR(160)    NULL,
  PRIMARY KEY (store_key, part),
  KEY idx_app_store_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
  COMMENT='Page data the screens keep: Maintenance documents, master data, KPI, Trace and Studio settings';

CREATE TABLE IF NOT EXISTS app_file (
  id               VARCHAR(40)     NOT NULL,
  name             VARCHAR(255)    NULL,
  content_type     VARCHAR(120)    NOT NULL DEFAULT 'application/octet-stream',
  size_bytes       INT UNSIGNED    NOT NULL,
  data             LONGBLOB        NOT NULL,
  created_at       DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_by_pkey  BIGINT UNSIGNED NULL,
  created_by_name  VARCHAR(160)    NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Files uploaded in Maintenance (pictures, manuals, reports)';

-- Record of database updates the server has applied at start (lib/schema-updates.js)
CREATE TABLE IF NOT EXISTS schema_update (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(120)    NOT NULL  COMMENT 'the update''s name in lib/schema-updates.js',
  result      VARCHAR(10)     NOT NULL  COMMENT 'applied = changed by the server; already = the database had it',
  detail      VARCHAR(500)    NULL,
  applied_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_schema_update_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Database updates the server has applied (lib/schema-updates.js)';
