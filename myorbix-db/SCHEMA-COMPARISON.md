# New Schema vs Current Code - Comparison and Plan

Date: 23 Dec 2026. New schema: `schema/orbix-schema.sql` (17 tables) and `schema/customer-schema.sql` (56 tables), both now built in `orbix_dev`.
Old design: `orbix_dev_central.sql` (13 tables) and `customer_orbix_schema.sql` (34 tables).

Nothing in this document has been built yet. Decisions 1, 2, 5, 6 and 11 are decided; the others wait for your review.

## 1. Scope: What The Code Really Uses

Of the 47 old tables, the server and its libraries use **19**. The other 28 (maintenance, SOP, alerts, KPI, traceability, QR cards) are not read by the server at all: those pages keep their data in the browser or in the separate Digital Loop backend. So moving the code means changing these 19 tables' code, in about 20 files.

| Old table | Used by | New table |
|---|---|---|
| super_admin_user | auth.js, super-admin.js | super_admin |
| customers + customer_info | 20 files (customers.js, auth.js, company.js, logo.js, onboard.js, plans.js, mosa-api, console …) | customer_info (one table) |
| users | auth.js, team.js, customers.js, dashboard.js, access.mjs, admin-api, mosa-api, server | customer_user |
| customer_role | team.js | role + role_access |
| orbix_module, customer_module | plans.js | module, customer_module |
| customer_subscription | plans.js, dashboard.js, mosa-api | subscription |
| line_subscription | plans.js | (none) - Decision 9 |
| customer_line (central copy), foundry_line (customer DB) | customers.js, loops.js, plans.js, dashboard.js, onboard.js | customer_line (central copy, added) + plant + production_line (customer DB) |
| site_request | requests.js, invite-mail.js | access_request |
| mail_outbox | mailer.js, requests.js, invite-mail.js, server | email_outbox |
| holiday, customers.weekly_holiday | holidays.js, admin-api | no_production_day (+ app_setting) |
| db_connection, table_filter | connections.js, dashboard.js | data_source, data_source_table |
| design, design_version | loops.js, dashboard.js | process_loop, process_loop_version |
| audit_log | connections.js | user_activity (central) |
| tag_reading | dashboard.js | tag_last_value |
| alert_ticket | dashboard.js | alert_ticket |

## 2. Changes For Every Table (Mechanical, No Decision Needed)

- Keys: `pkey INT` and `uid` become `id BIGINT UNSIGNED`; `customer_pkey` becomes `customer_id`; foreign keys follow the new `fk_` names.
- Audit columns: `created_on / last_updated_on / last_updated_by / version` become `created_at / updated_at / updated_by` (DATETIME(3), UTC).
- Soft delete: the old `deleted` flag is replaced by `status` (customer: archived, user: disabled). Deleted rows are no longer kept with a flag.
- Customer database name: `<code>_orbix` from `customer_info.code`, not from the name.
- Lines and designs no longer carry `customer_pkey`: each customer database holds only that customer's data.
- Tests: every test that names an old table or column is rewritten with the code.

## 3. Decisions Needed

Each decision lists the gap, the choice I recommend, and what changes in the schema if you agree.

### Decision 1 - Password Hash (Already Decided)
Keep SandMan's hash (SHA-256 of `password{username}`). Schema change: only the comments on `super_admin.password_hash` and `customer_user.password_hash` ("bcrypt" becomes "SandMan SHA-256"). `confirm_password_hash` takes the old `transactional_password`.

### Decision 2 - One Super Admin Or Several (Decided: Only One, As SandMan)
Old: exactly one super admin (SandMan; a unique key refuses a second). New: any number of MPM staff.
**Decided: only one, as SandMan.** Schema change: add the old rule to `super_admin`: a generated column `single_super_admin` (1 while the row is active) with a unique key, so a second super admin is refused.

### Decision 3 - Sign In With User Name Or E-mail
Old: user name or e-mail (SandMan). New comment says e-mail only.
**Recommend: keep both.** No schema change (both columns are unique already); comment updated.

### Decision 4 - Full And Lite
Old: `customers.full_version` and `orbix_module.is_lite_version`; the invite e-mail links approve "Full" or "Lite". New: no Full / Lite; `customer_module` rows alone say what is on.
**Recommend: add `customer_info.edition` ('full', 'lite') and `module.in_lite` (1 = part of Lite).** Choosing an edition switches the matching `customer_module` rows on; single modules can still be changed by hand.

### Decision 5 - Extra Or Removed Pages For One User (Decided: Keep)
Old: `users.extra_pages` / `removed_pages` give one person more or fewer pages than their role. New: role only.
**Decided: keep it.** Schema change: add table `user_access` (user_id, access_type, access_key, is_granted) so the User Management screen keeps working as today.

### Decision 6 - Forgot Password (Decided: Single-Use Link)
Old (SandMan): a temporary password is e-mailed; it must be changed at next sign-in. New: a single-use link (`user_token`, 60 minutes).
**Decided: the link** (no password ever sent by e-mail). `customer_user.must_change_password` keeps "change at next sign-in" for passwords set by an admin. No schema change.

