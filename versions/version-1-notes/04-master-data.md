# 04 · Master Data, Users & alerts, shared inventory — `app/mnt/legacy.html`

Reference notes for version 1 (MyOrbix developer code, 21 Dec 2026). Read-only study; nothing in `version-1` was changed.
All line numbers are `app/mnt/legacy.html` unless another file is named. Visible text is quoted exactly, with its punctuation.

---

## 0. What the file is

| Item | Value |
|---|---|
| Size | 485,386 bytes, 3,626 lines (many lines are 800–1,900 characters long) |
| `<title>` | `MyOrbix Maintenance` (line 6) |
| Origin | The earlier ("legacy") Maintenance module. Since 17 Dec it keeps only Master Data (teams, types), Users & alerts (users, roles, event alerts, plant communication, email log) and creates the shared inventory store `orbix-mnt-v2`. All the old work-order pages are still in the file but inside MyOrbix every one of them is redirected to the new module `mnt/index.html` (`go()`, line 1304–1307). |
| Structure | `<head>` with 13 `<style>` blocks (lines 9–147) · body markup (lines 151–236) · one big script in a `{ … }` block (737–3354) · more styles (3355–3545) · a date-picker script (3546–3617) · `<style id="in-orbix">` (3618–3623) · frame-detection script (3624) |
| External | Google Fonts Inter (lines 7–8), `../assets/frutiger.css` (147), `../assets/myorbix-lockup-light.png` (232, 2223), `img/*.webp` (1051, 1074), `sop/SOP-MNT-0NN.pdf` (1246–1250), `lib/pdf.min.js` + `lib/pdf.worker.min.js` (1371), `lib/mammoth.browser.min.js` (1378) |

### 0.1 Static page shell (body markup, file lines ~231–253)

```
<header class="top">
  brand: <img src="../assets/myorbix-lockup-light.png" alt="MyOrbix by MPM Infosoft" style="height:38px">
  <nav class="mods"><span>Digital Twin</span><span class="on">Maintenance</span><span>Administration</span></nav>   (inert spans, not links)
  <div class="r"><span class="prev">Preview with sample data</span><label for="who">Viewing as</label><select id="who"></select></div>
</header>
<div class="wrap"><nav class="side" id="side" aria-label="Maintenance sections"></nav>
<main id="main"><p style="color:var(--mut)">Loading maintenance…</p></main></div>
<div class="dlg" id="dlg" role="dialog" aria-modal="true"><div class="dlgb" id="dlgb"></div></div>
<div id="toast" role="status"></div>
```

- Side menu (`side()`, 1288–1294), standalone only: `Maintenance dashboard` · `Work orders` (hidden for Technician) · `Master Data`. Counts appear as `<em>` badges.
- `Viewing as` options (1347): every user **except** Plant Manager, Production Manager and Admin, as `Name · Role`. Change toast: `Now viewing as <name>, <role>` (1349). Stored in `localStorage['orbix-mnt-v2-who']`.
- Inside MyOrbix (`html.in-orbix`, 3620–3624) the `Viewing as` label and select are hidden; under Administration (frame id `auF` → `html.in-admin`) `‹ Dashboard` and `✕ Close` are hidden. `html.emb` (any parent page that has `#app`, lines 969–970, 693–722) hides the brand, module tabs, "Preview with sample data" and the whole inner side menu.
- `render()` (1325–1338) adds `‹ Dashboard` (class `lnk dbk`) at the top of every page except the dashboard and the work-order page, and `✕ Close` (`aria-label="Close this page"`) to the page header.

---

## 1. Sections and how each one is opened alone

### 1.1 Views kept for MyOrbix

`go(v,arg)` (1304) only serves these views inside MyOrbix: `inv`, `setup`, `mmaster`, `teams`, `types`, `users`. Everything else is sent to `parent.ORBIX_MNT_GO(...)` with the map `{overview:'dash', eqlib:'eq', wol:'wos', wo:'wos', woc:'wos', wod:'wos', wodoc:'wos', sch:'wos', mat:'wos', exe:'wos', val:'wos', clo:'wos', load:'wos', plans:'plans', pm:'plans', reg:'plans', plan:'plans', req:'wos', cal:'dash', ana:'dash'}` (1305).

Start (3348–3352): `VIEW` = `location.hash` if it names a view (not `wod`); a Technician with no hash gets `wo` (filter `mine`).

| Hash / view | Heading (h1) | Opened from |
|---|---|---|
| `#setup` | small label `Master Data` (uppercase via CSS) + tab row `Maintenance teams` · `Maintenance types` (1958–1959, `SETUP` 1283) | `index.html` `ORBIX_MNT_GO('setup')` / `'masters'` → `mnt/legacy.html#setup` (index.html 290–291) |
| `#teams` | `Maintenance teams` | tab inside `#setup` |
| `#types` | `Maintenance types` | tab inside `#setup` |
| `#users` | `Users & alerts` (full page with 5 tabs) or one section alone (below) | `index.html` line 158: `<iframe id="auF" title="Users and alerts" data-src="mnt/legacy.html?v=20261217#users">` |
| `#mmaster` | `Material master` (2296) | not linked from the side panel any more |
| `#inv` | `Inventory` (3132) | not used in MyOrbix (the shell maps `inv` to `mnt/index.html#stock`) |

### 1.2 Users & alerts tabs (`VIEWS.users`, 2758–2766)

Full page (standalone or when no only-tab is set):
- h1 `Users & alerts`
- p `One user list for maintenance. Each person's role decides what they can do and which emails they receive.`
- Buttons: `Add user` (only on Users tab, only if `can('admin')`), `Reset sample data` (if `can('admin')`).
- Tabs: `Users` · `Role configuration` · `Event alerts` · `Plant communication` · `Email log (N)` where N = `S.log.length`.

### 1.3 One section alone — `openUsersTab`, `html[data-only-tab]`, `USR_ONLY`

Shell side (`index.html` 217–222):
```
var USR_T={users:'User management',roles:'Role & access',events:'Maintenance email alerts',comm:'Plant communication',log:'Alert email log'};
window.openUsersTab=function(tab){ ... openUsers(); trbar <b> text = USR_T[tab];
  poll every 150 ms (max 60 tries) until the frame is loaded and w.render exists, then
  d.documentElement.dataset.onlyTab=tab; w.render(); }
```
Clicks on `[data-go="adUsers"]` (→ `users`) or `[data-go="adUsr:<tab>"]` call it (index.html 221–222). The bar above the frame reads `‹ Administration / <USR_T title>` with `✕` (`aria-label="Close"`).

Page side (`USR_ONLY`, 2753–2757) — heading and sub-line shown when `data-only-tab` is set (no tab row, no Reset button):

| key | h1 | p (verbatim) | Shell bar title |
|---|---|---|---|
| `users` | `Users` | `Everyone who uses ORBIX. Each person's role decides which pages they can open and which emails they receive.` | `User management` |
| `roles` | `Role & access` | `Which pages each role can open and which actions it can take. Admin always has everything.` | `Role & access` |
| `events` | `Maintenance email alerts` | `Which work-order events send an email, and to whom.` | `Maintenance email alerts` |
| `comm` | `Plant communication` | `Notices to production before and after maintenance.` | `Plant communication` |
| `log` | `Alert email log` | `Every alert email MyOrbix has sent.` | `Alert email log` |

