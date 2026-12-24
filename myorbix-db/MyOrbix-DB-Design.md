# MyOrbix Database Design

Updated 23 Dec 2026. Checked against the live local databases on that date: `orbix_dev` has 13 tables, and each customer database (`demo_orbix`, `mpm_orbix`) has 34.

The super admin, customer and user tables follow the SandMan master application, renamed for MyOrbix:

| SandMan | MyOrbix |
|---|---|
| `sandman_dev` | `orbix_dev` |
| `<name>_sandman` | `<customername>_orbix` |
| `/smsa` | `/mosa` |

Central tables are defined in `schema/central-extra.sql`; each customer's own tables in `schema/customer-schema.sql`. The server keeps every database the same as its file (section 8).

The flowcharts are written in Mermaid. They display on GitHub, and in VS Code with a Mermaid preview extension.

---

## 1. The Whole Picture

```mermaid
flowchart LR
  subgraph People
    V[Website visitor]
    U[Customer user]
    SA[Super admin<br/>MPM team]
  end
  subgraph Server[MyOrbix server - Node.js]
    WEB[Website pages<br/>/ , about, request]
    APP[App<br/>/home -> /user/dashboard]
    CON[Console<br/>/mosa/home -> /mosa/admin/...]
  end
  subgraph Central[orbix_dev - central database]
    CT[customers, users, lines,<br/>plans, roles, requests]
  end
  subgraph PerCustomer[One database per customer]
    D1[(demo_orbix)]
    D2[(mpm_orbix)]
  end
  P[(Plant databases<br/>SCADA / MES / LIMS)]

  V --> WEB --> CT
  U --> APP --> CT
  SA --> CON --> CT
  CT -- customers.db_properties --> D1
  CT -- customers.db_properties --> D2
  D1 -- db_connection --> P
```

- **One central database, `orbix_dev`.** It holds:
  - the super admin
  - every customer, their lines, plans and modules
  - every customer user and their roles
  - website requests
- **One database per customer**, named `<customername>_orbix`. It holds that customer's plant data: designs (loops), readings, alerts, tickets, maintenance and traceability.
  - The server finds this database through `customers.db_properties` (`{url, username, password}`), as SandMan does.
- **Plant databases are the customer's own.** MyOrbix only reads them, through the connections saved in the customer's `db_connection` table.

---

## 2. Addresses and Sign-In

| Address | Who | Checked against |
|---|---|---|
| `/` | Anyone | Public landing page |
| `/home` | Customer users sign in, as SandMan `/home` | `orbix_dev.users` |
| `/user/dashboard` | After sign-in: Digital Twin › Factory View | User session |
| `/mosa/home` | Super admin signs in, as SandMan `/smsa/home` | `orbix_dev.super_admin_user` |
| `/mosa/admin/dashboard`, `/customers`, `/customers/<pkey>`, `/requests`, `/lite_modules` | Super admin console screens | Super admin session |

- **Sessions are kept in the server's memory.** There are no session tables.
- **Customer users** get the `orbix_sid` cookie. It expires after 8 hours idle, or after 30 days with "Keep me signed in".
- **The super admin** gets the `JSESSIONID` cookie (as SandMan). It expires after 59 minutes idle.

### Customer Sign-In Flow

```mermaid
flowchart TD
  A[User opens /home and enters<br/>user name + password] --> B0{users row found?}
  B0 -- No --> X[Refused]
  B0 -- Yes --> C{account_non_locked = 0?}
  C -- Yes, locked --> X
  C -- No --> B{password matches?}
  B -- No --> B1[invalid_attempts + 1<br/>5 wrong -> account_non_locked = 0] --> X
  B -- Yes --> D{customers.is_active = 1?}
  D -- No --> X
  D -- Yes --> E{users.enabled = 1?}
  E -- No --> X
  E -- Yes --> F{customer database answers?<br/>via db_properties}
  F -- No --> X
  F -- Yes --> G[invalid_attempts = 0<br/>session created]
  G --> H{pwd_reset_required = 1?}
  H -- Yes --> I[/change-password/]
  H -- No --> J[/user/dashboard<br/>Digital Twin › Factory View/]
```

---

## 3. Permission Levels

| | Super admin | Customer admin | Customer user |
|---|---|---|---|
| Who | MPM team; **one for all customers**, as SandMan | Exactly one per customer | Everyone else at the customer |
| Stored in | `super_admin_user` | `users` with `is_admin = 1`, pointed to by `customers.admin_pkey` | `users` with `role_pkey` |
| Signs in at | `/mosa/home` | `/home` | `/home` |
| Customers, databases, lines, plans, modules | **Manages** | Cannot change | Cannot change |
| Its own company's users and roles | | **Manages** | |
| Pages inside the app | | All of the plan's modules | Pages of its role, plus or minus `extra_pages` / `removed_pages` |

