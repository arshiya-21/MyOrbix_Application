-- =====================================================================================
-- MyOrbix CENTRAL database (orbix): the super admin side. ONE file for every central table.
-- -------------------------------------------------------------------------------------
-- Change the central database HERE, then start or restart the server: it backs the database up,
-- then makes it the same as this file (tables with their default rows, columns, indexes, keys
-- added or changed; columns and tables no longer here dropped). A RENAME also needs a named
-- update in myorbix-db/lib/schema-updates.js, so the data moves with it. Customer tables are NOT here: they are in
-- schema/customer-schema.sql, one database per customer (<name>_orbix).
--
-- Naming (SandMan style): key pkey (INT), links <table>_pkey, times *_on, created_by /
-- last_updated_by = user name. Routes: /mosa/superadmin -> super_admin_user; /home -> users.
--
-- Sections:
--   1. Super admin, customers, users, roles, lines, modules, subscriptions
--   2. Website requests and e-mail outbox
--   3. Sign-ins, sessions, e-mail links, page use, activity
--   4. Shared libraries: equipment drawings, customer processes, training videos
--   5. Record of database updates (schema_update)
-- Engine: MySQL 8.0.16 or later.
-- =====================================================================================

-- ==== 1-2. Super admin, customers, users, roles, lines, modules, subscriptions; requests and mail ====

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

