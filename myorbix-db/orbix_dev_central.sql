-- =====================================================================================
-- MyOrbix central database: orbix_dev
-- -------------------------------------------------------------------------------------
-- Same set-up as the SandMan master database for super admins, customers and users.
-- Tables defined here:
--   super_admin_user, customers, customer_info, users  (same set-up as SandMan)
--   asset  (Digital Loop's equipment catalogue, one for every customer)
-- Each customer's own tables (lines, designs, alerts, maintenance ...) are in
-- customer_orbix_schema.sql, run in <customername>_orbix.
--
-- Each customer has its own database, <customername>_orbix (SandMan: <name>_sandman);
-- the app reaches it through customers.db_properties.
--
-- Routes and sign-in (as SandMan /smsa/home and /home):
--   /mosa/home  super admin sign-in and console -> super_admin_user only
--   /home       customer users sign-in          -> users only
--   Each has its own sign-in handler; sessions are kept in server memory (no tables).
--
-- Permission levels (as SandMan Privilege): SUPER_ADMIN and CUSTOMER_ADMIN.
--   SUPER_ADMIN    MPM software team; edits customer details and configuration.
--   CUSTOMER_ADMIN users.is_admin = 1, exactly one per customer (customers.admin_pkey);
--                  full access inside the application and manages its users' access;
--                  cannot change the customer's details or configuration.
--
-- Every table carries SandMan's BaseEntity columns:
--   pkey (INT), created_on, created_by (user name), last_updated_on, last_updated_by,
--   version, deleted.
--
-- Engine: MySQL 8.0.16 or later. Draft for review, 21 Dec 2026.
-- Not yet run against any server. No accounts or passwords are created by this file.
-- =====================================================================================

CREATE DATABASE IF NOT EXISTS orbix_dev
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE orbix_dev;

-- -------------------------------------------------------------------------------------
-- 1. super_admin_user  (SandMan: super_admin_user) -- MPM software team, /mosa/home
--    Only ONE super admin for all customers: the unique key on single_super_admin
--    refuses a second row that is not deleted. Password = SHA-256 of
--    password{user_name}, as SandMan (ShaPasswordEncoder 256 + user name salt).
-- -------------------------------------------------------------------------------------
CREATE TABLE super_admin_user (
  pkey                   INT           NOT NULL AUTO_INCREMENT,
  user_name              VARCHAR(100)  NOT NULL,
  email_id               VARCHAR(255)  NOT NULL,
  name                   VARCHAR(200)  NULL,
  password               VARCHAR(255)  NOT NULL,       -- hashed by the app, as SandMan
  transactional_password VARCHAR(255)  NULL,           -- asked again for risky actions (e.g. customer deletion)
  payment_password       VARCHAR(255)  NULL,           -- asked again for subscription / payment changes
  created_on             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by             VARCHAR(160)    NULL,
  last_updated_on        DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by        VARCHAR(160)    NULL,
  version                INT           NOT NULL DEFAULT 0,
  deleted                TINYINT(1)    NOT NULL DEFAULT 0,
  single_super_admin     TINYINT AS (IF(deleted = 0, 1, NULL)) STORED,  -- 1 for the live row, NULL once deleted
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_sa_single (single_super_admin),        -- only one super admin
  UNIQUE KEY uq_sa_user_name (user_name),
  UNIQUE KEY uq_sa_email (email_id)
) ENGINE=InnoDB;

-- -------------------------------------------------------------------------------------
-- 2. customers  (SandMan: customers) -- one row per onboarded company
-- -------------------------------------------------------------------------------------
CREATE TABLE customers (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  name             VARCHAR(200)  NOT NULL,             -- company name; its database is <customername>_orbix
  website          VARCHAR(255)  NULL,
  admin_pkey       INT           NULL,               -- the customer's one admin (users.pkey); FK added below
  is_active        TINYINT(1)    NOT NULL DEFAULT 1,
  full_version     TINYINT(1)    NOT NULL DEFAULT 0,   -- 1 = full product, 0 = lite
  weekly_holiday   VARCHAR(10)   NULL,                 -- sunday ... saturday (Holidays page), NULL = none
  db_properties    JSON          NULL,                 -- {"url": ..., "username": ..., "password": ...}, as SandMan
  created_on       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by       VARCHAR(160)    NULL,
  last_updated_on  DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by  VARCHAR(160)    NULL,
  version          INT           NOT NULL DEFAULT 0,
  deleted          TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_customers_name (name)
) ENGINE=InnoDB;

-- -------------------------------------------------------------------------------------
-- 3. customer_info  (SandMan: customer_info) -- address and contact details
-- -------------------------------------------------------------------------------------
CREATE TABLE customer_info (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  customer_pkey    INT           NOT NULL,
  managing_dir     VARCHAR(200)  NULL,
  short_name       VARCHAR(60)   NULL,
  address_1        VARCHAR(255)  NULL,
  address_2        VARCHAR(255)  NULL,
  city             VARCHAR(120)  NULL,
  state            VARCHAR(120)  NULL,
  country          VARCHAR(120)  NULL,
  zip              VARCHAR(20)   NULL,
  email_1          VARCHAR(255)  NULL,
  email_2          VARCHAR(255)  NULL,
  phone_1          VARCHAR(40)   NULL,
  phone_2          VARCHAR(40)   NULL,
  website          VARCHAR(255)  NULL,
  twitter          VARCHAR(255)  NULL,
  linkedin         VARCHAR(255)  NULL,
  timezone         VARCHAR(64)   NULL,
  currency         VARCHAR(10)   NULL,
  company_logo     LONGBLOB      NULL,  -- logo image bytes (SandMan company_logo)
  logo_file_name   VARCHAR(255)  NULL,
  logo_content_type VARCHAR(40)  NULL,  -- image/png, image/jpeg, image/webp, image/svg+xml
  logo_updated_on  DATETIME      NULL,
  latitude         DECIMAL(10,7) NULL,
  longitude        DECIMAL(10,7) NULL,
  created_on       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by       VARCHAR(160)    NULL,
  last_updated_on  DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by  VARCHAR(160)    NULL,
  version          INT           NOT NULL DEFAULT 0,
  deleted          TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_cinfo_customer (customer_pkey),
  CONSTRAINT fk_cinfo_customer FOREIGN KEY (customer_pkey) REFERENCES customers (pkey)
) ENGINE=InnoDB;

-- -------------------------------------------------------------------------------------
-- 4. users  (SandMan: users) -- every customer user, linked by customer_pkey; /home
-- -------------------------------------------------------------------------------------
-- Roles per customer (pages + actions); the Admin role is users.is_admin = 1 and is not stored.
CREATE TABLE customer_role (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  customer_pkey    INT           NOT NULL,
  name             VARCHAR(80)   NOT NULL,
  pages            JSON          NOT NULL,   -- page keys, e.g. ["dash","wos"]
  actions          JSON          NOT NULL,   -- action keys, e.g. ["work","close"]
  created_on       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by       VARCHAR(160)  NULL,
  last_updated_on  DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by  VARCHAR(160)  NULL,
  version          INT           NOT NULL DEFAULT 0,
  deleted          TINYINT(1)    NOT NULL DEFAULT 0,
  -- one live role per name per customer (deleted rows keep their name)
  live_name        VARCHAR(80)   AS (IF(deleted = 0, name, NULL)) STORED,
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_crole_name (customer_pkey, live_name),
  CONSTRAINT fk_crole_customer FOREIGN KEY (customer_pkey) REFERENCES customers (pkey)
) ENGINE=InnoDB;

CREATE TABLE users (
  pkey                     INT           NOT NULL AUTO_INCREMENT,
  customer_pkey            INT           NOT NULL,
  user_name                VARCHAR(100)  NULL,         -- NULL until an invited user chooses it from the e-mail link
  password                 VARCHAR(255)  NULL,         -- hashed by the app, as SandMan; NULL until the user sets it
  first_name               VARCHAR(100)  NOT NULL,
  last_name                VARCHAR(100)  NULL,
  email_id                 VARCHAR(255)  NOT NULL,
  contact_no               VARCHAR(40)   NULL,
  date_of_birth            DATE          NULL,
  designation              VARCHAR(120)  NULL,
  department               VARCHAR(120)  NULL,
  role_pkey                INT           NULL,          -- customer_role; NULL for the admin
  extra_pages              JSON          NULL,          -- pages added for this user only
  removed_pages            JSON          NULL,          -- pages removed for this user only
  activation_token         VARCHAR(255)  NULL,
  is_admin                 TINYINT(1)    NOT NULL DEFAULT 0, -- 1 = CUSTOMER_ADMIN
  enabled                  TINYINT(1)    NOT NULL DEFAULT 0,
  account_non_locked       TINYINT(1)    NOT NULL DEFAULT 1,
  account_non_expired      TINYINT(1)    NOT NULL DEFAULT 1,
  credentials_non_expired  TINYINT(1)    NOT NULL DEFAULT 1,
  last_pwd_changed_on      DATETIME      NULL,
  invalid_attempts         INT           NOT NULL DEFAULT 0,
  last_invalid_date_time   DATETIME      NULL,
  stay_logged_in           TINYINT(1)    NOT NULL DEFAULT 0,
  pwd_reset_required       TINYINT(1)    NOT NULL DEFAULT 0,
  temp_pwd_expiry          DATETIME      NULL,
  created_on               DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by               VARCHAR(160)    NULL,
  last_updated_on          DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by          VARCHAR(160)    NULL,
  version                  INT           NOT NULL DEFAULT 0,
  deleted                  TINYINT(1)    NOT NULL DEFAULT 0,
  -- exactly one admin per customer (agreed rule; SandMan only has customers.admin_pkey)
  admin_of_customer        INT AS (IF(is_admin = 1 AND deleted = 0, customer_pkey, NULL)) STORED,
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_users_user_name (user_name),
  UNIQUE KEY uq_users_email (email_id),
  UNIQUE KEY uq_users_one_admin (admin_of_customer),
  KEY ix_users_customer (customer_pkey),
  CONSTRAINT fk_users_customer FOREIGN KEY (customer_pkey) REFERENCES customers (pkey),
  CONSTRAINT fk_users_role FOREIGN KEY (role_pkey) REFERENCES customer_role (pkey)
) ENGINE=InnoDB;

ALTER TABLE customers
  ADD CONSTRAINT fk_customers_admin FOREIGN KEY (admin_pkey) REFERENCES users (pkey);

-- Central copy of every customer's lines (as SandMan foundry_line, but kept in orbix_dev too):
-- the super admin sees all customers' lines without opening each customer database.
-- line_pkey = <customer db>.foundry_line.pkey. Safe to run again.
CREATE TABLE customer_line (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  customer_pkey    INT           NOT NULL,             -- customers.pkey
  line_pkey        INT           NOT NULL,             -- foundry_line.pkey in the customer's own database
  name             VARCHAR(160)  NOT NULL,
  description      VARCHAR(500)  NULL,
  is_active        TINYINT(1)    NOT NULL DEFAULT 1,
  created_on       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by       VARCHAR(160)  NULL,
  last_updated_on  DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by  VARCHAR(160)  NULL,
  version          INT           NOT NULL DEFAULT 0,
  deleted          TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_cline_line (customer_pkey, line_pkey),
  UNIQUE KEY uq_cline_name (customer_pkey, name),
  CONSTRAINT fk_cline_customer FOREIGN KEY (customer_pkey) REFERENCES customers (pkey)
) ENGINE=InnoDB;



-- The MyOrbix modules. is_lite_version = 1: Lite customers get it (Full customers get every module).
CREATE TABLE orbix_module (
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
CREATE TABLE customer_module (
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
CREATE TABLE customer_subscription (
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
CREATE TABLE line_subscription (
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


-- -------------------------------------------------------------------------------------
-- 5. asset  (from Digital-Loop schema.sql) -- the equipment catalogue: what the SVG API
--    manages and what layout validation accepts as node types. Shared by every
--    customer, so it lives here and not in each customer database.
-- -------------------------------------------------------------------------------------
CREATE TABLE asset (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  uid              VARCHAR(40)   NOT NULL,             -- Digital Loop's own id
  slug             VARCHAR(120)  NOT NULL,
  name             VARCHAR(200)  NOT NULL,
  category         VARCHAR(80)   NOT NULL,
  width            INT           NOT NULL,
  height           INT           NOT NULL,
  bytes            INT           NOT NULL,
  revision         INT           NOT NULL DEFAULT 1,
  builtin          TINYINT(1)    NOT NULL DEFAULT 0,
  created_on       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by       VARCHAR(160)  NULL,                 -- Digital Loop: uploaded_by
  last_updated_on  DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by  VARCHAR(160)  NULL,
  version          INT           NOT NULL DEFAULT 0,
  deleted          TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY asset_uid (uid),
  UNIQUE KEY asset_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---- website requests and mail outbox (2026-12-22, migrations/2026-12-22-site-requests.sql) ----
CREATE TABLE IF NOT EXISTS site_request (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  reference        VARCHAR(40)   NOT NULL,             -- shown to the visitor, e.g. MYO-DEMO-261222-K3QX
  request_type     VARCHAR(10)   NOT NULL,             -- invite | demo | updates
  status           VARCHAR(12)   NOT NULL DEFAULT 'new',
  action_token     CHAR(43)      NULL,                 -- invite only: SHA-256 (base64url) of the one-time code in the e-mail's links
  approved_full    TINYINT(1)    NULL,                 -- invite approved as 1 = Full, 0 = Lite
  first_name       VARCHAR(100)  NULL,                 -- invite: SandMan invite_requests.first_name
  last_name        VARCHAR(100)  NULL,                 -- invite: SandMan last_name
  full_name        VARCHAR(120)  NULL,                 -- demo; invite: first + last
  job_title        VARCHAR(120)  NULL,                 -- invite: SandMan user_designation
  department       VARCHAR(120)  NULL,                 -- invite: SandMan user_department
  source_of_info   VARCHAR(24)   NULL,                 -- invite: INTERNET | EMAIL | SALES_REPRESENTATIVE | OTHER
  email            VARCHAR(255)  NOT NULL,
  phone            VARCHAR(40)   NULL,
  company          VARCHAR(160)  NULL,                 -- invite: SandMan foundry_name
  company_phone    VARCHAR(40)   NULL,                 -- invite: SandMan foundry_contact_no
  website          VARCHAR(255)  NULL,
  industry         VARCHAR(80)   NULL,                 -- SandMan's process category, for every industry
  address_1        VARCHAR(255)  NULL,                 -- invite: SandMan address1
  address_2        VARCHAR(255)  NULL,
  country          VARCHAR(80)   NULL,
  city             VARCHAR(80)   NULL,
  state            VARCHAR(80)   NULL,
  zip              VARCHAR(20)   NULL,
  company_size     VARCHAR(40)   NULL,                 -- invite: MyOrbix's own questions
  plants           VARCHAR(20)   NULL,
  process_type     VARCHAR(20)   NULL,
  current_systems  JSON          NULL,                 -- list, e.g. ["PLC / SCADA","MES"]
  additional_info  VARCHAR(2000) NULL,                 -- invite: SandMan additional_information
  timeline         VARCHAR(40)   NULL,
  personal_invite  TINYINT(1)    NOT NULL DEFAULT 0,   -- invite: SandMan presonal_invite (MPM invites directly; not used yet)
  details          JSON          NULL,                 -- demo: the other answers of the form (checked and trimmed)
  source_page      VARCHAR(255)  NULL,
  source_ip        VARCHAR(64)   NULL,
  consent_on       DATETIME      NULL,
  admin_note       VARCHAR(1000) NULL,
  handled_on       DATETIME      NULL,
  handled_by       VARCHAR(160)  NULL,
  created_on       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by       VARCHAR(160)  NULL,
  last_updated_on  DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by  VARCHAR(160)  NULL,
  version          INT           NOT NULL DEFAULT 0,
  deleted          TINYINT(1)    NOT NULL DEFAULT 0,
  invite_email     VARCHAR(255)  AS (IF(request_type = 'invite' AND deleted = 0, email, NULL)) STORED, -- one invite per e-mail, as SandMan
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_sreq_reference (reference),
  UNIQUE KEY uq_sreq_token (action_token),
  UNIQUE KEY uq_sreq_invite_email (invite_email),
  KEY ix_sreq_type_status (request_type, status, created_on)
) ENGINE=InnoDB;

-- E-mails waiting to be sent. Nothing sends them yet (no mail account set up); they stay 'queued'.
CREATE TABLE IF NOT EXISTS mail_outbox (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  to_email         VARCHAR(255)  NOT NULL,
  subject          VARCHAR(255)  NOT NULL,
  body             TEXT          NOT NULL,
  body_html        MEDIUMTEXT    NULL,                 -- HTML version of the e-mail (invite mails, as SandMan's templates)
  request_pkey     INT           NULL,                 -- site_request.pkey, when the mail is about a request
  status           VARCHAR(10)   NOT NULL DEFAULT 'queued', -- queued | sent | failed
  attempts         INT           NOT NULL DEFAULT 0,
  last_error       VARCHAR(500)  NULL,
  sent_on          DATETIME      NULL,
  created_on       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (pkey),
  KEY ix_outbox_status (status, created_on),
  CONSTRAINT fk_outbox_request FOREIGN KEY (request_pkey) REFERENCES site_request (pkey)
) ENGINE=InnoDB;
