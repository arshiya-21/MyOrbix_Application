-- MyOrbix 23 Dec 2026 · run once in orbix_dev.
-- Invite e-mail links, as SandMan's invite_requested mail: "click here to approve full version / lite version / reject".
-- action_token: SHA-256 (base64url, 43 characters) of the random one-time code in those links; only for invite requests.
-- approved_full: 1 = approved as Full, 0 = approved as Lite, NULL = not approved (or approved in the console).
-- mail_outbox.body_html: the HTML version of a queued e-mail (body stays the plain-text version).
USE orbix_dev;

ALTER TABLE site_request
  ADD COLUMN action_token  CHAR(43)   NULL AFTER status,
  ADD COLUMN approved_full TINYINT(1) NULL AFTER action_token,
  ADD UNIQUE KEY uq_sreq_token (action_token);

ALTER TABLE mail_outbox
  ADD COLUMN body_html MEDIUMTEXT NULL AFTER body;
