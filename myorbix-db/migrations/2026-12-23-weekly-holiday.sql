-- MyOrbix 23 Dec 2026 · run once in orbix_dev.
-- The customer's weekly holiday (sunday ... saturday), as SandMan customers.weekly_holiday. NULL = none.
USE orbix_dev;

ALTER TABLE customers
  ADD COLUMN weekly_holiday VARCHAR(10) NULL AFTER full_version;