Note: `Add user` is still offered in the `users` only-view; `Reset sample data` is not offered in any only-view. Once `data-only-tab` is set it stays for the lifetime of that frame.

`index.html` 1721 uses the same attribute to decide which side-panel entry is highlighted (`roles`→`ad-roles`, `users`→`ad-users`, else `ad-plant`).

---

## 2. Exact visible text, per section

### 2.1 Master Data › Maintenance teams (`VIEWS.teams` 2270–2272, `teamDlg` 2274–2295)

- h1 `Maintenance teams`
- p `The team master. Each maintenance plan is given to a team; its technicians are the ones offered when the work order is assigned.`
- Button `Add team` (if `can('admin')`).
- Table columns: `Team` · `Work it covers` · `Team lead` · `Technicians` · `Plans` (numeric) · `Status` · (blank, `Edit` button)
- Cell texts: empty description `—`; no lead `Not set` (grey); no members `None yet` (grey); status `Active` (green) / `Inactive` (grey).
- Footnote: `A team that is used by a plan cannot be deleted; make it inactive instead. Inactive teams are not offered for new plans.`
- Dialog title `Add team` / `Edit <name>`. Fields:
  - `Team name` — placeholder `For example: Mechanical team`
  - `Team lead` — select, first option `Not set`, then active users with role Maintenance Manager, Maintenance Engineer or Supervisor as `Name · Role`
  - `Work it covers` — placeholder `For example: motors, drives, panels`
  - `Technicians` — one checkbox per active Technician
  - `Active` checkbox
  - Footer: `Delete team` (red, only when editing and no plan uses it) · `Cancel` · `Add team` / `Save`
- Validation: `Enter the team name` (name shorter than 3), `A team with this name already exists` (case-insensitive).
- Toasts: `Team added`, `Team saved`, `Team deleted`. Delete has no confirmation.
- Renaming a team renames `p.team` on every legacy plan (2291).
- "Plans" counts `S.plans` in `orbix-mnt-v2` — the **old legacy plan list**, not the Maintenance module plans (also noted in DEVELOPER.md §9 "Still for the server version").

### 2.2 Master Data › Maintenance types (`VIEWS.types` 2733–2736, `BIND.types` 2737–2749)

- h1 `Maintenance types`
- p `The type master. Each type sets which triggers are allowed, whether it is planned in advance, its default priority, and whether the Maintenance Manager must approve it.`
- Button `Add type` (if `can('admin')`).
- Columns: `Code` · `Type` · `Triggers allowed` · `Needs a plan` · `Default priority` · `Manager approval` · `Machine stop` · `Status` · (Edit)
- Cell texts: Needs a plan `Yes` / `No, raised when it happens`; Manager approval `Yes` / `No, work order at once`; Status `Active` / `Off`; `Breakdown` shown red (class `bd`); priority `Critical` red, `High` bold.
- Footnote: `The five starting types can be edited or switched off, but not deleted, because work orders and reports use them.`
- Dialog `Add maintenance type` / `Edit <name>`: `Code` (maxlength 6) · `Type name` (disabled for the first five rows) · `Triggers allowed` · `Default priority` (`Low`, `Medium`, `High`, `Critical`) · `Machine stop` (`Yes`, `Usually yes`, `As per plan`, `Usually no`, `No`) · checkboxes `Planned in advance (can have plans)`, `Maintenance Manager approval needed`, `Active` · `Cancel` / `Save`.
- Validation: `Name the type` (name < 3 chars), `Give a short code`. Toast `Type saved`.

Seed types (778–784, plus 966 migration):

| Code | Type | Triggers allowed | Plan | Priority | Approval | Machine stop |
|---|---|---|---|---|---|---|
| PM | Preventive | `Calendar, running hours, cycles` | Yes | Medium | Yes | As per plan |
| PdM | Predictive | `Health score, condition limit` | Yes | High | Yes | As per plan |
| INS | Inspection | `Calendar, every shift, manual` | Yes | Low | No | Usually no |
| CM | Corrective | `Defect report, inspection finding` | No | Medium | Yes | Usually yes |
| BD | Breakdown | `Equipment failure, operator report` | No | Critical | No | Yes |
| CAL | Calibration | `Calendar: calibration due date of the instrument` | Yes | Medium | Yes | Usually no |

`mnt/index.html` reads these (`orbixTypes()`, line 540) and the teams (`orbixTeams()`, 543), so Master Data drives the new module's type and team lists.

### 2.3 Users & alerts › Users (`UTV.users` 2784–2786, editor 2847–2855)

- Columns: `Name` · `Role` · `Department` · `Email` · `Phone` · `Status` · (Edit). Empty phone `—`. Status `Active` / `Inactive`.
- Second panel h3 `What each role can do`, columns `Role` · `Can do` — **hard-coded text, not read from Role configuration**:

| Role | Can do |
|---|---|
| Operator | Register requests and report breakdowns |
| Technician | See own work orders, start work, tick checklist, record readings, parts used, photos, downtime and labour, submit for validation |
| Maintenance Engineer / Manager | Review requests, create work orders, check materials, approve and assign, reschedule, validate and close, change plans and setup |
| Supervisor | Validate finished work and close it, or return it to the technician |
| Store Manager, Purchase Manager | See shortages, enter SAP purchase request and order numbers, expected delivery and received quantity |
| Plant Manager, Production Manager | Receive plant notices; read-only |

- Dialog `Add user` / `Edit <name>`: `Name` · `Role` (select of `ROLES` = role names from Role configuration) · `Email (alerts go here)` (type email) · `Phone` (type tel) · `Department` · `Active` checkbox · `Cancel` / `Save`.
- New user defaults: role `Technician`, department `Maintenance`, active; id `'u'+(users+1)+random 0–98`.
- Validation: `Enter the name` (< 2 chars); `Enter a valid email, alerts are sent here` (regex `^\S+@\S+\.\S+$`). Toast `User saved`.
- `Reset sample data` dialog: title `Reset sample data`, body `This puts back the original sample work orders, plans and users. Your changes in this preview are lost.`, buttons `Cancel` / `Reset` (red). Action: `localStorage.removeItem('orbix-mnt-v2')` then reload.

### 2.4 Users & alerts › Role configuration (`UTV.roles` 2768–2783, handlers 2839–2842)

Two columns (320 px list + detail; one column under 1100 px):
- List header `Roles` + count. Each role: bold name, small `N user(s) · M pages · K actions`.
- Below the list (admin only): input placeholder `New role name` + button `Add`.
- Detail: h3 role name; note `N user(s) with this role` + `: name, name` when any. Button `Delete role` (small) only when the role has 0 users and is not Admin.
- Admin lock box: `Admin always has every page and action in ORBIX. This cannot be changed.`
- Group `Pages it can open` with count `x of 9`, sub-groups and checkboxes (labels below).
- Group `Actions it can take` with count `x of 10`.
- Note: `Changes save immediately. Give people this role on the Users tab.`
- Toasts: `<role> updated`, `<role> deleted`, `That role already exists`, `<name> added. Tick what it can do.` (new role gets `mods:['dash'], acts:[]`). Empty name → nothing happens. Delete has no confirmation.

