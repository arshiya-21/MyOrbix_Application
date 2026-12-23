-- Central copy of every customer's lines (as SandMan foundry_line, but kept in orbix_dev too):
-- the super admin sees all customers' lines without opening each customer database.
-- line_pkey = <customer db>.foundry_line.pkey. Safe to run again.
CREATE TABLE IF NOT EXISTS customer_line (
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
