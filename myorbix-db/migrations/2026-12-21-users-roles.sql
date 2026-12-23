-- Customer user management (SandMan /customer/admin users + access_control), MyOrbix style:
-- roles per customer (pages + actions) and per-user extra / removed pages.
-- The Admin role is not stored: users.is_admin = 1 is the Admin (all pages of the plan).
USE orbix_dev;

CREATE TABLE IF NOT EXISTS customer_role (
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

ALTER TABLE users
  ADD COLUMN role_pkey     INT  NULL AFTER department,
  ADD COLUMN extra_pages   JSON NULL AFTER role_pkey,
  ADD COLUMN removed_pages JSON NULL AFTER extra_pages,
  ADD CONSTRAINT fk_users_role FOREIGN KEY (role_pkey) REFERENCES customer_role (pkey);