### 2.5 Users & alerts › Event alerts (`UTV.events` 2791)

- Columns: `When this happens` (24%) · `Email goes to` + small `roles and email addresses` · `People now` (24%).
- "Email goes to" cell: roles joined by `, ` or red `No role`; extra addresses as a badge `+ N email(s)` (title = addresses); `Edit` button (admin).
- "People now": for the `Technician (assigned)` row `The technicians on the work order`; otherwise active users' names + addresses, or red `Nobody yet`.

Event list (`S.events`, 846–852 + 1034):

| key | Name | Default "to" | Sent by (version 1) |
|---|---|---|---|
| `reg` | New request registered | Maintenance Manager | `mnt/index.html` (new corrective/breakdown WO) |
| `asg` | Work order assigned | Technician (assigned) — pseudo-role | `mnt/index.html` (lead tech + crew) |
| `short` | Material shortage | Store Manager, Maintenance Manager | `mnt/index.html` stock check |
| `ready` | All materials available | Maintenance Manager | `mnt/index.html` stock check |
| `val` | Work submitted for validation | Maintenance Manager | `mnt/index.html` technician submit |
| `over` | Work order overdue | Maintenance Manager | `mnt/index.html` overdue check |
| `resched` | Work order rescheduled | Maintenance Manager, Supervisor (added at load, `mails:[]`) | `mnt/index.html` 1615 area |

No per-event on/off switch exists (unlike Plant communication).

Recipient dialog (`data-rpe`, 2816–2832), title `Recipients · <name>`:
- h4 `Email addresses`; chip box with input placeholder `Type an email and press Enter` (or `Add another…` when chips exist), `aria-label="Add email address"`; chip remove `×` (`aria-label="Remove <addr>"`).
- Note `Press Enter or comma after each address. You can paste several at once.` (splits on comma, semicolon, space; lower-cases).
- h4 `Also send to people with these roles`; one toggle per role `✓ <Role> <count of active users>`; for Plant communication also `Equipment's department`.
- Summary `N recipient(s)` (or `N + recipients` when department is on — odd text) + first 8 names/addresses + ` …`; `and the department of each machine`.
- Validation toast `Not a valid email: <addr>` (regex `^[^@]+@[^@]+\.[^@]+$`). Buttons `Cancel` / `Save`. Toast `Recipients saved`.

### 2.6 Users & alerts › Plant communication (`UTV.comm` 2792)

- Panel h3 `Plant communication schedule` with small `work order notices count from the planned date; NPD notices from the No Production Day`
- Columns: `On` (checkbox, `aria-label="Send <name>"`) · `Notice` · `When` · `Content` · `Goes to` + small `roles and email addresses` (38%).
- When cell: `d0` → `On the day, when work starts`; `aft` → `After closure`; `npd` → `When an NPD is marked`; others → number input (min 1, max 30, width 70 px) + ` days before` (+ ` the NPD` for `npdplan`).
- Toast on any change: `Saved`.

| key | Notice | Offset | Content | Default to | dept |
|---|---|---|---|---|---|
| d7 | Initial notice | 7 | `Upcoming maintenance, equipment and planned date` | Plant Manager, Production Manager | yes |
| d3 | Reminder | 3 | `Equipment details, expected downtime and production impact` | Plant Manager, Production Manager | yes |
| d1 | Confirmation | 1 | `Schedule, equipment availability and production readiness` | Production Manager, Maintenance Manager | yes |
| d0 | Activity notice | 0 | `Maintenance started; equipment handed over to maintenance` | Production Manager | yes |
| aft | Ready for operation | −1 | `Equipment ready for operation after completion` | Plant Manager, Production Manager | yes |
| npd | NPD announcement | — | `No Production Day: date, area and reason` | Plant Manager, Production Manager, Maintenance Manager | no |
| npdplan | NPD maintenance plan | 2 | `Machines under maintenance on the NPD, work and stop hours` | Plant Manager, Production Manager, Maintenance Manager | no |

(`npd`/`npdplan` are added at every load if missing, 1035–1037; an old event `npd` is moved here.)

### 2.7 Users & alerts › Email log (`UTV.log` 2796–2803)

- Filters: `From` (date) · `To` (date) · `Alert` (select, first option `All alerts`, then distinct `ev` values sorted) · `Search` placeholder `Work order, person or subject` · right side `N of M emails`.
- Columns: `Time` · `Alert` · `To` (names only, `—` if none) · `Subject and message` (bold subject, body below).
- Empty: `No emails in this range.`
- Pager (15 rows): `Showing a–b of N`, `Rows` select (10/15/25/50/100), `‹` / page numbers / `›`.
- Footnote: `In this preview emails are listed here, not sent.`
- Date pickers are replaced by the custom picker (3546–3617): button text `Pick a date`, hints `Today`, `Tomorrow`, `Yesterday`, `in N days`, `N days ago`, quick buttons `Today`/`Tomorrow`/`+7 days` (or `Yesterday`/`1 week ago`/`1 month ago` for past-only), footer `Clear` / `Done`, `Future dates are blocked`.

### 2.8 Hidden "Mail delivery" tab (`UTV.mail` 2805–2814) — dead code

Defined but not in the tab list, so never shown. Text for reference: h3 `Mail delivery` / `how MyOrbix alert emails are sent`; `Send alert emails`; `Mail service` (`SMTP`, `Microsoft 365`, `Gmail / Google Workspace`); `SMTP server`; `Port`; `Security` (`STARTTLS`, `SSL/TLS`, `None`); `Sender name`; `Sender email`; `Reply-to email`; `Password / app key` = `Stored on the server` (disabled); h3 `Schedule` / `when timed notices go out`; `Daily send time`; `No emails on (e.g. Sunday)`; `One daily summary per person instead of single emails`; h3 `Test`; placeholder `Send a test email to…`; `Send test email`; `Recorded in the Email log. Real delivery needs the server connection [backend].` Toasts `Mail configuration saved`, `Enter a valid email`, `Test email recorded in the Email log`. Defaults: host `smtp.office365.com`, port 587, STARTTLS, from `MyOrbix Maintenance`, addr `orbix-maintenance@plant.example`, reply `maintenance@plant.example`, time `07:00`. `S.mailCfg.on` is **not read by anything** — there is no working "turn off emails" switch in version 1 (the real switch is `mailApi: ''` in `assets/orbix-config.js` line 9, which means log-only).

### 2.9 Material master (`VIEWS.mmaster` 2296, `MTV.master` 2324–2326, `addMat` 2357–2377)