The database enforces both "only one" rules with generated columns and unique keys:
- `super_admin_user.single_super_admin` allows only one super admin.
- `users.admin_of_customer` allows only one admin per customer.

---

## 4. Central Database `orbix_dev`

| Table | SandMan equivalent | What it holds |
|---|---|---|
| `super_admin_user` | `super_admin_user` | The one super admin: user name, e-mail, name, password hash, transactional and payment passwords |
| `customers` | `customers` | Company name, website, `admin_pkey`, `is_active`, `full_version` (1 = Full, 0 = Lite), `db_properties`, `weekly_holiday`. The demo customer "MPM Demo" keeps its plant data in `orbix_dev` itself (the 34 customer tables are created there too; its data is loaded by hand) |
| `customer_info` | `customer_info` | Address, phones, e-mails, timezone, currency, location, **company logo** (bytes + type) |
| `customer_line` | `foundry_line` (central copy) | Every customer's lines. `line_pkey` = `foundry_line.pkey` in the customer's own database, so the super admin sees all lines without opening each database |
| `customer_role` | - | Roles per customer: `pages` and `actions` (JSON). The Admin role is `users.is_admin` and is not stored |
| `users` | `users` | Every customer user: customer, user name, password hash, name, e-mail, role, per-user page changes, lock-out and password-reset fields |
| `orbix_module` | SandMan LITE modules | The 5 modules: `twin` Digital Twin, `maint` Maintenance, `data` Data Management, `admin` Administration, `trace` Traceability. `is_lite_version` = included in Lite |
| `customer_module` | Tab settings | Per-customer switch for one module (on or off). With no row, the Lite/Full rule applies |
| `customer_subscription` | `customer_subscription` | Plan, start and end dates, payments, balance. History is kept; at most one is active per customer |
| `line_subscription` | `subscription_detail` | Start and end dates for one line |
| `site_request` | `invite_requests` | Website requests: invite, demo, updates. Reference, status, admin note. Invites carry SandMan's `invite_requests` columns (`first_name`, `last_name`, `job_title` = designation, `department`, `source_of_info`, `company_phone`, `address_1`, `address_2`, `city`, `state`, `zip`, `country`, `additional_info`, `personal_invite`) plus `company_size`, `plants`, `process_type`, `current_systems`, `timeline`; one invite per e-mail (`invite_email`, 23 Dec, migrations/2026-12-23-invite-columns.sql). Demo answers in `details` (JSON). `action_token` (SHA-256 of the e-mail link code), `approved_full` (Full / Lite) |
| `mail_outbox` | - | Every e-mail: to, subject, text and HTML body; `queued`, `sending`, `sent` or `failed`, with tries and last error |
| `user_session` | - | One signed-in browser (only the SHA-256 of the cookie), how and when it ended |
| `user_token` | - | Single-use e-mail links: invitations and password resets |
| `login_history` | `audit_login` | Every sign-in attempt, with result, IP and browser |
| `module_usage` | `audit_pages` | Every page opened: module, page, user, time |
| `user_activity` | - | Changes made by customer admins and the super admin (the Audit Log) |
| `equipment_symbol` | Digital Loop `asset` | The equipment drawings every customer's Studio offers, with their foundry processes (created by the server) |
| `customer_process` | - | The foundry processes a customer runs (filters the Studio library) |
| `library_section`, `library_video` | mpulse Library | Training videos every customer sees in Administration › Library (YouTube link or uploaded file) |

All central tables use the same naming: key `pkey`, links `<table>_pkey`, times `*_on`. Customer databases use their own rule: key `id`, links `<table>_id`, times `*_at`. No customer table is kept in the central database.

### How the Central Tables Link

```mermaid
erDiagram
  customers ||--|| customer_info : "has"
  customers ||--o{ users : "employs"
  customers |o--|| users : "admin_pkey (one admin)"
  customers ||--o{ customer_role : "defines"
  customer_role |o--o{ users : "role_pkey"
  customers ||--o{ customer_line : "runs"
  customers ||--o{ customer_subscription : "pays for (one active)"
  customer_line ||--o| line_subscription : "own dates"
  customers ||--o{ customer_module : "switches"
  orbix_module ||--o{ customer_module : "is switched"
  site_request ||--o{ mail_outbox : "notifies"
```

`super_admin_user`, `equipment_symbol` and the video library stand alone; sessions, sign-ins, page use and activity point at `users` / `super_admin_user` through `user_type` + `user_pkey`.

### Which Modules a Customer Gets

