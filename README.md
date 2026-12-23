# MyOrbix

The MyOrbix website, customer application and super admin console, with a Node.js server and a MySQL database.

## What is in this repository

| Folder | What it is |
|---|---|
| `versions/version-1/app/` | The website (`landing.html`, `about.html`, `request.html`), the sign-in page (`login.html`), the customer application, and the super admin console (`mosa/`) |
| `versions/version-1/server/` | The Node.js server (`myorbix-server.mjs`) that serves `app/` and its APIs |
| `myorbix-db/` | Database code (`lib/`), schemas, migrations, set-up tools and tests |
| `myorbix-db/config/` | Settings: database, mail and reCAPTCHA (see "Where to change the database details") |
| `versions/version-1-notes/` | Notes on each part of the application |
| `PROJECT-NOTES.md` | Log of every change and decision |

Kept out of git (see `.gitignore`): `orbix.properties` (passwords), `node_modules/`, `_backup/` folders, `New folder/`, and `Digital-Loop/` (its own repository).

## What you need

- **Node.js 20 or newer**: check with `node -v`
- **MySQL 8.0 or newer**, running and reachable from this computer
- A MySQL login that can create databases (it creates one database per customer)

## Where to change the database details

All settings are in **one file**: `myorbix-db/config/orbix.properties`.

This file is not in git, because it holds passwords. Make it from the example the first time:

```powershell
cd myorbix-db\config
copy orbix.properties.example orbix.properties
```

Then open `orbix.properties` and fill it in:

```properties
orbix.db.host=
orbix.db.port=
orbix.db.username=
orbix.db.password=
orbix.db.central=

orbix.mail.host=
orbix.mail.port=
orbix.mail.user=
orbix.mail.password=
orbix.mail.from_name=

orbix.recaptcha.site_key=
orbix.recaptcha.secret=
```

After changing this file, **restart the server**: it reads the settings once, at start-up.

`myorbix-db/config/orbix-context.xml` only connects these settings to the code. Its values are placeholders such as `${orbix.db.host}`, and it holds no passwords. You do not need to edit it.

Each customer's own database (`<customername>_orbix`) has its own address and login. These are stored per customer in the central database. Change them in the super admin console: **/mosa/home › Customers › (customer) › Database**.

## First-time set-up

1. **Install the packages** (once, and again after pulling changes to `package.json`):

   ```powershell
   cd myorbix-db
   npm install
   ```

2. **The central database is created automatically.** When the server starts and the database named in `orbix.db.central` does not exist (or has no tables), the server creates it with its 19 tables from `myorbix-db/orbix_dev_central.sql` and `myorbix-db/schema/central-extra.sql`, plus the 56 tables of `myorbix-db/schema/customer-schema.sql` for the demo account (75 in all, as SandMan's master database). If the central database is there but has none of the demo tables, they are added. A database that already has tables is left as it is. Each customer's own database (56 tables, from `myorbix-db/schema/customer-schema.sql`) is created automatically when the customer is added in the super admin console, with one plant and its first line. The server prints `central database <name>: created (...)` or `ready (...)` at start-up.

   Each customer's own tables are in `myorbix-db/schema/customer-schema.sql`.

3. **Give the MySQL user its rights** (once, as root). Replace the password:

   ```sql
   CREATE USER 'orbix_admin'@'localhost' IDENTIFIED BY '<password>';
   GRANT ALL PRIVILEGES ON orbix_dev.* TO 'orbix_admin'@'localhost';
   GRANT ALL PRIVILEGES ON `%\_orbix`.* TO 'orbix_admin'@'localhost';
   GRANT CREATE ON *.* TO 'orbix_admin'@'localhost';   -- lets the server create the databases itself
   ```

4. **Fill in `orbix.properties`** (see above).

5. **Create the super admin** (once). It asks for the user name, e-mail, name and password; the password is typed hidden and never printed:

   ```powershell
   cd myorbix-db
   node tools/create-super-admin.js
   ```

## Start the application

From the `versions/version-1` folder:

```powershell
cd versions\version-1
node server/myorbix-server.mjs 8000
```

The last number is the port (8000 if left out). Stop the server with **Ctrl + C**.

| Open | For |
|---|---|
| http://localhost:8000/ | Website (landing page) |
| http://localhost:8000/home | Customer sign-in |
| http://localhost:8000/mosa/home | Super admin console |
| http://localhost:8000/request.html | Request an invite or a demo |

The first lines the server prints say whether it reached the database, whether mail is on, and whether reCAPTCHA is on.

### Optional environment settings

| Variable | What it does | Default |
|---|---|---|
| `MYORBIX_PUBLIC_URL` | The site's public address, used in e-mail links (approve / reject an invite). **Set it on the live server**, e.g. `https://myorbix.ai` | `http://localhost:<port>` |
| `MYORBIX_ADMIN_MAIL` | Inbox that is told about new website requests | set in `myorbix-db/lib/requests.js` |
| `NODE_ENV=production` | Live mode: refuses plant-database addresses that point back at this server | not set |

PowerShell example:

```powershell
$env:MYORBIX_PUBLIC_URL = "https://myorbix.ai"
node server/myorbix-server.mjs 8000
```

## Add a customer

Do this in the super admin console (/mosa/home › Customers), or from the command line:

```powershell
cd myorbix-db
node tools/onboard-customer.js --name "Acme Foundry" --line "Line 1" --full --dry-run
```

`--dry-run` only shows the plan. Run the command again without it to create the customer and its `acme_foundry_orbix` database.

## Run the tests

```powershell
cd myorbix-db
npm test

cd ..\versions\version-1
node --test server/*.test.mjs server/*.test.js
```

## Before going live

- Put real reCAPTCHA keys (v2 checkbox, for the live domain) in `orbix.properties`.
- Use a MyOrbix mailbox for `orbix.mail.*`, not a personal account.
- Set `MYORBIX_PUBLIC_URL` and `NODE_ENV=production`.
- Use a MySQL login with a strong password, and limit its rights to the Orbix databases.