- h1 `Material master`; p `Spare parts and consumables used in maintenance. Code and name come from SAP and must match it; MyOrbix keeps category, specification, stock levels, criticality, store and supplier. SAP stock is read-only.`
- Search placeholder `Search code or name`; button `Add material from SAP`; note `Code and name come from SAP. MyOrbix keeps category, specification, levels, criticality, store and supplier.`
- Columns: `SAP code` · `Material` · `Category` · `Unit` · `Min` · `Max` · `Reorder` · `Criticality` · `Store` · `Preferred supplier` · `SAP stock` (+ `+N other store`) · `Blocked` · `Reserved` · `Free` (red + `at reorder` when free ≤ reorder).
- Add dialog: `SAP material code` (placeholder `8 digits`) + `Look up in SAP`; info `Codes in the sample SAP export not yet in MyOrbix: …`; results `Found in SAP: <name>, unit <unit>` / `Not found in SAP. Every MyOrbix material must match a SAP code.` / `This code is already in the MyOrbix material master.`; `Category` (Mechanical, Bearing, Electrical, Hydraulic, Filter, Lubricant, Wear part, Fastener, Consumable); `Specification`; `Min` 1 / `Max` 5 / `Reorder level` 2; `Criticality` (High, Medium, Low); `Storage location` (Mechanical store, Electrical store, Oil store, Main store); `Preferred supplier`; `Add material`. Toast `<name> added from SAP`. New material gets cost 500 and a **random** SAP stock 0–5.

### 2.10 Inventory (`VIEWS.inv` 3119–3139, `invSide` 3140–3155, `BIND.inv` 3156–3174) — standalone only

- Header `‹` + h1 `Inventory`, summary `N parts` · `N need restock` · `₹N stock value`.
- Search `Search part, SAP code, supplier or location`; `All categories`; segments `All` · `Needs restock` · `Out of stock` · `Critical` · `Request raised`.
- Columns `Part` · `Category` · `In stock` · `Reserved` · `Available` · `Min / Max` · `Status` (`Out of stock` / `Needs restock` / `OK`, plus `Request raised`).
- Side tabs `Details` · `Used on` · `Usage history` · `Purchase`; texts `Machines whose plans use it`, `Not on any plan.`, `Reserved for open work orders`, `Nothing reserved.`, `No usage recorded in MyOrbix yet.`, `No purchase request for this part.`, `Pick a part.`, `No part matches.`; details `Minimum`, `Maximum`, `Reorder quantity`, `Unit cost`, `Stock value`, `Criticality`, `Location`, `Supplier`, `Second warehouse`, `Blocked in SAP`; big figure `N <unit> in stock` / `N available · N reserved for N work order(s)`.
- `Raise purchase request` dialog `Purchase request: <name>`: `Quantity (<unit>)` (+ `Suggested: up to the maximum level`), `Needed by` (default +14 days), `Note for Stores` placeholder `For example: second seal for PUMP-001 overhaul`, note `Stores creates the PR and PO in SAP and updates the status here.`, `Raise request`. Validation `Enter the quantity`, `Pick the date`. Creates `S.prq` record `PRQ-000N`, emails Store + Purchase Manager, toast `<id> raised. Stores and Purchase have been emailed.`
- Reservations are read from the new module's store `orbix-mpm-v1` (`NEWWO`, 3113) when present.

### 2.11 Shortages / purchase remnants

- `MTV.proc` (2317–2322, "Procurement tracking", columns `Shortage`, `Material`, `Short`, `Work order`, `Needed by`, `SAP purchase request`, `SAP order`, `Expected`, `Received`, `Status`) and its `procDialog` (2336–2356, `Update <id>: <name>`, `SAP purchase request number` placeholder `PR 31000…`, `SAP purchase order number` placeholder `PO 45001…`, `Expected delivery`, `Received quantity (<unit>)`, note `… In the live system the received quantity is read from SAP goods receipt.`) are **never called** — dead code. Its footnote also contradicts the event set-up: `When a mandatory part is short, MyOrbix emails the Maintenance Engineer, Maintenance Manager, Store Manager and Purchase Manager …` while the `short` event goes to Store Manager and Maintenance Manager only.
- `S.proc` (shortage records `SH-1NN`, statuses `Shortage raised`, `Purchase request raised`, `Ordered`, `Received`, `Covered from stock`, `Cancelled`) is still filled by the legacy `checkMat()` at load.
- The live "Material shortages" tab is in `mnt/index.html` (DEVELOPER.md §3.9) and uses `orbix-mnt-v2.prq`.

### 2.12 Printed work-order sheet (`VIEWS.wodoc` 2213–2251, `fitA4` 2253, `BIND.wodoc` 2258–2262)

Reachable only when legacy.html is opened on its own: inside MyOrbix `go('wodoc')` is redirected to the new module.
- Bar: `‹ Back to <WO>` · `Copy as text` · `Print or save as PDF` (primary).
- Header: full lockup image (alt `MyOrbix by MPM Infosoft`, 40 px), `<plant> · Maintenance department`; h1 `Maintenance work order`, `Job card · keep with the equipment until closed`; key table `Work order no.` / `Request no.` / `Issued on` / `Status`.
- Sections: `1. Equipment` (`Equipment ID`, `Name`, `Department`, `Location`, `Criticality`, `Specification` + picture) · `2. Work to be done` (`Maintenance type`, `Priority`, `Raised by` = `Plan: <act> (<frequency>)` or person, `Due date`, `Activity`, `Scope of work`) · `3. Schedule and people` (`Planned date`, `Estimated duration` `N hours`, `Technicians`, `Team`, `Approved by`, `Approved on`) · `4. Safety` (`Machine stop`: `Needed · N h planned downtime · production told 7, 3, 1 days before · agreed by …` or `Not needed`; `Lockout / permit`: `Needed · permit no. ____`; `Protective equipment`: `Safety shoes, helmet, gloves` + `, lockout padlock and tag`; tick line `☐ Machine isolated and locked out by ____________ at ______   ☐ Zero energy checked   ☐ Area made safe and barricaded`) · `5. Checklist` (`SOP document:` … or `None`; columns `#`, `Step`, `Reading to record`, `Done` ☑/☐; or `No checklist given. Record the work done in section 7.`) · `6. Spare parts and consumables` (`SAP code`, `Description`, `Unit`, `Required`, `Reserved`, `Issued / used`, `Mandatory` Yes/Optional; `SAP reservation no. ____   Material status: <Ready/Partly ready/Short/—>`; or `No spare parts planned.`) · `7. Execution record` `filled by the technician` (`Work started`, `Work finished`, `Machine downtime`, `Labour hours`, `Work done and findings`, `Attachments`) · `8. Verification and closure` `filled by the supervisor` (`Checks`: `☐ Checklist done and readings within limits   ☐ Equipment running normally, guards back   ☐ Materials used match issue`; `Maintenance cost` `₹N (materials ₹N, labour ₹N)`; `Closed on`; `Remarks`).
- Signature row: `Prepared and approved by` / `Maintenance Manager` · `Work done by` / `Technician` · `Verified by` / `Supervisor` · `Equipment taken back by` / `Production`.
- Footer `Generated from MyOrbix on <date time> · <WO>`.
- Empty state: `No work order document yet.` + `Back`.
- Toasts: `If nothing opened: this preview cannot print. In MyOrbix this button prints or saves the PDF.` (shown 0.6 s after every print click, even when printing worked), `Work order copied as text`, `Copy was blocked by the browser`.
- `fitA4()` shrinks content (zoom ≥ 0.8) so a long card fits one A4 page (297 mm at 96 dpi).
- Labour rate `RATE = 450` ₹/h (767).

---

## 3. Roles and permissions

### 3.1 Role list (`ROLES`, 762, then replaced by Role configuration names at 1033)