```mermaid
flowchart TD
  M[A module, e.g. maint] --> O{customer_module row<br/>for this customer?}
  O -- "Yes, is_enabled = 1" --> ON[On]
  O -- "Yes, is_enabled = 0" --> OFF[Off]
  O -- No --> F{customers.full_version = 1?}
  F -- Yes --> ON
  F -- No --> L{orbix_module.is_lite_version = 1?}
  L -- Yes --> ON
  L -- No --> OFF
  ON --> R{Signed-in user}
  R -- Customer admin --> P1[Sees the module]
  R -- Other user --> P2[Sees only the pages<br/>of its role +/- own changes]
```

### Subscriptions

- **Expiry only warns; it never blocks** (as SandMan). From 30 days before the end date, users see a notice, and the side panel ring turns amber.
- **A line may have its own dates** (`line_subscription`). The side panel then shows one ring per line, as SandMan's licence rings.

---

## 5. Website Requests

```mermaid
flowchart LR
  V[Visitor fills request.html<br/>or Book a demo / updates<br/>+ I'm not a robot] --> API[POST /api/requests<br/>same site only, 5 per 10 min,<br/>spam trap, reCAPTCHA]
  API --> SR[(site_request<br/>status = new<br/>reference MYO-...)]
  API --> MO[(mail_outbox<br/>status = queued)]
  MO --> SEND[Mail sender<br/>every 30 s] --> INBOX[Admin inbox]
  INBOX -- invite --> LINK["Link: approve full,<br/>approve lite or reject"]
  LINK --> SR
  SR --> CON[Console › Requests]
  CON --> ST{Super admin sets status}
  ST -- invite --> I[contacted -> approved / rejected]
  ST -- demo --> D[contacted -> scheduled -> done / closed]
  ST -- updates --> U[done]
  I -- approved --> NC[Create customer<br/>from this request]
```

- **Approved and rejected are final.** They cannot be changed afterwards.
- **Invite e-mail links, as SandMan.** The admin e-mail says "Dear Admin, <Company> has requested for using MyOrbix application. Kindly click here to approve full version or click here to approve lite version or click here to reject.", plus the reference. Links `/api/invite/<code>/approve_full | approve_lite | reject` need no sign-in. The code is 43 random characters and works once; only its SHA-256 is stored (`site_request.action_token`). Opening a link shows a page that sends the action, so mail scanners change nothing. Approve saves `approved_full` (1 Full, 0 Lite) and queues an e-mail to the person; reject queues "Your account cannot be activated". The super admin still creates the customer.
- **Sending.** `lib/mailer.js` checks `mail_outbox` every 30 seconds and sends one at a time (`queued` -> `sending` -> `sent`); after 5 failed tries an e-mail is `failed` with the error in `last_error`. Mail account: `orbix.mail.*` in `config/orbix.properties` (temporary Gmail account). Admin e-mails go to `MYORBIX_ADMIN_MAIL`; links use `MYORBIX_PUBLIC_URL` (until set: `http://localhost:8000`).
- **reCAPTCHA.** The invite / demo forms and the updates box carry Google's "I'm not a robot" box; the server checks it with Google before saving. Keys: `orbix.recaptcha.*` in `config/orbix.properties` (Google test keys for now).

---

## 6. Each Customer's Own Database `<customername>_orbix`

Created by the super admin from the console, or with `tools/onboard-customer.js`. Its tables are in `schema/customer-schema.sql`.

| Group | Tables |
|---|---|
| Lines | `foundry_line` |
| Designs (loops) | `design`, `design_version`, `design_tag`, `equipment_card`, `category_card` |
| Plant data | `db_connection`, `tag_reading` |
| Alerts and tickets | `alarm_event`, `alert_event`, `alert_day`, `alert_counter`, `alert_mail`, `alert_ticket` |
| Procedures | `sop`, `sop_step`, `sop_reaction`, `sop_file` |
| Maintenance | `maint_head`, `maint_equipment`, `maint_plan`, `maint_work_order`, `maint_stock`, `maint_store`, `maint_role`, `maint_member`, `maint_setting`, `maint_file` |
| Traceability | `trace_config`, `trace_booking_cache` |
| Calendar | `holiday` |
| Other | `audit_log`, `table_filter`, `kpi_doc` |

### Rules on Every Table

- **SandMan columns** (its `BaseEntity`): `pkey` INT primary key, plus `created_on`, `created_by`, `last_updated_on`, `last_updated_by`, `version` and `deleted`.
- **`customer_pkey`** = `orbix_dev.customers.pkey`. Because it points into another database, the server keeps this link; MySQL cannot enforce it.
- **`foundry_line_pkey`** is a real foreign key to `foundry_line`.
  - It is optional only on `audit_log`, `table_filter`, `kpi_doc` and `db_connection`, which can hold company-wide rows.
- **`uid`** keeps Digital Loop's own text id (`dsg_…`, `ver_…`), so the studio, QR stickers and tickets keep working.

