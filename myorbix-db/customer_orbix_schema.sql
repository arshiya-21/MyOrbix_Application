-- =====================================================================================
-- MyOrbix customer database: <customername>_orbix   (one per customer)
-- -------------------------------------------------------------------------------------
-- Run once in each customer's own database when the customer is created, the way
-- SandMan builds <name>_sandman. The tables and columns come from
-- Digital-Loop/database/schema.sql (pulled at 3a27d83), written in SandMan style.
-- The Digital-Loop file itself is unchanged.
--
-- SandMan style (as SandMan's BaseEntity), on every table:
--   pkey            INT AUTO_INCREMENT primary key
--   <table>_pkey    links between tables (real foreign keys)
--   created_on, created_by, last_updated_on, last_updated_by, version, deleted
--   times as DATETIME (Digital Loop kept them as text)
--
-- Links to the customer and the line, on every table:
--   customer_pkey      orbix_dev.customers.pkey. Another database, so the app keeps
--                      this link; MySQL cannot enforce it across databases.
--   foundry_line_pkey  foundry_line.pkey in this database (real foreign key).
--                      Required, except on audit_log, table_filter, kpi_doc and
--                      db_connection, whose rows can be for the whole customer.
--
-- Changes from Digital Loop:
--   * Digital Loop's text id (dsg_..., ver_...) is kept as `uid` (unique), so the
--     studio, QR stickers and tickets keep working while the code moves to pkey.
--   * design_id / version_id / sop_id  ->  design_pkey / design_version_pkey / sop_pkey
--   * foundry_id / line_id (and the name copies on design) -> customer_pkey / foundry_line_pkey
--   * created_at -> created_on, updated_at -> last_updated_on,
--     created_by / uploaded_by -> created_by, updated_by -> last_updated_by
--   * Renamed to avoid SandMan's `version` column: design_version.version -> version_no,
--     sop.version -> sop_version. eq_id / plan_id -> eq_uid / plan_uid.
--   * Removed: launch_ticket and foundry_info (SandMan hand-off only). asset is in the
--     central orbix_dev (one catalogue for every customer).
--   * New: foundry_line, as SandMan's foundry_line.
--
-- Engine: MySQL 8.0.16 or later. Draft for review, 21 Dec 2026.
-- Not yet run against any server.
-- =====================================================================================


-- A production line of the customer (SandMan: foundry_line, keyed by customer_pkey).
-- A customer has many lines. SandMan's sand-plant settings columns are left out.
CREATE TABLE IF NOT EXISTS foundry_line (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  name               VARCHAR(160)  NOT NULL,
  description        VARCHAR(500)  NULL,
  is_active          TINYINT(1)    NOT NULL DEFAULT 1,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY line_name_per_customer (customer_pkey, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One loop of a line per process (sand, melting, ...): a draft kept by autosave, and its published version.
CREATE TABLE IF NOT EXISTS design (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  process_key        VARCHAR(40)   NOT NULL DEFAULT 'sand',  -- MyOrbix: which loop of the line (sand, melting, ...)
  name               VARCHAR(200)  NOT NULL,
  status             VARCHAR(20)   NOT NULL,
  published_version_pkey INT       NULL,  -- design_version.pkey; no FK (the two tables point at each other)
  draft_layout       LONGTEXT      NULL,  -- MyOrbix: the working copy, overwritten by autosave
  draft_saved_on     DATETIME      NULL,
  draft_saved_by     VARCHAR(160)  NULL,
  live_process       VARCHAR(40)   AS (IF(deleted = 0, process_key, NULL)) STORED,  -- one live loop per process per line
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY design_uid (uid),
  UNIQUE KEY design_per_line_process (customer_pkey, foundry_line_pkey, live_process),
  KEY design_by_line (customer_pkey, foundry_line_pkey, status),
  CONSTRAINT ck_design_status CHECK (status IN ('draft', 'published', 'archived')),
  KEY design_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_design_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Every saved version of a design, never changed once written. layout = the whole drawing as JSON.
CREATE TABLE IF NOT EXISTS design_version (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  version_no         INT           NOT NULL,  -- Digital Loop: version
  layout             LONGTEXT      NOT NULL,
  note               VARCHAR(500)  NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY design_version_uid (uid),
  UNIQUE KEY version_per_design (design_pkey, version_no),
  KEY design_version_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_design_version_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_design_version_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per reading (tag) on a piece of equipment in a version.
CREATE TABLE IF NOT EXISTS design_tag (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_version_pkey INT           NOT NULL,  -- design_version.pkey
  node_id            VARCHAR(120)  NOT NULL,
  data_tag           VARCHAR(200)  NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY tag_per_version (design_version_pkey, node_id, data_tag),
  KEY tag_lookup (data_tag),
  KEY design_tag_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_design_tag_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_design_tag_design_version FOREIGN KEY (design_version_pkey) REFERENCES design_version (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Who changed what, and when (created_by = who, created_on = when). Counts and ids only.
CREATE TABLE IF NOT EXISTS audit_log (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NULL,  -- foundry_line.pkey
  action             VARCHAR(80)   NOT NULL,
  entity             VARCHAR(40)   NOT NULL,
  entity_id          VARCHAR(80)   NULL,
  detail             TEXT          NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY audit_log_uid (uid),
  KEY audit_by_entity (entity, entity_id, created_on),
  KEY audit_log_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_audit_log_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- An SOP document uploaded against a process (the file itself is on disk).
CREATE TABLE IF NOT EXISTS sop_file (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(80)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  name               VARCHAR(255)  NOT NULL,
  mime               VARCHAR(160)  NOT NULL,
  bytes              INT           NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY sop_file_uid (uid),
  KEY sop_file_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_sop_file_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_sop_file_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The written procedure of one process in a loop.
CREATE TABLE IF NOT EXISTS sop (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  process_id         VARCHAR(80)   NOT NULL,
  process_name       VARCHAR(255)  NOT NULL DEFAULT '',
  no                 VARCHAR(80)   NOT NULL DEFAULT '',
  title              VARCHAR(255)  NOT NULL DEFAULT '',
  sop_version        VARCHAR(40)   NOT NULL DEFAULT '1.0',  -- Digital Loop: version
  status             VARCHAR(40)   NOT NULL DEFAULT 'Draft',
  owner              VARCHAR(160)  NOT NULL DEFAULT '',
  approver           VARCHAR(160)  NOT NULL DEFAULT '',
  effective_on       DATE          NULL,
  review_months      INT           NULL,
  purpose            TEXT          NULL,
  scope              TEXT          NULL,
  roles              JSON          NULL,
  ppe                JSON          NULL,
  prestart           JSON          NULL,
  refs               JSON          NULL,
  revisions          JSON          NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY sop_uid (uid),
  UNIQUE KEY sop_one_per_process (design_pkey, process_id),
  KEY sop_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_sop_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_sop_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The numbered steps of one procedure, in order.
CREATE TABLE IF NOT EXISTS sop_step (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  sop_pkey           INT           NOT NULL,  -- sop.pkey
  ordinal            INT           NOT NULL,
  text               TEXT          NOT NULL,
  key_point          VARCHAR(255)  NOT NULL DEFAULT '',
  critical           TINYINT(1)    NOT NULL DEFAULT 0,
  param              VARCHAR(160)  NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY step_order (sop_pkey, ordinal),
  KEY sop_step_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_sop_step_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_sop_step_sop FOREIGN KEY (sop_pkey) REFERENCES sop (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The reaction plan: what to do when a check fails, and who to tell.
CREATE TABLE IF NOT EXISTS sop_reaction (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  sop_pkey           INT           NOT NULL,  -- sop.pkey
  ordinal            INT           NOT NULL,
  cond               TEXT          NOT NULL,
  action             TEXT          NOT NULL,
  escalate           VARCHAR(255)  NOT NULL DEFAULT '',
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY reaction_order (sop_pkey, ordinal),
  KEY sop_reaction_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_sop_reaction_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_sop_reaction_sop FOREIGN KEY (sop_pkey) REFERENCES sop (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Each time a reading left its limits: the value, when it came back, who acknowledged it.
CREATE TABLE IF NOT EXISTS alarm_event (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  tag_id             VARCHAR(120)  NOT NULL,
  equipment          VARCHAR(160)  NULL,
  severity           TINYINT       NOT NULL,  -- 1 advisory, 2 warning, 3 critical
  message            VARCHAR(500)  NULL,
  value              DOUBLE        NULL,
  unit               VARCHAR(40)   NULL,
  raised_at          DATETIME      NOT NULL,
  returned_at        DATETIME      NULL,
  acked_at           DATETIME      NULL,
  acked_by           VARCHAR(160)  NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY alarm_event_uid (uid),
  KEY alarm_by_line (customer_pkey, foundry_line_pkey, raised_at),
  KEY alarm_by_design (design_pkey, raised_at),
  KEY alarm_event_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_alarm_event_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_alarm_event_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Which tables of a database are offered when linking a reading. scope = 'customer:<customer_pkey>' or 'conn:<db_connection uid>'.
CREATE TABLE IF NOT EXISTS table_filter (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NULL,  -- foundry_line.pkey
  scope              VARCHAR(160)  NOT NULL,
  tables             TEXT          NOT NULL,  -- JSON list of table names
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY filter_scope (scope),
  KEY table_filter_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_table_filter_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A plant database added in the studio. password, tunnel_private_key and tunnel_passphrase are encrypted (AES-256-GCM, key from the environment).
CREATE TABLE IF NOT EXISTS db_connection (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NULL,  -- foundry_line.pkey
  label              VARCHAR(160)  NOT NULL,
  engine             VARCHAR(20)   NOT NULL,
  host               VARCHAR(255)  NOT NULL,
  port               INT           NOT NULL,
  database_name      VARCHAR(160)  NOT NULL,
  username           VARCHAR(160)  NOT NULL,
  password           TEXT          NULL,
  use_tls            TINYINT(1)    NOT NULL DEFAULT 0,
  tunnel_host        VARCHAR(255)  NULL,
  tunnel_port        INT           NULL,
  tunnel_user        VARCHAR(160)  NULL,
  tunnel_private_key TEXT          NULL,
  tunnel_public_key  TEXT          NULL,
  tunnel_passphrase  TEXT          NULL,
  last_tested_at     DATETIME      NULL,
  last_test_ok       TINYINT(1)    NULL,
  last_test_error    VARCHAR(500)  NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY db_connection_uid (uid),
  UNIQUE KEY connection_label_per_customer (customer_pkey, label),
  KEY db_connection_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_db_connection_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per piece of equipment, and the QR code that opens its page.
CREATE TABLE IF NOT EXISTS equipment_card (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  equip_key          VARCHAR(80)   NOT NULL,
  tag                VARCHAR(160)  NOT NULL,
  equip_type         VARCHAR(80)   NOT NULL,
  description        VARCHAR(300)  NULL,
  qr_token           VARCHAR(64)   NOT NULL,
  retired_at         DATETIME      NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY equipment_card_uid (uid),
  UNIQUE KEY card_token (qr_token),
  UNIQUE KEY card_per_equipment (design_pkey, equip_key),
  KEY card_by_tag (design_pkey, tag),
  KEY equipment_card_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_equipment_card_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_equipment_card_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The last real value read for each linked reading (never simulated).
CREATE TABLE IF NOT EXISTS tag_reading (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  tag_id             VARCHAR(160)  NOT NULL,
  num_value          DOUBLE        NULL,
  text_value         VARCHAR(200)  NULL,
  recorded_at        VARCHAR(60)   NULL,  -- the time as the plant database gave it
  read_at            DATETIME      NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY reading_per_tag (design_pkey, tag_id),
  KEY tag_reading_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_tag_reading_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_tag_reading_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One ticket. ticket_no (TK-0007) comes from alert_counter.
CREATE TABLE IF NOT EXISTS alert_ticket (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  ticket_no          VARCHAR(40)   NOT NULL,
  alert_key          VARCHAR(200)  NULL,
  status             VARCHAR(16)   NOT NULL,
  equip_key          VARCHAR(80)   NULL,
  owner              VARCHAR(160)  NULL,
  doc                LONGTEXT      NOT NULL,
  rev                INT           NOT NULL DEFAULT 1,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY alert_ticket_uid (design_pkey, uid),
  UNIQUE KEY ticket_number (design_pkey, ticket_no),
  KEY ticket_by_alert (design_pkey, alert_key, status),
  KEY alert_ticket_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_alert_ticket_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_alert_ticket_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Per alert, the days it was active and for how long.
CREATE TABLE IF NOT EXISTS alert_day (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  alert_key          VARCHAR(200)  NOT NULL,
  doc                MEDIUMTEXT    NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY day_per_alert (design_pkey, alert_key),
  KEY alert_day_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_alert_day_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_alert_day_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Engineered alerts that fired: when, the values, which teams were told, when it cleared.
CREATE TABLE IF NOT EXISTS alert_event (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(80)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  rule_id            VARCHAR(80)   NOT NULL,
  started_at         DATETIME      NOT NULL,
  cleared_at         DATETIME      NULL,
  doc                TEXT          NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY alert_event_uid (design_pkey, uid),
  KEY event_by_time (design_pkey, started_at),
  KEY event_open (design_pkey, rule_id, cleared_at),
  KEY alert_event_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_alert_event_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_alert_event_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Every alert / ticket e-mail queued, and what happened to it.
CREATE TABLE IF NOT EXISTS alert_mail (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(60)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  alert_key          VARCHAR(200)  NULL,
  subject            VARCHAR(300)  NULL,
  status             VARCHAR(200)  NULL,
  queued_at          DATETIME      NOT NULL,
  doc                TEXT          NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY alert_mail_uid (design_pkey, uid),
  KEY mail_by_time (design_pkey, queued_at),
  KEY alert_mail_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_alert_mail_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_alert_mail_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The ticket number sequence of a loop.
CREATE TABLE IF NOT EXISTS alert_counter (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  ticket_seq         INT           NOT NULL DEFAULT 0,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY counter_per_design (design_pkey),
  KEY alert_counter_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_alert_counter_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_alert_counter_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A category QR sticker (e.g. Lab, Melting): a named list of readings with its own token.
CREATE TABLE IF NOT EXISTS category_card (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  cat_key            VARCHAR(80)   NOT NULL,
  name               VARCHAR(160)  NOT NULL,
  color              VARCHAR(20)   NULL,
  description        VARCHAR(300)  NULL,
  tags               TEXT          NOT NULL,  -- JSON list of reading ids
  qr_token           VARCHAR(64)   NOT NULL,
  retired_at         DATETIME      NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY category_card_uid (uid),
  UNIQUE KEY category_token (qr_token),
  UNIQUE KEY category_per_loop (design_pkey, cat_key),
  KEY category_card_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_category_card_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_category_card_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Equipment KPI documents. scope = 'loop:<design uid>' or 'customer:<customer_pkey>' (formula library).
CREATE TABLE IF NOT EXISTS kpi_doc (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NULL,  -- foundry_line.pkey
  scope              VARCHAR(80)   NOT NULL,
  path               VARCHAR(200)  NOT NULL,
  doc                LONGTEXT      NOT NULL,
  last_updated_by_name VARCHAR(200) NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY kpi_path (scope, path),
  KEY kpi_doc_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_kpi_doc_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The last good read of a loop's production booking, shown while a new read comes in.
CREATE TABLE IF NOT EXISTS trace_booking_cache (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  runs               MEDIUMTEXT    NOT NULL,
  read_at            DATETIME      NOT NULL,  -- Digital Loop: milliseconds number
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY cache_per_design (design_pkey),
  KEY trace_booking_cache_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_trace_booking_cache_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_trace_booking_cache_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Component traceability settings of a loop: source, settings, look, consumption.
CREATE TABLE IF NOT EXISTS trace_config (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  source             TEXT          NULL,
  settings           TEXT          NULL,
  look               TEXT          NULL,
  consumption        TEXT          NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY trace_per_design (design_pkey),
  KEY trace_config_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_trace_config_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_trace_config_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Maintenance: the change counter of a loop.
CREATE TABLE IF NOT EXISTS maint_head (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  rev                BIGINT        NOT NULL DEFAULT 0,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY head_per_design (design_pkey),
  KEY maint_head_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_maint_head_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_maint_head_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Maintenance: equipment register (tag, name, area, criticality A/B/C). data = the full record as JSON.
CREATE TABLE IF NOT EXISTS maint_equipment (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(80)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  tag                VARCHAR(160)  NULL,
  name               VARCHAR(200)  NULL,
  area               VARCHAR(160)  NULL,
  crit               VARCHAR(4)    NULL,
  data               MEDIUMTEXT    NOT NULL,
  rev                BIGINT        NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY maint_equipment_uid (design_pkey, uid),
  KEY maint_equipment_rev (design_pkey, rev),
  KEY maint_equipment_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_maint_equipment_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_maint_equipment_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Maintenance: PM plans (task, equipment, trigger, priority).
CREATE TABLE IF NOT EXISTS maint_plan (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(80)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  eq_uid             VARCHAR(80)   NULL,  -- maint_equipment.uid (Digital Loop: eq_id)
  task               VARCHAR(300)  NULL,
  priority           VARCHAR(12)   NULL,
  data               MEDIUMTEXT    NOT NULL,
  rev                BIGINT        NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY maint_plan_uid (design_pkey, uid),
  KEY maint_plan_rev (design_pkey, rev),
  KEY maint_plan_eq (design_pkey, eq_uid),
  KEY maint_plan_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_maint_plan_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_maint_plan_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Maintenance: work orders. stage 0 Planned .. 6 Closed, below 0 Cancelled. Spare-part lines are in data.
CREATE TABLE IF NOT EXISTS maint_work_order (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(80)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  num                VARCHAR(40)   NULL,
  kind               VARCHAR(40)   NULL,
  plan_uid           VARCHAR(80)   NULL,  -- maint_plan.uid (Digital Loop: plan_id)
  eq_uid             VARCHAR(80)   NULL,  -- maint_equipment.uid (Digital Loop: eq_id)
  stage              SMALLINT      NULL,
  priority           VARCHAR(12)   NULL,
  due                DATE          NULL,
  planned            DATE          NULL,
  data               MEDIUMTEXT    NOT NULL,
  rev                BIGINT        NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY maint_work_order_uid (design_pkey, uid),
  KEY maint_work_order_rev (design_pkey, rev),
  KEY maint_work_order_stage (design_pkey, stage),
  KEY maint_work_order_eq (design_pkey, eq_uid),
  KEY maint_work_order_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_maint_work_order_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_maint_work_order_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Maintenance: store stock per SAP code, when the loop has no shared inventory.
CREATE TABLE IF NOT EXISTS maint_stock (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(80)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  name               VARCHAR(200)  NULL,
  on_hand            DOUBLE        NULL,
  reserved           DOUBLE        NULL,
  data               MEDIUMTEXT    NOT NULL,
  rev                BIGINT        NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY maint_stock_uid (design_pkey, uid),
  KEY maint_stock_rev (design_pkey, rev),
  KEY maint_stock_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_maint_stock_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_maint_stock_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Maintenance: a person's role in the module (uid = their user name).
CREATE TABLE IF NOT EXISTS maint_role (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(160)  NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  role               VARCHAR(80)   NULL,
  data               MEDIUMTEXT    NOT NULL,
  rev                BIGINT        NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY maint_role_uid (design_pkey, uid),
  KEY maint_role_rev (design_pkey, rev),
  KEY maint_role_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_maint_role_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_maint_role_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Maintenance: everyone who has opened the module (uid = their user name).
CREATE TABLE IF NOT EXISTS maint_member (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(160)  NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  name               VARCHAR(200)  NULL,
  data               MEDIUMTEXT    NOT NULL,
  rev                BIGINT        NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY maint_member_uid (design_pkey, uid),
  KEY maint_member_rev (design_pkey, rev),
  KEY maint_member_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_maint_member_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_maint_member_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Maintenance: settings documents (main, matcheck, roles, npd).
CREATE TABLE IF NOT EXISTS maint_setting (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(80)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  data               MEDIUMTEXT    NOT NULL,
  rev                BIGINT        NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY maint_setting_uid (design_pkey, uid),
  KEY maint_setting_rev (design_pkey, rev),
  KEY maint_setting_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_maint_setting_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_maint_setting_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Maintenance: shared inventory and master data (orbix-mnt-v2) and the last stock check (orbix-matcheck).
CREATE TABLE IF NOT EXISTS maint_store (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(80)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  data               LONGTEXT      NOT NULL,
  rev                BIGINT        NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY maint_store_uid (design_pkey, uid),
  KEY maint_store_rev (design_pkey, rev),
  KEY maint_store_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_maint_store_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_maint_store_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Maintenance: uploaded pictures and documents (created_by = who uploaded).
CREATE TABLE IF NOT EXISTS maint_file (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- Digital Loop's own id
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  design_pkey        INT           NOT NULL,  -- design.pkey
  name               VARCHAR(255)  NULL,
  content_type       VARCHAR(120)  NOT NULL,
  size_bytes         INT           NOT NULL,
  body               LONGBLOB      NOT NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY maint_file_uid (design_pkey, uid),
  KEY maint_file_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_maint_file_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey),
  CONSTRAINT fk_maint_file_design FOREIGN KEY (design_pkey) REFERENCES design (pkey) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Holidays (Administration > Holidays), as SandMan holidays: per date, all lines or one, all shifts or some.
CREATE TABLE IF NOT EXISTS holiday (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NULL,      -- foundry_line.pkey; NULL = every line
  holiday_date       DATE          NOT NULL,
  holiday            VARCHAR(200)  NOT NULL,  -- e.g. Pongal
  shift              VARCHAR(500)  NOT NULL DEFAULT 'All',  -- 'All' or shift names, comma separated
  is_worked          TINYINT(1)    NOT NULL DEFAULT 0,      -- holiday but worked
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  KEY holiday_by_customer_date (customer_pkey, holiday_date),
  KEY holiday_by_customer_line (customer_pkey, foundry_line_pkey),
  CONSTRAINT fk_holiday_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Process & checks (Studio): manual check records and signed-off guided SOP runs (23 Dec 2026).
-- myorbix-db/lib/process-records.js creates these in customer databases made before that date.
CREATE TABLE IF NOT EXISTS process_check_record (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- made by the browser; one record is stored once
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  process_key        VARCHAR(40)   NOT NULL,  -- the loop, e.g. sand
  checkpoint_id      VARCHAR(120)  NOT NULL,  -- the check's id in the loop layout (DOC.cps[].items[].id)
  recorded_at        DATETIME(3)   NOT NULL,
  value              DOUBLE        NULL,      -- the reading, for a numeric check
  is_ok              TINYINT(1)    NULL,      -- OK (1) / Not OK (0), for a yes/no check
  checked_by         VARCHAR(160)  NOT NULL,  -- the name typed in "Checked by"
  note               VARCHAR(500)  NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,      -- the signed-in user who saved it
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY process_check_record_uid (uid),
  KEY check_by_line_time (customer_pkey, foundry_line_pkey, process_key, recorded_at),
  KEY check_by_checkpoint (customer_pkey, foundry_line_pkey, process_key, checkpoint_id, recorded_at),
  CONSTRAINT fk_process_check_record_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sop_run (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- made by the browser; one run is stored once
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  process_key        VARCHAR(40)   NOT NULL,  -- the loop, e.g. sand
  process_id         VARCHAR(120)  NOT NULL,  -- the process's id in the loop layout (DOC.cps[].id)
  sop_no             VARCHAR(60)   NULL,
  sop_revision       VARCHAR(40)   NULL,
  run_by             VARCHAR(160)  NOT NULL,
  started_at         DATETIME(3)   NULL,
  ended_at           DATETIME(3)   NOT NULL,
  steps_done         INT           NOT NULL DEFAULT 0,
  steps_total        INT           NOT NULL DEFAULT 0,
  steps_skipped      INT           NOT NULL DEFAULT 0,
  note               VARCHAR(500)  NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,      -- the signed-in user who saved it
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY sop_run_uid (uid),
  KEY sop_run_by_line_time (customer_pkey, foundry_line_pkey, process_key, ended_at),
  CONSTRAINT fk_sop_run_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