`Maintenance Manager`, `Maintenance Engineer`, `Supervisor`, `Technician`, `Operator`, `Store Manager`, `Purchase Manager`, `Plant Manager`, `Production Manager`, `Admin`. Old name `Stores In-charge` is migrated to `Store Manager` on every load (964).

### 3.2 Page keys (`RC_GROUPS`, 1015–1018) — 9 shown

| Group | key | Label |
|---|---|---|
| Digital Twin | `twin` | `Digital Twin · Factory View, Process View, Material Flow` |
| Asset Performance · Maintenance | `dash` | `Command Centre` |
| | `eq` | `Equipment` |
| | `wos` | `Work Orders` |
| | `plans` | `Maintenance Plan` |
| | `stock` | `Inventory` |
| Data Management | `io` | `Data Sources & Data Integration` |
| | `masters` | `Master Data` |
| Administration | `admin` | `Administration · users, roles, alerts, settings, audit log` |
| (not shown) | `pa` | Process Analytics — given by migration, not editable in the UI |

Shell mapping (`index.html` 1423–1426): `ALL=['twin','dash','eq','plans','wos','stock','pa','masters','io','admin']`; page → key: `dash/overview→dash`, `eq/eqd/eqf→eq`, `plans/pf/pm→plans`, `wos/wo/cwo/my/load/cal/short→wos`, `inv/stock→stock`, `setup/masters/mmaster/teams/types→masters`, `io→io`, `users/audit/system→admin`. Refusal message in shell: `Your role cannot open this page` (DEVELOPER §10.2).

### 3.3 Action keys (`RC_ACTS`, 1021) — 10

| key | Label |
|---|---|
| `eq` | Register equipment & PM plans |
| `stage0` | Release work orders |
| `stage1` | Material check |
| `stock` | Update stock & materials |
| `approve` | Approve plans & work orders |
| `assign` | Assign technicians |
| `close` | Review & close |
| `work` | Work on assigned jobs |
| `meter` | Update running hours |
| `admin` | Manage master data |

### 3.4 Default role configuration (1022–1026, after the rcApp step)

| Role | Pages | Actions |
|---|---|---|
| Maintenance Manager | dash, eq, plans, wos, stock, io, twin, pa, masters | eq, stage0, stock, approve, assign, close, meter, admin |
| Maintenance Engineer | dash, eq, plans, wos, stock, io, twin, pa | eq, stage0, approve, assign, close, meter |
| Supervisor | dash, eq, plans, wos | assign, close, meter |
| Technician | dash, eq, wos | work, meter |
| Operator | dash, eq, wos | — |
| Store Manager | dash, wos, stock, io | stage1, stock |
| Purchase Manager | dash, stock | — |
| Plant Manager | dash, eq, plans, wos, stock, io, twin, pa | approve |
| Production Manager | dash, eq, wos, twin, pa | — |
| Admin | all 9 shown keys (forced every load, 1032 — `pa` is dropped here, the shell adds it back via ALL) | all 10 (forced) |

### 3.5 `rcApp` migration (1029–1031; same code in `index.html` 1428–1431)

If `S.rcApp < 2`: Admin gets every key; for v < 1 the four `RC_TWIN` roles (Maintenance Manager, Maintenance Engineer, Plant Manager, Production Manager) get `twin` and the Maintenance Manager gets `masters`; the four always get `pa`. Then `rcApp = 2`.

### 3.6 Admin locks

- Page checkboxes disabled for Admin (2775); the action checkboxes are **not** disabled — the handler just re-ticks them silently (2839).
- `Delete role` hidden for Admin and for roles that have users.
- Admin mods/acts rewritten to everything on every load (1032).

### 3.7 Legacy in-page permission function `can()` (1078–1083) — separate from Role configuration

`mgr` = Maintenance Manager, Maintenance Engineer, Admin. `approve`, `plan`, `admin` → mgr; `schedule`, `validate` → mgr or Supervisor; `exec` → mgr or Technician; `hold` → mgr, Supervisor, Technician; `purchase` → mgr, Purchase Manager, Store Manager; `request` → everyone. Messages `roleMsg` (1090): `Only the Maintenance Manager or Engineer can do this`, `Only the assigned technician can do this`, `Only the Maintenance Manager can validate`, `Only Purchase or Stores can update this`, `Only the Maintenance Manager or Admin can change setup`.
Consequence: inside Users & alerts, any **Maintenance Engineer** or **Maintenance Manager** can add/edit users, roles and alerts if the shell lets them open the page; the `admin` action and `admin` page in Role configuration are not consulted here.

---

## 4. Flows, step by step

### 4.1 Add a user
1. Users tab → `Add user` (admin per `can()`).
2. Fill Name, Role, Email, Phone, Department, Active. 3. `Save`: name ≥ 2 chars, email regex; error under the field.
4. Pushed to `S.users`, `save()` writes `orbix-mnt-v2`, dialog closes, page re-renders, toast `User saved`. The shell picks up the change through the `storage` event.

### 4.2 Edit / deactivate a user
`Edit` on the row → same dialog. Deactivation = untick `Active`. There is **no delete**. No guard stops the last active Admin from being deactivated or demoted; the shell then falls back to `o.users[0]` (R. Senthil, Maintenance Manager) — lock-out risk.

### 4.3 Create / edit / delete a role
1. Role configuration → type in `New role name` → `Add` (duplicate check case-insensitive). New role: pages `dash`, no actions; it becomes selected.
2. Tick pages/actions: each click saves at once, toast `<role> updated`.
3. Select a role by clicking it in the list. Roles cannot be renamed.
4. `Delete role` only when 0 users and not Admin; no confirmation; alert recipient lists that name the role are not cleaned.

### 4.4 Configure event-alert recipients
Event alerts → `Edit` on a row → dialog: add addresses (Enter/comma/blur; Backspace on empty removes last), toggle roles → `Save` (`o.to`, `o.mails`). **Bug:** line 965 resets `val.to = ['Maintenance Manager']` and `short.to = ['Store Manager','Maintenance Manager']` on every load of legacy.html, so role changes to those two alerts are lost (extra addresses survive). The pseudo-role `Technician (assigned)` has no toggle, so it can never be removed from `asg`.

### 4.5 Plant communication
Tick `On` per notice, change day offsets (1–30; only min is clamped in code), edit recipients (roles, addresses, `Equipment's department`). In version 1 the notices are sent by `mnt/index.html` (it reads `o.comm`), and by legacy `runNotices()` at load for its own old list (see §6).

### 4.6 Email log
Filter by date range, alert name, free text; paginate. Records come from both modules (`mail()` here, `evMail`/notices in `mnt/index.html`), newest first, capped at 400 (1094).