-- Subscription reminder emails already sent (lib/subscription-alert.js, server/subscription-mail-api.mjs): one row per
-- milestone and end date, so none is sent twice. A renewal changes end_date, so the reminders start again.
CREATE TABLE IF NOT EXISTS subscription_reminder (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  customer_pkey    INT           NOT NULL COMMENT 'customers.pkey',
  kind             VARCHAR(10)   NOT NULL COMMENT 'line = line_subscription, plan = customer_subscription',
  ref_pkey         INT           NOT NULL COMMENT 'line_subscription.pkey or customer_subscription.pkey',
  end_date         DATE          NOT NULL COMMENT 'the end date the reminder was about',
  milestone        SMALLINT      NOT NULL COMMENT 'days left: 30, 15, 7, 3, 1, 0, or -1 = the day after the end',
  sent_to          VARCHAR(1000) NULL     COMMENT 'the addresses it went to',
  created_on       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_subrem (kind, ref_pkey, end_date, milestone),
  KEY ix_subrem_customer (customer_pkey),
  CONSTRAINT fk_subrem_customer FOREIGN KEY (customer_pkey) REFERENCES customers (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Subscription reminder emails already sent';

-- The five modules. All start in Lite, so nothing changes for existing customers until the super admin decides.
INSERT IGNORE INTO orbix_module (code, name, description, is_lite_version, sort_order, created_by) VALUES
  ('twin',  'Digital Twin',    'Live plant drawing (Studio) and Factory View', 1, 1, 'migration'),
  ('maint', 'Maintenance',     'Overview, equipment, PM plans, work orders, asset performance', 1, 2, 'migration'),
  ('data',  'Data Management', 'Tags, plant data, calculated tags, QR stickers, store stock, master data, import/export', 1, 3, 'migration'),
  ('admin', 'Administration',  'Users and alerts, teams and e-mails, engineered alerts, tickets', 1, 4, 'migration'),
  ('trace', 'Traceability',    'Component traceability', 1, 5, 'migration');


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
  meeting_at       DATETIME      NULL,                 -- demo: meeting start (IST), set when the request is Scheduled
  meeting_where    VARCHAR(500)  NULL,                 -- demo: meeting link, or the place for an office / plant visit
  meeting_minutes  SMALLINT      NULL,                 -- demo: meeting length in minutes
  meeting_kind     VARCHAR(20)   NULL,                 -- demo: google_meet | teams | zoom | link | place
  meeting_dial     VARCHAR(200)  NULL,                 -- demo: dial-in numbers and PIN from the pasted invite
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

-- ==== 3. Sign-ins, sessions, e-mail links, page use, activity ====

CREATE TABLE IF NOT EXISTS user_session (
  pkey                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token_hash              CHAR(64)        NOT NULL  COMMENT 'SHA-256 of the session cookie',
  user_type               VARCHAR(20)     NOT NULL,
  user_pkey               INT             NOT NULL  COMMENT 'super_admin_user.pkey or users.pkey',
  customer_pkey           INT             NULL,
  acting_super_admin_pkey INT             NULL      COMMENT 'set when a super admin opens a customer''s Orbix as this user',
  ip_address              VARCHAR(45)     NULL,
  user_agent              VARCHAR(500)    NULL,
  created_on              DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_seen_on            DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_on              DATETIME(3)     NOT NULL,
  ended_on                DATETIME(3)     NULL,
  end_reason              VARCHAR(20)     NULL,
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_user_session_token (token_hash),
  KEY idx_user_session_user (user_type, user_pkey, ended_on),
  KEY idx_user_session_expires (expires_on),
  CONSTRAINT chk_user_session_type CHECK (user_type IN ('super_admin', 'customer_user')),
  CONSTRAINT chk_user_session_end CHECK (end_reason IS NULL OR end_reason IN ('logout', 'expired', 'revoked', 'disabled'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='One signed-in browser';

CREATE TABLE IF NOT EXISTS user_token (
  pkey            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  purpose         VARCHAR(20)     NOT NULL  COMMENT 'invite: set a password and join · password_reset: "Forgot password"',
  user_type       VARCHAR(20)     NOT NULL,
  user_pkey       INT             NOT NULL  COMMENT 'super_admin_user.pkey or users.pkey',
  token_hash      CHAR(64)        NOT NULL  COMMENT 'SHA-256 of the link sent by email',
  created_by_type VARCHAR(20)     NULL      COMMENT 'who sent it: super_admin or customer_user',
  created_by_pkey INT             NULL      COMMENT 'pkey of who sent it',
  requested_ip    VARCHAR(45)     NULL,
  created_on      DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_on      DATETIME(3)     NOT NULL,
  used_on         DATETIME(3)     NULL,
  revoked_on      DATETIME(3)     NULL,
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_user_token_hash (token_hash),
  KEY idx_user_token_user (user_type, user_pkey, purpose),
  CONSTRAINT chk_user_token_purpose CHECK (purpose IN ('invite', 'password_reset')),
  CONSTRAINT chk_user_token_type CHECK (user_type IN ('super_admin', 'customer_user')),
  CONSTRAINT chk_user_token_created_by CHECK (created_by_type IS NULL OR created_by_type IN ('super_admin', 'customer_user'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Single-use email links: invitations (the customer''s first admin and the users that admin adds) and password resets';

CREATE TABLE IF NOT EXISTS login_history (
  pkey              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_type         VARCHAR(20)     NOT NULL,
  user_pkey         INT             NULL      COMMENT 'NULL when the user name was not found',
  customer_pkey     INT             NULL,
  user_name_entered VARCHAR(255)    NOT NULL,
  result            VARCHAR(30)     NOT NULL,
  session_pkey      BIGINT UNSIGNED NULL      COMMENT 'user_session.pkey when the sign-in succeeded',
  ip_address        VARCHAR(45)     NULL,
  country           VARCHAR(80)     NULL      COMMENT 'looked up from the IP address',
  region            VARCHAR(120)    NULL,
  city              VARCHAR(120)    NULL,
  browser           VARCHAR(80)     NULL,
  operating_system  VARCHAR(80)     NULL,
  device_type       VARCHAR(20)     NULL      COMMENT 'desktop, tablet, phone',
  user_agent        VARCHAR(500)    NULL,
  login_on          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  logout_on         DATETIME(3)     NULL,
  PRIMARY KEY (pkey),
  KEY idx_login_history_customer_time (customer_pkey, login_on),
  KEY idx_login_history_user_time (user_type, user_pkey, login_on),
  KEY idx_login_history_result_time (result, login_on),
  KEY idx_login_history_session (session_pkey),
  CONSTRAINT chk_login_history_type CHECK (user_type IN ('super_admin', 'customer_user')),
  CONSTRAINT chk_login_history_result CHECK (result IN ('success', 'wrong_password', 'unknown_user', 'locked', 'disabled',
                                                        'customer_suspended', 'subscription_expired'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Every sign-in attempt, successful or not, with where it came from';

CREATE TABLE IF NOT EXISTS module_usage (
  pkey              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  session_pkey      BIGINT UNSIGNED NOT NULL  COMMENT 'user_session.pkey',
  customer_pkey     INT             NOT NULL,
  user_pkey         INT             NOT NULL,
  module_key        VARCHAR(40)     NOT NULL  COMMENT 'orbix_module.code',
  page_key          VARCHAR(80)     NOT NULL  COMMENT 'e.g. factory-view, work-orders, equipment',
  plant_pkey        BIGINT UNSIGNED NULL      COMMENT 'plant.id in the customer''s database',
  opened_on         DATETIME(3)     NOT NULL,
  closed_on         DATETIME(3)     NULL,
  active_seconds    INT UNSIGNED    NOT NULL DEFAULT 0  COMMENT 'time the page was on screen and in use',
  PRIMARY KEY (pkey),
  KEY idx_module_usage_customer_time (customer_pkey, opened_on),
  KEY idx_module_usage_customer_module (customer_pkey, module_key, opened_on),
  KEY idx_module_usage_user_time (user_pkey, opened_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='One row per page opened: which module and page, by whom, for how long';

CREATE TABLE IF NOT EXISTS user_activity (
  pkey                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_type               VARCHAR(20)     NOT NULL,
  user_pkey               INT             NOT NULL  COMMENT 'super_admin_user.pkey or users.pkey',
  customer_pkey           INT             NULL      COMMENT 'the customer the action was about; NULL = platform-wide',
  session_pkey            BIGINT UNSIGNED NULL      COMMENT 'user_session.pkey',
  acting_super_admin_pkey INT             NULL      COMMENT 'set when a super admin did it while viewing as a customer user',
  module_key              VARCHAR(40)     NULL      COMMENT 'orbix_module.code; NULL for super admin and account actions',
  action                  VARCHAR(60)     NOT NULL  COMMENT 'e.g. customer.create, database.create, subscription.save, user.invite, loop.publish',
  entity_type             VARCHAR(40)     NULL      COMMENT 'customer, subscription, user, data_source, process_loop …',
  entity_pkey             BIGINT UNSIGNED NULL      COMMENT 'key of that entity (central pkey or customer-database id)',
  summary                 VARCHAR(500)    NULL      COMMENT 'one line a person can read, e.g. Closed WO-0142 on MX-1',
  changes                 JSON            NULL      COMMENT 'fields changed: {"field": [old, new]}',
  ip_address              VARCHAR(45)     NULL,
  created_on              DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (pkey),
  KEY idx_user_activity_customer_time (customer_pkey, created_on),
  KEY idx_user_activity_user_time (user_type, user_pkey, created_on),
  KEY idx_user_activity_entity (entity_type, entity_pkey, created_on),
  KEY idx_user_activity_action_time (action, created_on),
  CONSTRAINT chk_user_activity_type CHECK (user_type IN ('super_admin', 'customer_user'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='What every user did: super admins and customer users. Also the source of each customer''s Audit Log page';

-- ==== 4. Shared libraries ====

CREATE TABLE IF NOT EXISTS equipment_symbol (
  symbol_key  VARCHAR(80)  NOT NULL COMMENT 'Digital Twin equipment type, e.g. dl_sand_muller_pan',
  name        VARCHAR(160) NOT NULL,
  category    VARCHAR(80)  NOT NULL DEFAULT '',
  svg         MEDIUMTEXT   NOT NULL COMMENT 'standalone SVG, no scripts',
  processes   VARCHAR(255) NOT NULL DEFAULT '*' COMMENT 'foundry process keys, comma separated; * = every process',
  is_active   TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '0 = hidden from every customer''s Studio library',
  definition  MEDIUMTEXT   NULL COMMENT 'equipment made by the super admin: the Studio designer''s definition (JSON)',
  customers   VARCHAR(2000) NOT NULL DEFAULT '*' COMMENT 'customers.pkey list, comma separated, who are offered it; * = every customer',
  is_deleted  TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '1 = deleted by the super admin (a built-in one keeps its row, so it is not put back at start)',
  created_on  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_updated_on DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  last_updated_by VARCHAR(160) NULL,
  PRIMARY KEY (symbol_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Equipment drawings shared by all customers';

CREATE TABLE IF NOT EXISTS equipment_thumb (
  symbol_key     VARCHAR(80)  NOT NULL COMMENT 'equipment_symbol.symbol_key',
  symbol_version VARCHAR(20)  NOT NULL COMMENT 'equipment_symbol.last_updated_on (ms) of the drawing it was made from',
  png            MEDIUMBLOB   NOT NULL COMMENT 'small still picture (PNG) for lists',
  created_on     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (symbol_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='List pictures of the equipment drawings, made once in the super admin''s browser';

CREATE TABLE IF NOT EXISTS customer_process (
  customer_pkey INT         NOT NULL COMMENT 'customers.pkey',
  process_key   VARCHAR(40) NOT NULL COMMENT 'a FOUNDRY_PROCESSES key',
  created_by    VARCHAR(160) NULL,
  created_on    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (customer_pkey, process_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='The foundry processes a customer runs; none = every process';

CREATE TABLE IF NOT EXISTS foundry_process (
  process_key   VARCHAR(20)  NOT NULL COMMENT 'short key, a-z',
  name          VARCHAR(80)  NOT NULL,
  sort_order    INT          NOT NULL DEFAULT 0,
  is_builtin    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '1 = put in by the server (Foundry Process)',
  created_by    VARCHAR(160) NULL,
  created_on    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (process_key),
  UNIQUE KEY uq_foundry_process_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='The processes equipment is grouped by (Foundry Process)';

CREATE TABLE IF NOT EXISTS process_category (
  category_key  VARCHAR(20)  NOT NULL COMMENT 'short key, a-z; used in equipment_symbol.processes and customer_process',
  process_key   VARCHAR(20)  NOT NULL COMMENT 'foundry_process.process_key',
  name          VARCHAR(80)  NOT NULL,
  sort_order    INT          NOT NULL DEFAULT 0,
  is_builtin    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '1 = one of the eight first categories',
  created_by    VARCHAR(160) NULL,
  created_on    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (category_key),
  UNIQUE KEY uq_process_category_name (process_key, name),
  KEY ix_process_category_process (process_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='The categories of each process (Material Handling, Core Making, …)';

CREATE TABLE IF NOT EXISTS library_section (
  pkey            INT          NOT NULL AUTO_INCREMENT,
  title           VARCHAR(200) NOT NULL,
  sort_order      INT          NOT NULL DEFAULT 0,
  created_on      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      VARCHAR(160) NULL,
  last_updated_on DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Video library sections (super admin)';

CREATE TABLE IF NOT EXISTS library_video (
  pkey            INT          NOT NULL AUTO_INCREMENT,
  section_pkey    INT          NULL,
  title           VARCHAR(200) NOT NULL,
  caption         TEXT         NULL,
  source          ENUM('youtube','file') NOT NULL,
  youtube_id      VARCHAR(11)  NULL COMMENT 'source = youtube: the YouTube video id',
  file_name       VARCHAR(80)  NULL COMMENT 'source = file: the stored file, in the server''s video folder',
  file_type       VARCHAR(40)  NULL,
  file_size       BIGINT       NULL,
  sort_order      INT          NOT NULL DEFAULT 0,
  created_on      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      VARCHAR(160) NULL,
  last_updated_on DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (pkey),
  KEY ix_library_video_section (section_pkey),
  CONSTRAINT fk_library_video_section FOREIGN KEY (section_pkey) REFERENCES library_section (pkey) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Video library videos (super admin)';

-- ==== 5. Record of database updates ====

CREATE TABLE IF NOT EXISTS schema_update (
  pkey        INT          NOT NULL AUTO_INCREMENT,
  name        VARCHAR(120) NOT NULL  COMMENT 'the update''s name in lib/schema-updates.js',
  result      VARCHAR(10)  NOT NULL  COMMENT 'applied = changed by the server; already = the database had it',
  detail      VARCHAR(500) NULL,
  applied_on  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_schema_update_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Database updates the server has applied (lib/schema-updates.js)';
