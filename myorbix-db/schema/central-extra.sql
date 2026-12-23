-- =============================================================================
-- MyOrbix central database: tables taken from schema/orbix-schema.sql that the
-- old central design (orbix_dev_central.sql) does not have. Copied word for word.
-- Built after orbix_dev_central.sql when the server creates the central database.
-- =============================================================================

CREATE TABLE IF NOT EXISTS user_session (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token_hash          CHAR(64)        NOT NULL  COMMENT 'SHA-256 of the session cookie',
  user_type           VARCHAR(20)     NOT NULL,
  user_id             BIGINT UNSIGNED NOT NULL  COMMENT 'super_admin.id or customer_user.id',
  customer_id         BIGINT UNSIGNED NULL,
  acting_super_admin_id BIGINT UNSIGNED NULL    COMMENT 'set when a super admin opens a customer''s Orbix as this user',
  ip_address          VARCHAR(45)     NULL,
  user_agent          VARCHAR(500)    NULL,
  created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_seen_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at          DATETIME(3)     NOT NULL,
  ended_at            DATETIME(3)     NULL,
  end_reason          VARCHAR(20)     NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_session_token (token_hash),
  KEY idx_user_session_user (user_type, user_id, ended_at),
  KEY idx_user_session_expires (expires_at),
  CONSTRAINT chk_user_session_type CHECK (user_type IN ('super_admin', 'customer_user')),
  CONSTRAINT chk_user_session_end CHECK (end_reason IS NULL OR end_reason IN ('logout', 'expired', 'revoked', 'disabled'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='One signed-in browser';

CREATE TABLE IF NOT EXISTS user_token (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  purpose        VARCHAR(20)     NOT NULL  COMMENT 'invite: set a password and join · password_reset: "Forgot password"',
  user_type      VARCHAR(20)     NOT NULL,
  user_id        BIGINT UNSIGNED NOT NULL  COMMENT 'super_admin.id or customer_user.id',
  token_hash     CHAR(64)        NOT NULL  COMMENT 'SHA-256 of the link sent by email',
  created_by_type VARCHAR(20)    NULL      COMMENT 'who sent an invite; NULL for password_reset',
  created_by     BIGINT UNSIGNED NULL,
  requested_ip   VARCHAR(45)     NULL,
  created_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at     DATETIME(3)     NOT NULL,
  used_at        DATETIME(3)     NULL,
  revoked_at     DATETIME(3)     NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_token_hash (token_hash),
  KEY idx_user_token_user (user_type, user_id, purpose),
  CONSTRAINT chk_user_token_purpose CHECK (purpose IN ('invite', 'password_reset')),
  CONSTRAINT chk_user_token_type CHECK (user_type IN ('super_admin', 'customer_user')),
  CONSTRAINT chk_user_token_created_by CHECK (created_by_type IS NULL OR created_by_type IN ('super_admin', 'customer_user'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Single-use email links: invitations (the customer''s first admin and the users that admin adds) and password resets';

CREATE TABLE IF NOT EXISTS login_history (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_type         VARCHAR(20)     NOT NULL,
  user_id           BIGINT UNSIGNED NULL      COMMENT 'NULL when the user name was not found',
  customer_id       BIGINT UNSIGNED NULL,
  user_name_entered VARCHAR(255)    NOT NULL,
  result            VARCHAR(30)     NOT NULL,
  session_id        BIGINT UNSIGNED NULL      COMMENT 'user_session.id when the sign-in succeeded',
  ip_address        VARCHAR(45)     NULL,
  country           VARCHAR(80)     NULL      COMMENT 'looked up from the IP address',
  region            VARCHAR(120)    NULL,
  city              VARCHAR(120)    NULL,
  browser           VARCHAR(80)     NULL,
  operating_system  VARCHAR(80)     NULL,
  device_type       VARCHAR(20)     NULL      COMMENT 'desktop, tablet, phone',
  user_agent        VARCHAR(500)    NULL,
  login_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  logout_at         DATETIME(3)     NULL,
  PRIMARY KEY (id),
  KEY idx_login_history_customer_time (customer_id, login_at),
  KEY idx_login_history_user_time (user_type, user_id, login_at),
  KEY idx_login_history_result_time (result, login_at),
  CONSTRAINT chk_login_history_type CHECK (user_type IN ('super_admin', 'customer_user')),
  CONSTRAINT chk_login_history_result CHECK (result IN ('success', 'wrong_password', 'unknown_user', 'locked', 'disabled',
                                                        'customer_suspended', 'subscription_expired'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Every sign-in attempt, successful or not, with where it came from';

CREATE TABLE IF NOT EXISTS module_usage (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  session_id        BIGINT UNSIGNED NOT NULL,
  customer_id       BIGINT UNSIGNED NOT NULL,
  user_id           BIGINT UNSIGNED NOT NULL,
  module_key        VARCHAR(40)     NOT NULL  COMMENT 'module.module_key',
  page_key          VARCHAR(80)     NOT NULL  COMMENT 'e.g. factory-view, work-orders, equipment',
  plant_id          BIGINT UNSIGNED NULL,
  opened_at         DATETIME(3)     NOT NULL,
  closed_at         DATETIME(3)     NULL,
  active_seconds    INT UNSIGNED    NOT NULL DEFAULT 0  COMMENT 'time the page was on screen and in use',
  PRIMARY KEY (id),
  KEY idx_module_usage_customer_time (customer_id, opened_at),
  KEY idx_module_usage_customer_module (customer_id, module_key, opened_at),
  KEY idx_module_usage_user_time (user_id, opened_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='One row per page opened: which module and page, by whom, for how long';

CREATE TABLE IF NOT EXISTS user_activity (
  id                     BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_type              VARCHAR(20)     NOT NULL,
  user_id                BIGINT UNSIGNED NOT NULL  COMMENT 'super_admin.id or customer_user.id',
  customer_id            BIGINT UNSIGNED NULL      COMMENT 'the customer the action was about; NULL = platform-wide',
  session_id             BIGINT UNSIGNED NULL      COMMENT 'user_session.id',
  acting_super_admin_id  BIGINT UNSIGNED NULL      COMMENT 'set when a super admin did it while viewing as a customer user',
  module_key             VARCHAR(40)     NULL      COMMENT 'module.module_key; NULL for super admin and account actions',
  action                 VARCHAR(60)     NOT NULL  COMMENT 'e.g. customer.create, database.create, subscription.save, user.invite, equipment.update, work_order.close, loop.publish',
  entity_type            VARCHAR(40)     NULL      COMMENT 'customer, subscription, user, equipment, work_order, process_loop …',
  entity_id              BIGINT UNSIGNED NULL,
  summary                VARCHAR(500)    NULL      COMMENT 'one line a person can read, e.g. Closed WO-0142 on MX-1',
  changes                JSON            NULL      COMMENT 'fields changed: {"field": [old, new]}',
  ip_address             VARCHAR(45)     NULL,
  created_at             DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_user_activity_customer_time (customer_id, created_at),
  KEY idx_user_activity_user_time (user_type, user_id, created_at),
  KEY idx_user_activity_entity (entity_type, entity_id, created_at),
  KEY idx_user_activity_action_time (action, created_at),
  CONSTRAINT chk_user_activity_type CHECK (user_type IN ('super_admin', 'customer_user'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='What every user did: super admins and customer users. Also the source of each customer''s Audit Log page';

CREATE TABLE IF NOT EXISTS platform_setting (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  setting_key   VARCHAR(80)     NOT NULL,
  setting_value VARCHAR(1000)   NOT NULL,
  value_type    VARCHAR(10)     NOT NULL DEFAULT 'string',
  description   VARCHAR(300)    NULL,
  updated_by    BIGINT UNSIGNED NULL,
  updated_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_platform_setting_key (setting_key),
  CONSTRAINT chk_platform_setting_type CHECK (value_type IN ('string', 'number', 'boolean', 'json'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Platform-wide settings the super admin can change';

INSERT INTO platform_setting (setting_key, setting_value, value_type, description) VALUES
  ('session_hours',              '12', 'number', 'Sign-in lasts this many hours without activity'),
  ('invite_valid_days',          '7',  'number', 'An invitation link works for this many days'),
  ('password_reset_minutes',     '60', 'number', 'A password reset link works for this many minutes'),
  ('password_min_length',        '10', 'number', 'Shortest password allowed'),
  ('max_failed_logins',          '5',  'number', 'Wrong passwords in a row before the account is locked for 15 minutes'),
  ('subscription_warning_days',  '30', 'number', 'Warn the customer this many days before the subscription ends')
ON DUPLICATE KEY UPDATE description = VALUES(description);
