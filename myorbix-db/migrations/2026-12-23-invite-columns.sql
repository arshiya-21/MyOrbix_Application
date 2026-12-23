-- MyOrbix 23 Dec 2026 · run once in orbix_dev.
-- Invite requests get SandMan's invite_requests columns (entity InviteRequest), kept in site_request:
--   first_name, last_name            SandMan first_name, last_name (full_name stays, = first + last, for the console and e-mails)
--   job_title                        SandMan user_designation (column already there)
--   department                       SandMan user_department
--   source_of_info                   SandMan source_of_info: INTERNET | EMAIL | SALES_REPRESENTATIVE | OTHER
--   phone                            SandMan contact_no (the person's phone, column already there)
--   company / company_phone          SandMan foundry_name / foundry_contact_no
--   address_1, address_2, state, zip SandMan address1, address2, state, zip (city, country already there)
--   industry                         SandMan's process category (sand / metal), for every industry
--   additional_info                  SandMan additional_information ("What would you like MyOrbix to help with?")
--   personal_invite                  SandMan presonal_invite: 1 when MPM invites someone directly (not used yet)
--   approval_status, full_version, uu_id: already covered by status, approved_full and action_token.
-- MyOrbix's own invite questions move out of `details` into columns: company_size, plants, process_type, current_systems, timeline.
-- One invite request per e-mail address, as SandMan's unique email_id: invite_email is worked out by the database.
USE orbix_dev;

ALTER TABLE site_request
  ADD COLUMN first_name      VARCHAR(100)  NULL AFTER approved_full,
  ADD COLUMN last_name       VARCHAR(100)  NULL AFTER first_name,
  ADD COLUMN department      VARCHAR(120)  NULL AFTER job_title,
  ADD COLUMN source_of_info  VARCHAR(24)   NULL AFTER department,
  ADD COLUMN company_phone   VARCHAR(40)   NULL AFTER company,
  ADD COLUMN address_1       VARCHAR(255)  NULL AFTER industry,
  ADD COLUMN address_2       VARCHAR(255)  NULL AFTER address_1,
  ADD COLUMN state           VARCHAR(80)   NULL AFTER city,
  ADD COLUMN zip             VARCHAR(20)   NULL AFTER state,
  ADD COLUMN company_size    VARCHAR(40)   NULL AFTER zip,
  ADD COLUMN plants          VARCHAR(20)   NULL AFTER company_size,
  ADD COLUMN process_type    VARCHAR(20)   NULL AFTER plants,
  ADD COLUMN current_systems JSON          NULL AFTER process_type,
  ADD COLUMN additional_info VARCHAR(2000) NULL AFTER current_systems,
  ADD COLUMN timeline        VARCHAR(40)   NULL AFTER additional_info,
  ADD COLUMN personal_invite TINYINT(1)    NOT NULL DEFAULT 0 AFTER timeline;

-- invites already saved: answers out of `details` into the new columns
UPDATE site_request
   SET first_name      = SUBSTRING_INDEX(full_name, ' ', 1),
       last_name       = NULLIF(TRIM(SUBSTRING(full_name, CHAR_LENGTH(SUBSTRING_INDEX(full_name, ' ', 1)) + 1)), ''),
       company_size    = JSON_UNQUOTE(JSON_EXTRACT(details, '$.companySize')),
       plants          = JSON_UNQUOTE(JSON_EXTRACT(details, '$.plants')),
       process_type    = JSON_UNQUOTE(JSON_EXTRACT(details, '$.processType')),
       current_systems = JSON_EXTRACT(details, '$.currentSystems'),
       additional_info = JSON_UNQUOTE(JSON_EXTRACT(details, '$.goals')),
       timeline        = JSON_UNQUOTE(JSON_EXTRACT(details, '$.timeline')),
       details         = NULL
 WHERE request_type = 'invite';

ALTER TABLE site_request
  ADD COLUMN invite_email VARCHAR(255) AS (IF(request_type = 'invite' AND deleted = 0, email, NULL)) STORED,
  ADD UNIQUE KEY uq_sreq_invite_email (invite_email);