### One Loop Per Process Per Line

```mermaid
erDiagram
  foundry_line ||--o{ design : "one per process (sand, melting, ...)"
  design ||--o{ design_version : "published versions"
  design ||--o{ design_tag : "tags"
  design ||--o{ tag_reading : "latest value per tag"
  design ||--o{ alert_ticket : "tickets"
  design ||--o{ maint_work_order : "work orders"
  design ||--o{ maint_equipment : "equipment"
  design ||--o| trace_config : "traceability set-up"
  foundry_line ||--o{ db_connection : "plant connections"
```

- **`design` holds one live loop per process per line.** The unique key `(customer_pkey, foundry_line_pkey, live_process)` enforces this.
- **Autosave** writes the working copy to `design.draft_layout`.
- **Publish** writes a fixed `design_version` and points `design.published_version_pkey` at it.

### How Plant Data Moves

```mermaid
flowchart LR
  P[(Plant database)] -- "db_connection<br/>host, port, login, optional SSH tunnel" --> R[Server reads tags]
  R --> T[(tag_reading<br/>latest value + read_at)]
  T --> A{Alert rules<br/>in the loop}
  A -- raised --> E[(alarm_event / alert_event)]
  E --> K[(alert_ticket)]
  T --> S[Studio and Factory View<br/>show live values]
  T --> DB[Super admin dashboard<br/>Live / Today / Stopped per line]
```

The super admin dashboard counts a line as **Live** if it has a reading in the last 15 minutes. It reads `tag_reading`, `db_connection`, `design_version` and `alert_ticket` in each customer database, with a 4-second limit per database.

---

## 7. Adding a New Customer

```mermaid
flowchart TD
  A[Super admin: Add customer<br/>name, database name, first line, Lite/Full] --> B[orbix_dev.customers + customer_info]
  B --> C[CREATE DATABASE name_orbix<br/>load schema/customer-schema.sql]
  C --> D[foundry_line in the new database<br/>+ customer_line copy in orbix_dev]
  D --> E[Save customers.db_properties<br/>url, username, password]
  E --> F[Create the customer admin<br/>users.is_admin = 1, customers.admin_pkey]
  F --> G[Optional: subscription, line dates,<br/>module switches, logo]
  G --> H[Customer admin signs in at /home<br/>and adds the company's users and roles]
```

- **Command line:** `node tools/onboard-customer.js --name "MPM Demo" --db demo_orbix --line "Line 1"`.
- **Safe to run again:** each step reuses what already exists. `--dry-run` only shows the plan.
- **Settings:** `config/orbix-context.xml` and `config/orbix.properties` (SandMan: `appContext.xml` and `sandman.properties`). The properties file also holds the mail account (`orbix.mail.*`) and reCAPTCHA keys (`orbix.recaptcha.*`); it is not in git, and passwords are never printed.

---

## 8. Changing the Database Later

- **Two files, nothing else:** `schema/central-extra.sql` (central) and `schema/customer-schema.sql` (every customer database).
- **At every server start** (`lib/central-setup.js` → `lib/schema-sync.js`) each database is compared with its file. If anything differs, a full backup is saved first (`lib/db-backup.js`, folder `orbix.db.backup_dir`); without a backup nothing is changed. Then missing tables, columns, indexes and foreign keys are added, changed columns altered, and columns and tables no longer in the file dropped. Existing rows are not touched. `INSERT` default rows run only when their table is created; `INSERT IGNORE` rows at every start.
- **Renames** are named updates in `lib/schema-updates.js`, run before the comparison and recorded in each database's `schema_update` table, so each runs once.
- **Quick restarts:** a database whose file has not changed since its last good check is skipped.
- **By hand:** `npm run db:update` (same as a restart) or `npm run db:update -- --dry-run` (only lists the changes).

## 9. Passwords

| What | How it is stored |
|---|---|
| Super admin and user passwords | SHA-256 of `password{user_name}`, as SandMan (`lib/password.js`) |
| `customers.db_properties` password | Plain text, as SandMan. Every customer database uses the same login |
| `db_connection` plant passwords and SSH keys | Plain text, for the **local demo only**. They must be encrypted before going live |

## 10. Still to Decide

1. **Encryption** of `db_properties` and plant connection passwords before going live.
2. **Database server for customer databases** when moving off this machine (same server as `orbix_dev`, or separate).
3. **E-mail and links before go-live:** a MyOrbix mailbox in place of the temporary Gmail account, `MYORBIX_PUBLIC_URL` set to the live address, and real reCAPTCHA keys for the MyOrbix domain. SandMan's registration link after approval is not built yet.
4. **Production and rejection data** (SandMan's dashboard source): no tables yet.
