-- MyOrbix 23 Dec 2026 · run once in orbix_dev.
-- Users are invited: the company admin enters name, e-mail, phone, designation, department and role; the person chooses
-- their own user name and password from the e-mail link (orbix_dev.user_token, purpose 'invite', 24 hours, once).
-- Until then user_name and password are NULL, so nobody can sign in as them. user_name stays unique (NULLs allowed).
USE orbix_dev;

ALTER TABLE users
  MODIFY COLUMN user_name VARCHAR(100) NULL COMMENT 'NULL until an invited user chooses it from the e-mail link',
  MODIFY COLUMN password  VARCHAR(255) NULL COMMENT 'hashed as SandMan; NULL until the user sets it';