### 4.7 Document upload (SOP) and pdf/docx "parsing"
- Upload is in the legacy plan form (1757–1779): section `SOP document` / `PDF, Word or image · the technician opens it from the job`, drop zone `Upload SOP document` / `Drop a file here or click · PDF, Word (.docx) or image · up to 20 MB`, accept `.pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,…`. Table `Document` · `SOP number` (placeholder `Given on save`) · `Revision` (`Rev 01`) · `Uploaded` · `Remove`. Messages: `<file>: only PDF, Word or image files`, `<file> is over 20 MB`, `Could not store <file> in this browser`, `SOP document added. It is saved with the plan when you register it.`, empty `No SOP document yet. The checklist above is what the technician ticks; the SOP document is the reference they can open.`
- Files are stored in IndexedDB `orbix-mnt-files`, store `f` (1354–1356); demo docs point to `sop/SOP-MNT-0NN.pdf`.
- **pdf.js and mammoth are used only to preview**, not to extract data (`docView`, 1359–1382): PDF pages are rendered to `<canvas>` (`N page(s)` note; width ≤ 920 px, device-pixel-ratio aware); `.docx` is converted to HTML by mammoth and shown in `<article class="dv-doc">`. Libraries are lazy-loaded with `loadLib` only when a preview opens. Viewer texts: `Download`, `✕ Close` (`aria-label="Close preview"`), `Opening…`, `This file is not stored in this browser. In MyOrbix it is kept on the document server [backend].`, `The document is empty.`, `Old Word files (.doc) cannot be previewed in the browser. Download it, or save it as .docx or PDF and upload again.`, `The preview could not be opened. Use Download to open the file.` Escape closes.
- Inside MyOrbix the plan form is redirected to the new module, so this upload/preview is only reachable standalone.

### 4.8 Printing a work-order sheet
Standalone only: work order page → document view → `Print or save as PDF` → `fitA4()` → `window.print()`. `window.onbeforeprint = fitA4`. Print CSS is at lines 594–641.

### 4.9 Seed (`?seed=1`)
1. `index.html` (1508–1511): when `orbix-mnt-v2` is missing, it creates a hidden 1×1 iframe `mnt/legacy.html?seed=1&v=<ORBIX_V or 20261217>`, waits for load + 800 ms, re-applies access, dispatches a `storage` event, removes the frame. `mnt/index.html` 776 and 1391 do the same (600 ms) when Store stock needs `mats`.
2. legacy.html **does not read `seed=1`**; it is just a cache-busting/marker query. Any load does: parse `orbix-mnt-v2` → if missing or `v !== 5` or `demo !== '11dec-a'` → `seedData()` + `demoFill()` + `demo='11dec-a'`, `fresh = true` (898). Note this **overwrites the whole store** (users, roles, alerts, log) whenever the version marker differs.
3. Migrations (962–1041): log entries for imported work orders, `sopMigrate`, Store Manager rename, alert fixes (965), Calibration type, `conds`, `teams`, `roleCfg`, `rcApp`, Admin all, `resched` event, NPD notices, `stopOk`, `sapPost`; then `fc` failure codes, `rts`, `basis`, demo SOP docs (1241–1251).
4. If `fresh`: stock bumped so open sample work orders are covered, `checkMat`, demo PR/PO numbers, a `Material shortage` email per shortage, d7/d3/d1 notices marked sent (1252–1261).
5. If embedded, `syncLoop()` copies the Digital Loop machines from the Studio frame into `S.eq` (retries every 1.5 s up to 40 times).
6. **Line 1263 runs unconditionally:** `genFromPlans(); autoFlow(); runNotices(); runOverdue(); save();` — see §6.

---

## 5. Data model

### 5.1 `localStorage['orbix-mnt-v2']` (object `S`)

| Field | Content |
|---|---|
| `v` | 5 |
| `demo` | `'11dec-a'` |
| `users[]` | `{id, name, role, dept, email, phone, active}` |
| `types[]` | `{id, name, trig, plan, prio, appr, stop, on}` |
| `eq[]` | `{id, name, draw, loc, dept, plant, crit, src:'loop'|'manual', spec, status, blk?, btype?}` |
| `mats[]` | `{code, name, cat, spec, unit, min, max, reo, crit, loc, sup, cost, sap:{stock, blocked, wh2}}` (the shared inventory; `mnt/index.html` reads `onHand = sap.stock − sap.blocked`) |
| `SAPX[]` | sample SAP export not yet in MyOrbix: `[code, name, unit]` |
| `plans[]` | legacy PM plans `{id, eq, type, act, desc, fk:'cal'|'hrs', every, unit, last, lead, team, techs, dur, stop, permit, chk[], read{}, bom[], on, basis, sop{no, rev, safety[], tools, kp{}, lim{}, docs[]}}` |
| `wos[]` | legacy work orders (64 history + ~30 live): `{id, req, eq, type, title, desc, prio, src, stage, due, sched, techs[], lines[{code, qty, mand, alt, wh, rem, res, short, used}], chk[], log[{t, who, txt}], sent{}, prog, att[], exec{}, clo{}, mat, rts, sop, stopOk, sapPost, hist, overMail, esc, slaE}` |
| `proc[]` | legacy shortages `{id:'SH-1NN', wo, code, qty, need, pr, po, eta, recv, status, raised}` |
| `prq[]` | purchase requests `{id:'PRQ-000N', code, qty, need, note, status, by, at, pr}` (shared with `mnt/index.html`) |
| `log[]` | email log, newest first, max 400: `{t:'YYYY-MM-DD HH:MM', ev, to[], subj, body, wo}` |
| `seq` | `{mr, wo}` counters (start 100) |
| `comm[]` | plant notices `{k, off, name, txt, to[], mails[], dept, on}` |
| `events[]` | alerts `{k, name, to[], mails[]}` |
| `conds[]` | condition triggers `{id, eq, read, op, lim, unit, mins, type, prio, act, on}` (C1 MX-1 motor current > 95 A 10 min; C2 CD-1 bearing > 85 °C 15 min; C3 DISA-2 hydraulic oil > 60 °C 30 min) |
| `teams[]` | `{id, name, desc, lead(user id), members[user ids], on}` |
| `roleCfg[]` | `{name, mods[], acts[]}` |
| `rcApp` | 2 |
| `fc` | failure-code lists `p` (problem), `c` (cause), `r` (remedy) |
| `mailCfg` | only created by the dead Mail delivery tab |

Other keys: `orbix-mnt-v2-who` (signed-in / viewed user id; legacy default `u1`), `orbix-mnt-v2-viewas-from` (shell), `orbix-mpm-v1` (new module store, read by `NEWWO`), IndexedDB `orbix-mnt-files`. `window.__S()` exposes the state (1418).

### 5.2 Sample data — for checking real names / emails

Users (772–777); email = lower-cased name with non-letters → `.` + `@plant.example` (reserved `.example` domain, not real):

| id | Name | Role | Dept | Email |
|---|---|---|---|---|
| u1 | R. Senthil | Maintenance Manager | Maintenance | r.senthil@plant.example |
| u2 | J. Arun | Maintenance Engineer | Maintenance | j.arun@plant.example |
| u3 | P. Anand | Supervisor | Maintenance | p.anand@plant.example |
| u4 | K. Ravi | Technician | Maintenance | k.ravi@plant.example |
| u5 | M. Suresh | Technician | Maintenance | m.suresh@plant.example |
| u6 | S. Prakash | Technician | Maintenance | s.prakash@plant.example |
| u7 | Bala | Operator | Moulding | bala@plant.example |
| u8 | Meena | Store Manager | Stores | meena@plant.example |
| u9 | V. Ramesh | Purchase Manager | Purchase | v.ramesh@plant.example |
| u10 | A. Kumar | Plant Manager | Plant | a.kumar@plant.example |
| u11 | D. Vijay | Production Manager | Production | d.vijay@plant.example |
| u12 | N. Lakshmi | Admin | IT | n.lakshmi@plant.example |

