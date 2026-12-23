-- Requests sent from the public website (request.html: invite and demo; landing/about footer: updates),
-- and the e-mails MyOrbix should send about them. SandMan keeps invites in invite_requests and only
-- e-mails demo requests; here every request is kept, so nothing is lost if an e-mail fails.
-- Safe to run again.
CREATE TABLE IF NOT EXISTS site_request (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  reference        VARCHAR(40)   NOT NULL,             -- shown to the visitor, e.g. MYO-DEMO-261222-K3QX
  request_type     VARCHAR(10)   NOT NULL,             -- invite | demo | updates
  status           VARCHAR(12)   NOT NULL DEFAULT 'new',
  full_name        VARCHAR(120)  NULL,
  job_title        VARCHAR(120)  NULL,
  email            VARCHAR(255)  NOT NULL,
  phone            VARCHAR(40)   NULL,
  company          VARCHAR(160)  NULL,
  website          VARCHAR(255)  NULL,
  industry         VARCHAR(80)   NULL,
  country          VARCHAR(80)   NULL,
  city             VARCHAR(80)   NULL,
  details          JSON          NULL,                 -- the other answers of the form (checked and trimmed)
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
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_sreq_reference (reference),
  KEY ix_sreq_type_status (request_type, status, created_on)
) ENGINE=InnoDB;

-- E-mails waiting to be sent. Nothing sends them yet (no mail account set up); they stay 'queued'.
CREATE TABLE IF NOT EXISTS mail_outbox (
  pkey             INT           NOT NULL AUTO_INCREMENT,
  to_email         VARCHAR(255)  NOT NULL,
  subject          VARCHAR(255)  NOT NULL,
  body             TEXT          NOT NULL,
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