### Decision 7 - Where Sign-ins Are Kept
Old: in server memory (a restart signs everyone out). New: `user_session` table, plus `login_history`.
**Recommend: use the tables** (sign-ins survive a restart; the super admin sees every sign-in with time, device and place). No schema change.

### Decision 8 - Website Request Fields
Old `site_request` has the SandMan invite form as columns (first / last name, department, heard about us, company phone, website, address 1 and 2, state, PIN / ZIP, company size, plants, process type, current systems, help wanted, start time, personal invite), plus the approve / reject link token, the Full / Lite answer, and one invite per e-mail. New `access_request` has full_name and a `form_data` JSON for the rest, and none of the link or one-per-e-mail parts.
**Recommend: add the SandMan columns to `access_request`**, plus `action_token`, `approved_edition`, `source_page`, and the generated `invite_email` with a unique key (one invite per e-mail, as you chose earlier). `form_data` stays for anything else.

### Decision 9 - Subscription Per Line
Old: `line_subscription` gives each line its own start and end date. New: one subscription per customer with `max_lines`.
**Recommend: drop per-line dates**; a line is either active or not (`production_line.is_active`), and the customer's subscription covers all its lines up to `max_lines`. If lines must expire on their own dates, I add `production_line.valid_until` instead.

### Decision 10 - Plants
New: every line belongs to a plant; the super admin console today adds lines only.
**Recommend: each new customer gets one plant automatically (named after the customer); the console adds lines to it, and plants can be added later.** No schema change.

### Decision 11 - Super Admin View Of Lines (Decided: Central Copy, As SandMan)
SandMan keeps `foundry_line` in the master database (read by the super admin dashboard) and in each customer database (used by the app); nothing copies between them automatically. New schema: lines only in each customer database.
**Decided: the SandMan way.** Schema change: add central table `customer_line` (customer_id, line_id = production_line.id in the customer database, name, is_active, created/updated columns, unique per customer and line). The console writes both copies when it adds, renames or switches off a line, as today; the console dashboard reads the central copy.

### Decision 12 - Customer Logo
Old: the logo picture is stored in the database. New: `logo_path`, a file on disk.
**Recommend: keep it in the database**: add `logo_data MEDIUMBLOB`, `logo_content_type`, `logo_updated_at` to `customer_info` (the logo then moves with a database backup, and no upload folder is needed on the server).

### Decision 13 - Company Information Fields
The Company Information page edits fields the new `customer_info` does not have: short name, second e-mail, second phone, Twitter, LinkedIn.
**Recommend: add `short_name`, `email_2`, `phone_2`, `twitter_url`, `linkedin_url`.** (Latitude / longitude are not shown anywhere: dropped.)

### Decision 14 - Holidays
Old: company holidays per line with the shift(s) and "holiday but worked", and one weekly off day per customer. New `no_production_day`: per plant and area, with a reason; no shift, no "worked", no weekly off.
**Recommend: add `line_id`, `shifts` (JSON) and `is_worked` to `no_production_day`, and keep the weekly off day in `app_setting` (`weekly_holiday`).**

### Decision 15 - Saved Passwords Of Databases
New schema says customer database passwords (`customer_info.db_properties`) and plant database passwords and SSH keys (`data_source`) are encrypted (AES-256-GCM, key `ORBIX_SECRET_KEY`). Today they are plain text (allowed only for the local demo).
**Recommend: encrypt now**; the key goes in `orbix.properties` as `orbix.secret.key`, and the server refuses to start without it. No schema change.

### Decision 16 - E-mails
Old `mail_outbox` stores each e-mail ready to send (subject, text, HTML) and the request it belongs to. New `email_outbox` stores a template name and its data, to be filled in when sent.
**Recommend: add `body_text`, `body_html` and `access_request_id` to `email_outbox`** and keep writing finished e-mails (the current mail code and the approve / reject e-mails keep working unchanged). `template_key` names the kind of e-mail.

### Decision 17 - Unused Old Tables
`asset` (central equipment picture list) is not used by any code: dropped. The 28 page tables in section 1 are covered by the new customer tables when those pages move to the server (a later step, not part of this one).

## 4. Order Of Work (After Your Answers)

1. Apply the agreed schema changes to `schema/*.sql` as numbered additions, rebuild `orbix_dev`, and check it.
2. Super admin sign-in, `tools/create-super-admin.js`, sessions and sign-in history.
3. Customers, Full / Lite and modules, subscription, customer database creation (customer-schema.sql), plant and lines.
4. Users, roles and access, User Management, forgot password.
5. Website requests, approve / reject links, e-mails.
6. Company information and logo, holidays, plant database connections, process loops, console dashboard.
7. Tests rewritten for each step; full browser check of sign-in, console, forms and e-mail; README and DB design page updated.

Old files kept until the end for reference: `orbix_dev_central.sql`, `customer_orbix_schema.sql`, `migrations/`.