Other addresses in the file: `orbix-maintenance@plant.example`, `maintenance@plant.example` (2805, dead tab), `service@supplier.com` (2705, placeholder in the equipment dialog — `supplier.com` is a real registered domain). No real personal addresses. (DEVELOPER.md's preview login `admin@gmail.com` is not in this file.)

Teams (1007–1011): `Mechanical team` (Gearboxes, bearings, belts, buckets, sieves, wear parts; K. Ravi, M. Suresh) · `Electrical team` (Motors, drives, panels, sensors, wiring; S. Prakash) · `Hydraulic team` (Hydraulic units, cylinders, hoses, oil; M. Suresh) · `Utility team` (Compressors, pumps, cooling water, dust collectors; K. Ravi). Lead of all four = first Maintenance Engineer (J. Arun).

Equipment (785–799), all `Plant 1`: MX-1 Sand muller · DISA-1/2/3 Moulding line 1/2/3 · POUR-1 Pouring unit 1 · SO-1 Shakeout 1 · CD-1 Cooler drum · BE-1 Bucket elevator 1 · PS-1 Polygon sieve · DC-1 Dust collector · PUMP-001 Cooling water pump · CMP-01 Air compressor 1 · EOT-02 EOT crane 5 t.

Materials (800–821) SAP code · name · stock (blocked) · supplier:
10004512 Mechanical seal 35 mm · 3 · Seal Tech — 10004530 Bearing 6205 2RS · 1 (+1 wh2) · Bearing House — 10004531 Bearing 22220 EK · 2 · Bearing House — 10004532 Bearing 6205 (alternative make) · 2 · Bearing House — 10004540 Gasket set, pump · 5 · Seal Tech — 10004550 Lubricating oil ISO VG 68 · 20 L · Lube Distributors — 10004551 Gear oil ISO VG 320 · 80 L · Lube Distributors — 10004552 Grease EP2 · 26 kg · Lube Distributors — 10004561 Filter element, pump strainer · 0 · Flow Parts — 10004562 Air filter element, compressor · 2 · Air Systems — 10004563 Oil filter, compressor · 3 · Air Systems — 10004570 Muller plough blade set · 1 · Foundry Spares — 10004580 Elevator bucket · 4 · Foundry Spares — 10004581 Elevator bucket bolt set · 30 · Foundry Spares — 10004590 Filter bag 160 x 3000 · 120 (20 blocked) · Air Systems — 10004600 Sieve mesh panel 6 mm · 3 · Foundry Spares — 10004610 V-belt B-68 · 12 · Belt Centre — 10004620 Electrical contactor 3P 100 A · 2 · ABC Electricals — 10004630 Hydraulic hose 1/2" 1.2 m · 2 · Hydraulic Centre — 10004640 Motor 15 kW 4 pole · 0 · ABC Electricals.
SAP export not yet added (823): 10004650 Coupling element, jaw · 10004660 Proximity sensor M18 · 10004670 Cotton waste · 10004680 Pressure gauge 0-16 bar.
Demo SAP numbers: `PR 3100045871`, `PR 3100045902`, `PO 4500128811` (1257–1258). Plans P01–P28; SOP numbers `SOP-MNT-001`…`028`; demo docs uploaded by `u2` on `2026-11-02 10:00`.

---

## 6. Dead / disabled code paths

| Code | State | What it would do / does |
|---|---|---|
| `LEGACY_WO_AUTOMATION = false` (1324) | Disables only the per-render call `autoFlow() + runSLA()` in `render()` (1325). | — |
| `autoFlow()` (1151–1158) | **Still called at load (1263)** and after two legacy work-order actions (2138, 3233). | Moves `registered` → `material`; runs `checkMat`; if parts free → `autoWO()` creates the WO number, moves to `planned`, logs `All parts in stock: work order created automatically. Pending manager approval` / `… Ready to schedule (<type> needs no approval)` and emails `Work order pending approval` (to `reg` recipients) or `Work order ready to schedule` (Maintenance Engineer, Supervisor); if still short 2 days before due → logs `Escalated: parts still short 2 days before due` and emails `Material shortage: urgent`. |
| `runSLA()` (1228–1236) | Never called now. | Per stage SLA: planned 24 h (`to approve`/`to schedule`), validation 24 h (`to close`), breakdown without tech 15 min (`to respond`), assigned past date (`not started`), hold past until (`hold overdue`); logs `Escalated: …` and emails `Escalation` to Maintenance Manager (+ Plant Manager when planned > 48 h or Breakdown). |
| `genFromPlans()`, `runNotices()`, `runOverdue()` (1112, 1201, 1237) | **Called at load (1263)**. | Create legacy requests for plans due within lead time (email `Maintenance reminder`), send plant notices for the old list (comm names as alert), email `Work order overdue` once per old WO. |
| `UTV.mail`, `S.mailCfg` | Never shown / never read. | Mail delivery settings. |
| `MTV.proc`, `procDialog`, first `VIEWS.mat` (2264), `MTV.avail` | Never reached (VIEWS.mat redefined at 2987). | Procurement tracking. |
| `data-lgp` presets (2836) and `pre` list (2798, `Today` / `Last 7 days` / `Last 30 days`) | No buttons rendered. | Quick date ranges for the Email log. |
| All work-order, plan, dashboard, calendar, analytics, equipment views | Redirected to `mnt/index.html` inside MyOrbix; live only standalone. | — |

**Contradiction with DEVELOPER.md §9 ("Opening Master Data now sends no email", "no longer raises, reminds about or escalates its own list")**: because of line 1263, each load of legacy.html (Master Data, Users & alerts frame, the hidden seed frame) can add legacy requests and email-log entries (`Maintenance reminder`, `Work order pending approval`, `Material shortage: urgent`, plant notices, `Work order overdue`) about the old 96-order list. They are only logged (legacy has no `mailApi` call), but they appear in Administration › Alert email log next to the real ones. DEVELOPER.md also cites the flag at "line 1309"; it is at 1324.

---

## 7. UI design

- Design brief in the CSS comment (10–14): `VOICE plant software, calm and exact, like a good ERP object page` · `COLOUR MyOrbix white and grey, olive-lime only for the primary action and the active place; red/amber/green only for status` · `TYPE Inter, 13.5px tables, tabular numbers; LAYOUT top bar, left section list, dense content`.
- Tokens (`:root`, 15): `--bg #F2F4F6`, `--pn #fff`, `--ink #18212B`, `--mut #5D6875`, `--faint #8A949F`, `--ln #DCE2E8`, `--ln2 #C3CCD5`, `--pri #5F7B17` (olive), `--pri2 #4C6312`, `--sel #EEF3E1`, `--red #B42318`, `--amb #8A5A00`, `--grn #2F7A33`, `--blu #1F5FA8`, `--hov #F6F8FA`.
- Other colours used in this scope: selected/on tiles `#F3F8E8` with `#5F7B17` border; Admin lock box `#EEF4FF` / text `#1F4FA8`; email chips `#EEF3FA` / `#B8CDE8` / `#1F5FA8`; summary box `#F7F8FA` with 3 px `#5F7B17` left bar; muted text `#6A6D70`, `#667085`, `#98A2B3`; borders `#E5E8EC`, `#D5D9DE`, `#C9CFD6`; table header band `#FAFBFC`; success toast `#027A48`, other toasts `--ink`; dialog backdrop `rgba(15,23,32,.42)`; info boxes `.blk` `#FAFBFC`, warning `#FFF8EB`/`#EBD7A8`, error `#FDF1F0`/`#F0C6C2`. ERP grid (3523–3541): header `#EEF0F3`, status colours `#0A6ED1`, `#B45F06`/`#E9730C`, `#BB0000`, `#107E3E`, `#6A6D70`. `.c-red`/`.c-amb` are defined twice (197: `#c62f22`/`#b25e00`; 284: variables) — the later wins.
- Fonts: Inter 400–700 from Google Fonts, but `assets/frutiger.css` (21 Dec) forces `"Frutiger", … "Segoe UI","Helvetica Neue",Arial,sans-serif` with `!important` in a cascade layer on everything, so Inter is effectively overridden (Frutiger itself is not bundled; `@font-face` rules are commented out).
- Sizes: body 14 px/1.5; h1 24 px (22 px forced inside `#main`); tables 14 px cells, 12.5 px headers; notes 12.5 px; buttons 36 px high (small 30 px), 13.5 px, weight 600.
- Layout: sticky 56 px top bar (44 px embedded); grid side 256 px + content (`main` padding 22px 28px 60px, max-width 1500 px); one column under 900 px; dialog max 760 px (wide 1040 px), top 5vh; toast top 68 px centred, 2.6 s.
- Square corners everywhere: `*{border-radius:0!important}` (3448, 3543), except stepper circles.
- Accessibility: `:focus-visible` 2 px olive outline; reduced-motion respected; roles on dialog/toast; many `aria-label`s.

---

## 8. Inconsistencies, bugs, leftovers

Visible "ORBIX" (should read MyOrbix per DEVELOPER §12.1, the rename missed these because they sit in JS strings):
- 2753 `Everyone who uses ORBIX. Each person's role decides …` (Users only-view sub-line).
- 2775 `Admin always has every page and action in ORBIX. This cannot be changed.` (Role configuration).
- 1917 and 1953 `Not done before in ORBIX.` (legacy plan pages, standalone only).
- (2804 is a code comment only.)

"Sandman": none in legacy.html. "DISA" (a real moulding-machine brand, Norican/DISA): visible equipment IDs `DISA-1`, `DISA-2`, `DISA-3` in seed data (787–789) and in plans, work orders, condition C3, `IMG` map (834–835, 876, 903–904, 913–917, 927, 930, 936, 951, 1004, 1046, 1048); internal Studio block types `dl_disa_moulding_line_only`, `dl_disa_pouring_unit` (974).

Functional problems:
1. Line 1263 runs legacy automation at every load (§6) — contradicts DEVELOPER §9 and fills the shared email log with old-list mails.
2. Line 965 resets the roles of the `val` and `short` alerts on every load — edits in Event alerts are silently undone.
3. Any version mismatch (`v !== 5` or `demo !== '11dec-a'`, 898) re-seeds the whole store, wiping users/roles/alerts edited in Administration.
4. Users & alerts permissions use the hard-coded `can('admin')` (Maintenance Manager/Engineer/Admin), not Role configuration.
5. No guard against deactivating/demoting the last Admin; no user delete; role delete, team delete without confirmation; roles cannot be renamed; deleted roles stay in alert lists.
6. Types: renaming a type breaks the link from plans/work orders (looked up by name, `TY`, 1077); no code/name uniqueness check; the note promises deletable non-starter types but no delete exists; footnote says "five starting types" while six are seeded (name locked only for the first five). Plans P22 and P27 use type `Lubrication`, which is not in the type master.
7. Toast colour: `TOAST_W` (758) only marks some warnings dark; `Not a valid email: …` and `That role already exists` show in the green success colour.
8. Role list shows `N pages` counting the hidden `pa` key, while the detail shows `x of 9` — e.g. Maintenance Manager "9 pages" vs "8 of 9".
9. Titles differ: shell bar `User management` vs page h1 `Users`; full-page tab `Role configuration` vs only-view `Role & access`; DEVELOPER §10.2 calls it "Users & roles". Full-page sub-line still says `One user list for maintenance.` though the list now controls the whole app.
10. `What each role can do` table is fixed text and disagrees with defaults (e.g. Plant Manager is "read-only" but has the `approve` action; Store Manager has `stage1`).
11. Procurement note (2321) lists four roles for shortage mails; the `short` event has two.
12. Email log footnote `In this preview emails are listed here, not sent.` is wrong once `mailApi` is set in `orbix-config.js` (the Maintenance module then posts them).
13. No working on/off switch for emails in this page (`mailCfg.on` unused); event alerts have no per-alert switch.
14. Recipient summary reads `N + recipients` when the department option is on.
15. Upload accepts `.doc` but the viewer cannot preview `.doc`; label says "Word (.docx)".
16. Print toast appears after every print click, even when printing worked.
17. Two email regexes differ (2829 vs 2852); user ids `u<n><random>` and team ids `T<Date.now()%100000>` can collide.
18. `#who` select excludes Admin, so standalone with `orbix-mnt-v2-who = u12` (the shell's Admin) the select shows no matching option.
19. The seed frame is a full app load (≈ 485 KB plus sync attempts with the Studio frame for up to 60 s, though the frame is removed after 800 ms).
20. DEVELOPER.md line references are stale (flag at 1324, not 1309).

---

## 9. Libraries and assets used by legacy.html

| File | What | Used for |
|---|---|---|
| `app/mnt/lib/pdf.min.js` (320,004 B) + `pdf.worker.min.js` (1,087,212 B) | Mozilla pdf.js 3.11.174, Apache-2.0 | Render SOP PDFs page by page into canvases in the document viewer. Lazy-loaded. |
| `app/mnt/lib/mammoth.browser.min.js` (642,194 B) | mammoth.js (BSD-2) | Convert uploaded `.docx` SOPs to HTML for preview. Lazy-loaded. |
| `app/assets/frutiger.css` | Frutiger font stack, forced app-wide | Typeface (overrides Inter). |
| `app/assets/myorbix-lockup-light.png` | Full logo lockup (mark + My + ORBIX + BY MPM INFOSOFT), 3× transparent PNG | Top bar brand (standalone) and printed work-order header. |
| `app/mnt/img/*.webp` | BE-1, CD-1, DC-1, MLD (all DISA lines), MUL-1 (MX-1), PS-1, PU-1 (POUR-1), SO-1 | Equipment pictures when the Studio drawing is not available; PUMP-001, CMP-01, EOT-02 fall back to line icons or `No drawing`. |
| `app/mnt/sop/SOP-MNT-001…028.pdf` (≈ 3 KB each) | Demo SOP PDFs | Preview target for plan/work-order SOP documents. |
| Google Fonts Inter | Web font | Declared, but overridden by frutiger.css. |
