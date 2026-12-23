-- MyOrbix 23 Dec 2026 · run in EACH customer database (<name>_orbix), not in orbix_dev.
-- Holidays, as SandMan's holidays table: one row per date, for every line (foundry_line_pkey NULL) or one line,
-- for all shifts ('All') or some (comma list), optionally "Holiday but worked".
-- Apply to every customer database with: node tools/migrate-customer-dbs.js migrations/2026-12-23-holidays.sql holiday.holiday_date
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
