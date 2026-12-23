-- Module access and subscriptions, as SandMan master (sandman_modules + is_lite_version,
-- customer_subscription, subscription_detail), plus a per-customer module switch.
-- Safe to run again.

-- The MyOrbix modules. is_lite_version = 1: Lite customers get it (Full customers get every module).
CREATE TABLE IF NOT EXISTS orbix_module (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  code             VARCHAR(40)   NOT NULL,             -- used by the app: twin, maint, data, admin, trace
  name             VARCHAR(100)  NOT NULL,
  description      VARCHAR(500)  NULL,
  is_lite_version  TINYINT(1)    NOT NULL DEFAULT 1,
  sort_order       INT           NOT NULL DEFAULT 0,
  created_on       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by       VARCHAR(160)  NULL,
  last_updated_on  DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by  VARCHAR(160)  NULL,
  version          INT           NOT NULL DEFAULT 0,
  deleted          TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_module_code (code)
) ENGINE=InnoDB;

-- Per-customer switch that overrides the Lite/Full rule for one module (no row = follow the rule).
CREATE TABLE IF NOT EXISTS customer_module (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  customer_pkey    INT           NOT NULL,
  module_pkey      INT           NOT NULL,
  is_enabled       TINYINT(1)    NOT NULL,             -- 1 = on for this customer, 0 = off for this customer
  created_on       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by       VARCHAR(160)  NULL,
  last_updated_on  DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by  VARCHAR(160)  NULL,
  version          INT           NOT NULL DEFAULT 0,
  deleted          TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_cmod (customer_pkey, module_pkey),
  CONSTRAINT fk_cmod_customer FOREIGN KEY (customer_pkey) REFERENCES customers (pkey),
  CONSTRAINT fk_cmod_module FOREIGN KEY (module_pkey) REFERENCES orbix_module (pkey)
) ENGINE=InnoDB;

-- Customer subscriptions with payments, as SandMan customer_subscription; history kept,
-- at most one active per customer.
CREATE TABLE IF NOT EXISTS customer_subscription (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  customer_pkey    INT           NOT NULL,
  plan             VARCHAR(100)  NOT NULL,
  start_date       DATE          NOT NULL,
  end_date         DATE          NOT NULL,
  payment          DECIMAL(14,2) NULL,                 -- latest payment received
  payment_total    DECIMAL(14,2) NULL,                 -- amount due for this subscription
  paid_amount      DECIMAL(14,2) NULL,
  balance_amount   DECIMAL(14,2) NULL,                 -- payment_total - paid_amount (worked out by the server)
  currency         VARCHAR(10)   NULL,
  payment_details  VARCHAR(1000) NULL,
  is_active        TINYINT(1)    NOT NULL DEFAULT 1,
  active_of_customer INT AS (IF(is_active = 1 AND deleted = 0, customer_pkey, NULL)) STORED,
  created_on       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by       VARCHAR(160)  NULL,
  last_updated_on  DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by  VARCHAR(160)  NULL,
  version          INT           NOT NULL DEFAULT 0,
  deleted          TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_csub_one_active (active_of_customer),
  KEY ix_csub_customer (customer_pkey),
  CONSTRAINT fk_csub_customer FOREIGN KEY (customer_pkey) REFERENCES customers (pkey),
  CONSTRAINT ck_csub_dates CHECK (end_date >= start_date)
) ENGINE=InnoDB;

-- Start/end dates per line, as SandMan subscription_detail (one row per line).
CREATE TABLE IF NOT EXISTS line_subscription (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  customer_pkey    INT           NOT NULL,
  customer_line_pkey INT         NOT NULL,             -- customer_line.pkey (central copy of the line)
  start_date       DATE          NOT NULL,
  end_date         DATE          NOT NULL,
  created_on       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by       VARCHAR(160)  NULL,
  last_updated_on  DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by  VARCHAR(160)  NULL,
  version          INT           NOT NULL DEFAULT 0,
  deleted          TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_lsub_line (customer_line_pkey),
  CONSTRAINT fk_lsub_customer FOREIGN KEY (customer_pkey) REFERENCES customers (pkey),
  CONSTRAINT fk_lsub_line FOREIGN KEY (customer_line_pkey) REFERENCES customer_line (pkey),
  CONSTRAINT ck_lsub_dates CHECK (end_date >= start_date)
) ENGINE=InnoDB;

-- The five modules. All start in Lite, so nothing changes for existing customers until the super admin decides.
INSERT IGNORE INTO orbix_module (code, name, description, is_lite_version, sort_order, created_by) VALUES
  ('twin',  'Digital Twin',    'Live plant drawing (Studio) and Factory View', 1, 1, 'migration'),
  ('maint', 'Maintenance',     'Overview, equipment, PM plans, work orders, asset performance', 1, 2, 'migration'),
  ('data',  'Data Management', 'Tags, plant data, calculated tags, QR stickers, store stock, master data, import/export', 1, 3, 'migration'),
  ('admin', 'Administration',  'Users and alerts, teams and e-mails, engineered alerts, tickets', 1, 4, 'migration'),
  ('trace', 'Traceability',    'Component traceability', 1, 5, 'migration');
