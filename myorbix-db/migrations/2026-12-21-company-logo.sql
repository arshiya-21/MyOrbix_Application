-- Customer logo stored in the database, as SandMan customer_info.company_logo (longblob) + logo_file_name.
-- company_logo was VARCHAR(500) and empty for every customer when this ran.
USE orbix_dev;

ALTER TABLE customer_info
  MODIFY COLUMN company_logo LONGBLOB NULL,
  ADD COLUMN logo_file_name    VARCHAR(255) NULL AFTER company_logo,
  ADD COLUMN logo_content_type VARCHAR(40)  NULL AFTER logo_file_name,
  ADD COLUMN logo_updated_on   DATETIME     NULL AFTER logo_content_type;
