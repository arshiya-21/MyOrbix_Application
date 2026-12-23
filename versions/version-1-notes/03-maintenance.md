# 03 · Maintenance module (`app/mnt/index.html`) — full reference

Source studied: `C:\Users\gokul\Desktop\ORBIX\versions\version-1\app\mnt\index.html` (2,426 lines, 466 KB; line 431 is a 125 KB embedded seed JSON, line 887 carries an 8 KB base64 logo). Also read: `DEVELOPER.md` §1, 3, 5, 6, 9, 10.2, 11; `server/stock-allocation.js`; `server/stock-allocation.test.js`; the role defaults in `app/mnt/legacy.html:1022-1027`; `ORBIX_ROLE`/`ORBIX_USER` in `app/index.html:1433-1443`; `app/assets/frutiger.css`.

All quoted UI text is verbatim (punctuation kept). `${…}` marks a value filled in at run time. `[…]` marks an optional part. File references are `index.html:<line>` = `app/mnt/index.html` unless stated.

---

## 0. How the file is built (orientation)

| Lines | Block |
|---|---|
| 1-10 | `<head>`: `<title>MyOrbix · Maintenance</title>` (6). A `claude:search` meta description (7): "A preventive maintenance module for a foundry or plant: register equipment, add PM plans to each machine by calendar days or running hours, and run the work orders they create through material check, approval, assignment, checklist execution and closure. Shows a dashboard of PM compliance, overdue jobs and technician workload. Similar to a CMMS or SAP PM maintenance planner." Google Fonts: Inter 400–700 and IBM Plex Mono 400–600 (10). |
| 11-147 | Base design system "MPM Maintenance design system" (comment at 12). |
| 149-199 | "MyOrbix theme layer (11 Dec)" — overrides colours, radius, nav. |
| 201-236 | "MyOrbix dashboard blocks" (`.od-*`). |
| 238-416 | Calendar, workload, inventory, equipment health, dialogs, pagination, tabs. Line 415: `*,*::before,*::after{border-radius:0!important}` — "11 Dec: square corners on every page". |
| 417-427 | Automatic stock check bar `.mc-*` (16 Dec). |
| 428 | `../assets/frutiger.css` (21 Dec font). |
| 431 | `<script type="application/json" id="orbix-seed">` — sample plant. |
| 432-499 | Browser-only data store (`ORBIX_SVC`: db, user, assets, downloads). |
| 502 | `<div id="app">` placeholder text: "Loading maintenance module…" |
| 503-2194 | The application (helpers, state, domain, views, actions, events, boot). |
| 2195-2253 | "MyOrbix shell bridge (11 Dec)" — embedded layout, old page names, pagination, counts. |
| 2254-2264 | Equipment clean-up against the Digital Loop (see §8, serious). |
| 2266-2286 | "Equipment Hub = every machine on the Digital Loop" sync. |
| 2288-2310 | Sample specification filler. |
| 2312-2318 | SOP PDF auto-attach (SOP-MNT-001…028). |
| 2321-2371 | MyOrbix date picker (replaces browser calendar). |
| 2372-2381 | Calendar drag and drop. |
| 2383-2406 | Condition parameters CSS + live colouring. |
| 2407-2424 | Accessibility (16 Dec). |

Rendering model: one global state `S` (533-536); `render()` (875) rebuilds `#app` innerHTML from `view()` (939); every clickable element has `data-act="<name>"` dispatched to object `A` (1797-2059) by one click listener (2097-2104). Inputs use `data-f` (form field), `data-wf` (work-order field, saved on change), `data-wfil` (work-order filters). Rendering is deferred while the user is typing or holding the pointer (`typing()`/`tryRender()`, 864-871).

---

## 1. Routes (page keys), headings, sub-labels, tabs

Route switch: `view()` at 946-947. The small label above headings is `.crumb`. Headings are `<h1>`. Sub-text is `.sub`.

| Route key | Function | Crumb (above heading) | Heading `<h1>` | Sub-text (verbatim) | Tabs / view switch |
|---|---|---|---|---|---|
| `dash` (default) | `vDash` 974 | — | `Command Centre` | `Plant 1 · ${dd-Mon-yyyy} · ${my name}[, ${role}]` (1013) | none |
| `dash` for a technician | `vTechDash` 958 | `Technician` | `Good day, ${tech name}` | `Your assigned work. Start a job, tick every step, record readings and upload the report.` | none |
| `eq` | `vEq` 1051 | `Asset Performance · Maintenance` | `Equipment` | `Every PM plan belongs to one equipment. Open an equipment to register or change its plans.` | none |
| `eqd` (id) | `vEqD` 1126 | back link `‹ Equipment Hub` | `${name}` + tag | `${area}[ · ${loc}][ · ${make}][ · SAP ${sap}]` | `PM plans` · `Work orders & history` · `Health & QR` |
| `eqf` (id?) | `vEqF` 1070 | back link `‹ Equipment` or `‹ ${name}` | `Register equipment` / `Edit equipment` | — | — |
| `plans` | `vPlans` 1218 | `Asset Performance · Maintenance` | `Maintenance Plan` | `New plans need approval before they create work orders. To add a plan, open the equipment.` | filter pills |
| `pf` | `vPF` 1269 | back link `‹ ${equipment name}` | `Register PM plan` (new only; edit shows no h1) | `for ${name} · ${tag}` (new) / `${name} · ${tag} · ${status chip}[ · approved by ${name}]` (edit) | — |
| `wos` | `vWOs` 1359 | `Asset Performance · Maintenance` | `Work orders` / `My work orders` (technician) | see §2.6 | `Work orders` · `Material shortages` (not for technicians) |
| `short` | `vShort` 775 | `Asset Performance · Maintenance` | `Work orders` (same head as `wos` so tabs do not move) | same as `wos` | same tabs, `Material shortages` selected |
| `wo` (id) | `vWO` 1471 | back link `‹ Work orders` | `${num} · ${task}` | see §2.8 | stage stepper |
| `cwo` | `vCWO` 1450 | back link `‹ Work orders` or `‹ ${eq name}` | `New work order` | — | — |
| `my` | `vMy` 1321 | `Technician` | `My work` | `Work orders assigned to you. Start the job, tick every step, record readings, then submit for closure.` | — (no link reaches this route; see §8) |
| `stock` | `vStock` 1388 | `Asset Performance · Maintenance` | `Inventory` | `${n} parts · ${n} need restock · ₹${value} stock value. Quantities come from SAP; work orders reserve parts here automatically.` | part side panel: `Details` · `Used on` · `Purchase` |
| `cal` | `vCal` 1630 | `Asset Performance · Maintenance` | `Maintenance calendar` | `Every maintenance task by day: work orders and PM plans due. Drag a task to another day to reschedule it.` | `View` select: `Task calendar` / `Technician view`; segmented `Month` / `Week` |
| `load` | `vLoad` 1680 | link `‹ Work orders` | `Maintenance calendar` | `Who is doing what, which day. 8 h a day, Monday to Saturday.` | same `View` select |
| `masters` | `vMasters` 1718 | `Data Management` | `Master data` | `Lists used in the equipment, PM plan and work order forms.` | — (inside MyOrbix the shell redirects `masters` to `legacy.html`, 2205) |
| `io` | `vIO` 1730 | `Data Management` | `Data Integration` | `Download records as CSV for Excel or SAP, or load equipment and stock in bulk.` | — |
| `users`, `set` | `vUsers` 1567 | `Administration` | `Users and roles` | `One role per person. Each work order step only works for its role.` / `Only the owner or an editor of this module can change roles.` | role filter pills |
| `audit` | `vAudit` 1752 | `Administration` | `Audit Log` | `Every action on work orders and plan approvals, newest first. Kept with each record.` | — |
| `system` | `vSystem` 1764 | `Administration` | `System Settings` | `Module information and data reset.` | — |
| (no equipment) | `vEmpty` 949 | — | `Set up preventive maintenance` | `Start by registering your equipment, then add PM plans to each one. Work orders are created automatically when a plan falls due.` | — |

Role gate (942): routes map to modules `MM={dash,eq,eqd,eqf→eq,plans,pf→plans,wos,wo,cwo,my,load,short→wos,stock,io,users,set→users}`. If the role cannot open it:
- Heading `No access`, text `Your role (${role}) cannot open ${module label}. Ask an administrator to add it in Users and roles › Role master.`

Module labels used there (`RM_MODS`, 549): `Overview`, `Equipment`, `PM plans`, `Work orders`, `Store stock`, `Import / Export`, `Users and roles`.

Loading/empty texts: `Loading maintenance data…` (943). `Something went wrong drawing this screen.` + button `Back to overview` (878). Banners (923-928): `Can't reach the maintenance data yet. Showing nothing until it connects.` · `Still loading the latest data — figures may be out of date.` Boot error (2177): `The maintenance data store is not available in this view. Sign in to claude.ai to use the module.`; load error `Could not load ${collection} (${code}).` (2182).

### 1.1 Module's own side menu (rail) — only visible when opened outside MyOrbix

Hidden when embedded (`body.emb .rail{display:none}`, 407). Text (886-902):
- Brand: logo image, word-mark image `../assets/myorbix-word-dark.png` alt `MyOrbix by MPM Infosoft`, sub-label `MAINTENANCE`.
- `Overview`
- Section `Maintenance` (collapsible, count = pending plans + overdue): `Equipment`, `PM plans` [blue count of pending plans], `Work orders` / `My work orders` [blue `${n} new` with title `New assignments`, else red overdue count]
- Section `Data Management` (count = holds): `Store stock` [amber hold count], `Master data`, `Import / Export`
- Section `Administration`: `Users and roles`, `Activity log`
- Footer card: initials avatar, name or `Not signed in`, role or `No role yet`[` · test`][` · view only`]. A disabled "Test as role" block remains in code (`false&&…`, 901): `Test as role`, `My real role`, `Technician`.

Note the rail says `Activity log` while the page heading is `Audit Log`, and the rail says `Overview` while the page heading is `Command Centre`.

### 1.2 Top bar (always shown, also embedded; hidden only with `?only=dash`)

(904-906)
- Search input placeholder `Search equipment, work orders, PM plans`, aria-label `Search`. `/` key focuses it (2137); Enter opens first hit; Escape blurs.
- Dropdown when empty: heading `Type to search`, help `Equipment tag or name, work order number, task or technician.` No hit: `No matches.` Groups: `Equipment` (max 5), `Work orders` (max 6, newest first, chip shows stage, "Material check · Hold (shortage)" shortened to `Hold`), `PM plans` (max 4).
- Right side: amber chip button `${n} on material hold` (→ Material shortages tab); red chip `${n} overdue` (→ Work orders filtered "Overdue"); today's date `toLocaleDateString('en-IN',{weekday:'short',day:'2-digit',month:'short',year:'numeric'})` e.g. `Mon, 21 Dec 2026`.

### 1.3 Toast

Bottom-centre dark pill with a green dot, `role="status"`, disappears after 4.5 s (873, 115-117, 193).

---

## 2. Page-by-page visible text

### 2.1 Command Centre (`dash`, 974-1048)

Shown first: if there are no plans and no work orders, a yellow hint card (1012): `No PM plans or work orders yet.` `The dashboard fills in once plans are added, or you can load the demo data.` Button `Restore sample data` → confirm text `Replace the data in this browser with the sample?` buttons `Yes, restore` / `Cancel`.

Header: `Command Centre`; sub `Plant 1 · 21-Dec-2026 · R. Senthil, Maint. Manager` (pattern); right button `Equipment ›`.

**Flow row — 5 coloured stat cards** (`.od-flow`, buttons; a `›` sits between cards). Label (uppercase mono), icon, big number, sub-line:

| # | Label | Number | Sub-line | Click |
|---|---|---|---|---|
| 1 | `Planned maintenance` | active plans | `${due-7d + overdue} due in 7 days[ · ${n} not released]` | PM plans |
| 2 | `Material check` | WOs at stage 1 | `waiting for parts[ · ${n} short]` (short in a dark pill) | Work orders, stage 1 |
| 3 | `Work orders` | stage 2 | `pending approval` | stage 2 |
| 4 | `Assigned work` | stage 3 + 4 | `${n} in progress[ · ${n} late]` | stage 3 |
| 5 | `Closure` | stage 5 | `to review` | stage 5 |

Card gradients (267): 1 `#4F46E5→#6366F1`, 2 `#C2410C→#EA580C`, 3 `#7C3AED→#8B5CF6`, 4 `#0369A1→#0284C7`, 5 `#047857→#059669`; white text; hover lifts 2 px.

**Today's maintenance plan** (card, 1023): header pills `${n} job(s)`, `${n} technician(s)`, `${h} h work`, `${h} h downtime`. Table columns: `Equipment` · `Work` · `Technician` · `Status`. Rows = stage 3/4 jobs whose planned (or due) date is today or earlier. Work cell: task, then work-order number (blue mono) · type. Status coloured text = stage label; red under it `Overdue N d` / `Today` / `In N day(s)`. Empty: `No job planned for today.`

**Decisions needed today** (1026) with dark count badge. Each row: icon, `${n} ${noun}`, action text, role, link `${verb} ›`:

| Count | Noun | Text | Role label | Link |
|---|---|---|---|---|
| stage 2 | `work order(s)` | `to approve and assign` | `Maint. Manager` | `Approve ›` |
| stage 5 | `finished job(s)` | `to review and close` | `Maint. Manager` | `Close ›` |
| short lines | `part(s) short` | `for ${n} work order(s)` | `Store` | `Follow up ›` (→ Material shortages) |
| pending plans | `PM plan(s)` | `waiting for approval` | `Maint. Manager` | `Review ›` |
| stage 0 | `planned work order(s)` | `to release to material check` | `Planner` | `Release ›` |

Empty: `Nothing waiting for a decision.`

**Maintenance status** (the only chart, 1031-1035): header `Maintenance status` + `open work by stage`. SVG donut 160×160 (R 58, stroke 24, 2.5 gap), centre big number + `open jobs`; aria-label `${n} open work orders by stage`. Legend rows: colour square, stage, count, %. Segment colours: Planned `#6366F1`, Material check `#EA580C`, Approval `#8B5CF6`, Assigned `#0284C7`, In progress `#38BDF8`, Closure review `#059669`; empty track `#EEF0F3`. Footer: green square `Completed this month` + count.

**Upcoming maintenance** `next 14 days` with link `Calendar view ›` (1036). Rows: equipment photo tile, name, `${task} · ${dd-Mon-yyyy}[ · not raised yet]`, right pill `Overdue N d` / `Today` / `In N day(s)` (amber when ≤1 day). Max 6. Empty: `No maintenance due in the next 14 days.`

**Recent work orders** + link `View all` (1041): columns `Number` · `Equipment and work` · `Stage` (coloured dot + label). 4 newest not-closed.

**Material shortages** `from store stock` (1044): columns `Material` · `Short` · `For` · `Needed by` · `Status`; material shows `SAP ${code}`; status red `Shortage raised` (if notifiedAt) else `Short`. Max 4. Empty: `No material short.`

Stage text colours in tables (`STC`, 1009): Planned `#98A2B3`, Material check `#E3A02F`, Approval/Assigned/In progress `#2F6BC4`, Closure review `#1B3A66`, Closed `#2F7A33`, short `#B42318`, cancelled `#98A2B3`.

### 2.2 Technician home (`vTechDash`, 958-973)

Heading `Good day, ${name}`; button `Open my work orders`. KPI cards: `New assignments` (`approved, not started`, blue when >0), `In progress` (`started by you`), `Overdue` (`past due date`, red when >0), `Planned work` (`${h} h`, `on open jobs`), `Submitted this month` (`for review or closed`). Card `To do`: columns `Work order` · `Equipment · task` · `Planned` · `Status`; status chips `New · ready to start` (info) / `In progress` (warn); red `Overdue N d`. Empty: `Nothing assigned to you right now.`

### 2.3 Equipment list (`eq`, 1051-1067)

Search placeholder `Search tag, name or process` (aria `Search equipment`). Select label `Process` with `All processes` + each area; link `Clear filter`. Table (min 820 px): `Tag` · `Equipment` · `Process` · `Criticality` · `PM plans` · `Next PM` · `Status`. Equipment cell: photo tile, blue name, make. Criticality chip `A`(red)/`B`(amber)/`C`(grey). Status = worst plan status (see §4.7), or `No PM plan`. Empty: `No equipment matches.` Process sort order fixed: `Sand preparation`, `Sand muller`, `Moulding`, `Pouring`, `Shakeout`, `Return sand & cooling`, then others A–Z (1049, 1053). Pagination 10/25/50 (§6.6).

### 2.4 Equipment detail (`eqd`, 1126-1161)

- Not found: `This equipment no longer exists.` + `Back to register`.
- Buttons: `Edit` (role eq), `+ Register PM plan` (role plan).
- Photo card: photo or camera icon `No photo` + `Add photo` (goes to Edit; the edit form has no upload control — §8).
- `Specification` card: key/value list, or `No specification recorded.` + `Add specification`. Sub-block `Condition parameters` + count + link `Edit`/`Add`; table `Parameter` · `Unit` · `Min` · `Max` · `Warning band` (`± n`); empty `No condition parameters yet.`
- Strip (`.eqs`): `Criticality` chip (`A · Production stops` / `B · Reduced output` / `C · No direct impact`); `Running hours` *source · date* + `${n} h` + input placeholder `New reading` (aria `New meter reading`) + `Update`; `PM plans` n + `${n} active`; `PM compliance · 90 d` `${n}%` or `—` + `${n} open WOs`.
- Tab `PM plans`: `PM task` · `Type` · `Trigger` · `Last done` · `Next due` · `Status`; task sub-line `${assembly} · ${h} h[ · shutdown[ ${h} h]]`; next due sub-line `${h} h left` / `reached`. Empty: `No PM plan yet for this equipment.` + `Register the first PM plan`.
- Tab `Work orders & history`: `Work order` (+kind) · `Task` (+findings) · `Due` · `Closed` · `Stage`. Empty `No work orders yet.`
- Tab `Health & QR` (`eqHealth`, 1164-1188): `Life and health` + chip: `Action needed` (`Open breakdown on this machine.` or `${n} job(s) past due.`), `Watch` (`Next maintenance today.`/`in N d.`), `No plan` (`No active PM plan yet.`), `Healthy` (`Keep the plan as it is.`); live run chip `Running`/`Stopped`/`No data`. Figures: `Age` (`N yrs`), `Last preventive`, `Last breakdown` (`None`), `Jobs closed · 12 mo`, `Breakdowns · 12 mo`, `Downtime · 12 mo` (`N h`), `Availability` (%), `MTBF` (`N d`), `MTTR` (`N h`). `Live readings` `from the Digital Loop` (max 8) or `No readings bound to this machine yet.` QR panel: `Machine QR` / `Same as the QR card`, else `QR shows when the Digital Loop is loaded.` Formulas: operating hours/year = 365 × hpd (default 20); availability = (opH − downtime)/opH; MTBF = (opH − dt)/breakdowns/hpd days; MTTR = mean actual (or planned) hours of breakdowns.

### 2.5 Register / Edit equipment (`eqf`, 1070-1117)

Cards `Equipment photo` (placeholder `No photo yet`) and `Identification`:
- `Equipment tag *` placeholder `e.g. DC-1` (locked when editing)
- `Equipment name *` placeholder `e.g. Dust collector ID fan`
- `Area` select (settings areas)
- `Location / line` placeholder `Optional`
- `SAP equipment number` placeholder `Optional`
- `Criticality` pills: `A · Production stops`, `B · Reduced output`, `C · No direct impact` (default B)

Section `Specification` (SPEC, 1068): `Manufacturer` (`e.g. Küttner`), `Model` (`e.g. SM-2500`), `Serial number`, `Commissioning date` (date), `Motor power (kW)` (`e.g. 75`), `Voltage (V)` (`e.g. 415`), `Speed (rpm)` (`e.g. 1480`), `Capacity` (`e.g. 2.5 t/batch`), `Weight (kg)`, `Supplier / OEM contact`, `Warranty until` (date).

Section `Other specifications`: rows key/value with `×` (aria `Remove`); inputs `Parameter` (`e.g. Bearing (DE)`), `Value` (`e.g. 6312 C3`), button `Add`.

Section `Condition parameters`: help `What the technician measures on this equipment after maintenance. They appear on every work order for it; values below Min or above Max show in red. Warning band: how close to a limit counts as "near limit" (amber), in the same unit.` Inputs: `Parameter` (`e.g. Bearing temperature (DE)`), `Unit` (`Select` + units `°C, bar, psi, kPa, mm, µm, A, V, kW, rpm, Hz, mm/s, g, %, kg, N·m, L, L/min, s, min, h`), `Min` (`—`), `Max` (`—`), `Warning band` (`optional`), `Add`. Empty: `No condition parameters yet. Add one below.` Validation toast `Min cannot be greater than Max.`

Section `Running hours`: `Running-hour source` (`Manual meter entry`, `PLC / SCADA tag`, `Not tracked`), `Current running hours`, `Typical running hours per day` (1–24).

Buttons: `Delete equipment` (red, edit only), `Cancel`, `Save changes` / `Save and add PM plans`.

Toasts: `Only a Planner or Maintenance Manager can change equipment.` · `Tag and name are required.` · `An equipment with tag ${tag} already exists.` · `Equipment saved.` · `${name} registered. Add its PM plans next.` · `Delete this equipment's PM plans first.` · `Close or cancel this equipment's open work orders first.` · `Equipment deleted.` · `Enter a meter reading.` · `New reading is lower than the current ${n} h.` · `Running hours updated.` · `${p} added to ${name}.`

### 2.6 Maintenance Plan list (`plans`, 1218-1228)

Pills with counts: `All`, `Awaiting approval`, `Active`, `Paused`. `Process` select + `Clear filter`. Table: `Equipment` · `PM task` · `Trigger` · `Next due` · `Status` · `SOP` · (blank). Task sub-line `${type} · ${h} h`. SOP = red PDF icon (aria `Open SOP ${ref}`, title `Preview ${file}`), or reference text, or `—`. Last column: green `Approve` for pending plans (approver only). Empty: `No plans here.` Pending plans sort first.

### 2.7 PM plan form (`pf`, 1269-1319)

- `PM task *` placeholder `e.g. Gearbox oil change`
- `Maintenance type` (Preventive, Inspection, Lubrication, Calibration, Cleaning, Statutory by default; from Master Data › Maintenance types when present)
- `Sub-assembly` placeholder `e.g. Gearbox, drive motor`
- `SOP / work instruction`: input placeholder `Reference, e.g. SOP-MNT-014 rev 3`; attached file pill with `×` (aria `Remove attached SOP`); button `Attach SOP file` / `Replace file` / `Uploading…`; accepts PDF, .doc/.docx, .xls/.xlsx, images; note `PDF, Word, Excel or a photo, up to 32 MB. Technicians can open it from each work order.`
- Section `Schedule`: pills `Calendar · fixed days` / `Running hours · meter`. Shaded box: `Last maintenance date *` (hint `When this job was last done on ${eq}`; orange border when empty), hours only `Meter reading at last maintenance (h) *` (hint `Current reading ${n} h`), `Every (days) *` / `Every (running hours) *`, `Next due date *` (hint `Last maintenance date + interval` or `Set by hand`, plus red ` · already overdue — a work order is created as soon as it's approved`) / `Next due at meter reading (h) *` (hint `Last maintenance reading + interval` / `Set by hand`).
- Row: `Raise WO before due (days)` / `(h)`; `Late tolerance (days)`; calendar only `Next due counted from`: `Scheduled date (fixed)` / `Completion date (floating)`; `Equipment shutdown` checkbox `Required`/`Not required`; `Downtime (h)[ *]` placeholder `e.g. 2` (disabled `—` when no shutdown).
- Block `Checklist` (count = steps + 2): `Steps the technician ticks off, in order. Lock-out (LOTO) and the test run are added automatically.` Columns `#` · `Step` · `Type` · `Actions`. Fixed rows: 1 `Isolate power and apply lock-out / tag-out (LOTO)` tag `Safety` `Fixed`; last `Restore guards, remove LOTO and test run` `Safety` `Fixed`. Task rows chip `Task`, up/down arrows (aria `Move step up`/`down`), remove. New row placeholder `New step — e.g. Check belt deflection 10–15 mm`, button `Add`. Empty help `No task steps yet. Type a step above and press Add (or Enter). New steps go before the test run.`
- Block `Readings`: `Measurements to record. Values outside the limits are flagged on the work order.` Columns `Parameter` · `Unit` · `Min` · `Max`. New: placeholder `e.g. Bearing temperature`, `Select unit` (same list without `g`), Min `0`, Max `75`. Empty `No readings yet. Add one above, or leave empty if the job has nothing to measure.`
- Block `Condition parameters` (only if equipment chosen): `Set on the equipment. Ticked ones appear on the work order; the technician enters the values after the work. Values outside Min–Max show in red.` Columns `Measure` · `Parameter` · `Unit` · `Min` · `Max` · `Warning band`; add row placeholders `New parameter — e.g. Vibration (DE)`, `Unit`, `Min`, `Max`, `±`. Empty `This equipment has no condition parameters yet.[ Add one above; it is saved to the equipment.]`
- Block `Spare parts`: `Reserved from Store stock automatically at the material check.` Columns `Material` · `SAP code` · `Qty` · `In store`. In-store chip `${n} available` (green if enough, red if not) or `Not in stock list`. New: placeholder `Start typing — e.g. Bearing 6205 2RS` (datalist with `SAP ${code} · ${n} ${unit} available`), `SAP code`, qty; picking a known material fills its SAP code.
- Block `Resources`: `Who is needed, how long the job takes, and its priority for store stock.` `Priority` (Critical/High/Medium/Low; hint `When parts are short, higher priority gets them first[ · default from equipment criticality]`), `Team`, `Estimated duration (h)`.
- Buttons: `Delete plan` (red), `Pause plan` / `Resume plan`, `Cancel`, `Save and approve` (pending + approver), `Save changes` / `Submit for approval`; without rights: `Only a Planner or Maintenance Manager can change plans.`

Validation toasts (1887-1894): `Name the PM task.` · `Enter an interval greater than 0.` · `Enter the estimated downtime.` · `Enter the last maintenance date.` · `Last maintenance date cannot be in the future.` · `Enter the meter reading at last maintenance.` · `Enter the meter reading at which it is next due.` · `Enter the next due date.` · `Only a Planner or Maintenance Manager can change PM plans.`
Result toasts: `Plan saved.` · `Plan saved and approved.` · `"${task}" sent for approval. It creates work orders once approved.` · `Plan approved.` · `Plan paused — no new work orders.` · `Plan resumed.` · `Close or skip its open work order first.` · `Plan deleted.` · `SOP attached — save the plan to keep it.` · `Upload failed. Try a PDF file.` · `File is over 32 MB.`
New plan defaults (1795): type Preventive, calendar, every 30 days, lead 3, tolerance 2, basis fixed, no shutdown, safety on, team Mechanical, 1 h. Switching to running hours sets interval 500.

### 2.8 Work orders list (`wos`, 1359-1387) and tabs

Sub-text: `All work orders. PM work orders are created automatically from active plans; use New work order for repairs, breakdowns and one-off jobs.` Technician: `Work orders assigned to ${name}. New assignments appear here as soon as the manager approves them.`
Buttons: `▦ Workload view`, `+ New work order`.
Tabs (`woTabs`, 773): `Work orders` · `Material shortages` + red count.
Filter card: `Period (due date)` (`Last 7 days`, `Last 15 days`, `Last 30 days` (default), `Last 60 days`, `Last 90 days`, `This month`, `All dates`, `Custom dates` → `From`/`To`); `Stage` (each with count in brackets: `All stages`, `All open`, `Overdue`, `Planned`, `Material check`, `Hold (shortage)`, `Approval`, `Assigned`, `In progress`, `Closure review`, `Closed`, `Cancelled`); `Type` (`All types` + kinds present); `Process` (`All processes` + areas); `Search` placeholder `WO no., equipment, task, technician`; `Reset` (only when changed).
Count line: `${n} work order(s) · due from ${date}|any date[ to ${date}| onwards]`.
Table: `Work order` (number, technician sees `New` chip at stage 3, kind) · `Equipment · task` (name, tag, `${task} · ${trigger or 'X priority'}`) · `Due` (red `Overdue N d`) · `Stage` (chip; stage 1 has an `i` button aria `Material details for ${num}` showing the material tooltip) · `Technician` · `Report` (file icon, `+N`). Empty: `No work orders match these filters.`

### 2.9 Material shortages tab (`short`, 775-792)

If the shared inventory is missing, a hidden iframe `legacy.html?seed=1&v=20261217` creates it (776).
Below the tabs: the stock-check bar (§4.4), then either the panel or `No material shortages. Every open work order has its parts.`
Panel head: `Material shortages` + `${n} part(s) short for ${n} work order(s). Stock goes to the highest priority first, then the earliest date; each work order moves to Approval automatically when its parts are free.` Right: `Update to enter SAP numbers and received quantity` or `Read only for your role`.
Columns: `Material` (name; `SAP ${code}[ · supplier]`) · `Short` (`n unit`, `${n} free`) · `Waiting work orders · queue order` (`1. WO-… TAG · Priority · need n`) · `Needed by` (red when past) · `SAP PR` · `SAP PO` · `Delivered` (red if after needed-by) · `Received` · `Status` chip · `Update` button.
Status when no record: `Shortage raised`.

Update dialog (`shDlg`, 753-764), aria `Update shortage`: title `Update ${PRQ-id}: ${name}`; fields `SAP purchase request number` (placeholder `PR 31000…`), `SAP purchase order number` (`PO 45001…`), `Delivered date` (date), `Received quantity (${unit})`. Summary: `Short ${n unit} · ${n} free · needed by ${date}`; `Waiting, in queue order: 1. ${num} (${prio}, need ${q}) · …` or `No work order is short of this part now.`; note `Received quantity is added to store stock and the stock check runs straight away: it goes to the highest priority first, then the earliest date. In the live system it is read from the SAP goods receipt.` Buttons `Cancel`, `Save` (store roles).
Toasts (1950-1962): `Only the store can update material shortages.` · `Open Store stock once to load the MyOrbix inventory.` · `This part is not in store stock yet. Add it from SAP first, then enter the received quantity.` · `Could not save the purchase record.` · `${PRQ-id} saved[: ${n} ${unit} added to stock — ${list} released to Approval| — re-checked, still short].`

### 2.10 Work order detail (`wo`, 1471-1563)

Technician guard: `This work order isn't assigned to you` / `Technicians only see the work orders assigned to them.` / `Back to my work orders`. Not found: `Work order not found.` + `Back to work orders`.
Header: `${num} · ${task}`; sub `${equipment name tag} · ${kind} · Due ${date}[ · ${trigger}]` + red chip `Overdue N d`. Right (stages 0-3, approver): input `Reason to skip`/`Reason to cancel` + red `Skip this PM` / `Cancel WO`.
Date-change banner (stages 3-5): `Date changed: ${from} → ${to} (${dd-Mon HH:MM})` + technician button `Got it`.
Stepper (7 steps, `STAGES` 521, `ROLES` 522): Planned/`Planner`, Material check (or `Material check · Hold`)/`Store`, Approval/`Maint. Manager`, Assigned/`Technician`, In progress/`Technician`, Closure review/`Maint. Manager`, Closed/(blank).
Card `Next action` — per stage in §3. Without rights: `Waiting for ${the Planner|the Store|the Maintenance Manager|the assigned technician (name)}. You are ${role}|not given a role yet.` View-only: `You have view-only access.`
Card `Checklist` (`${d} of ${t} done`, green bar). Disabled unless stage 4 and assigned tech. Under stages 0-3: `The technician ticks these after starting work.` Empty `No checklist steps.`
`Readings` (label + ` limit ${min} – ${max}`; out of range red border + `Out of limit — note it in findings`); hours plans `Meter reading at completion (h) *`.
`Condition check`: right text `${n} out of limit` / `${n} of ${t} to enter` / `All ${n} entered`; columns `Parameter` · `Limit` · `Value` · `Status`; status words `Below min`, `Above max`, `Near limit`, `In range`, `—`; limit text `a – b unit`, `≥ a`, `≤ b`, `No limit`, `· band ± n`; note `Values in red are outside the acceptable range — note the action taken in Findings.`
`Findings and time`: `Findings / remarks` (placeholder `What did you find? Anything needing follow-up?`), `Actual time taken (h)`.
Right column `Details`: `Technician` (`Not assigned`), `Approved by`, `Planned date`, `Team · est. time`, `Shutdown` (`Required · N h downtime`/`Not required`), `SOP`, `Priority` chip + `from PM plan`, details text, `PM plan last done`.
`Spare parts`: name × qty, `SAP n`, chip `Reserved`/`Short`/`Checking`/`Issued outside store`/`Not needed`/`Not checked`. Empty `No parts needed.`
`Completion report`: files (`Preview ${name}`) with date; upload button `Upload report (PDF or photo)` / `Uploading…` + `Signed service report, photos of the job, test sheet. Up to 32 MB.` (stage 4 tech or stage 5 closer). Empty `No report uploaded yet.` Toasts `Report uploaded.`, `File is over 32 MB.`, `Uploading needs Contributor access to this module.`, `Upload failed[ (code)]. Try a PDF or image file.`
`History`: newest first; text, then `${dd-Mon HH:MM} · ${name|System}[ · ${role}]`.

Material tooltip / stage 1 panel (`stageInfo`, 1338-1358): heading `On hold — material shortage` (red) or `Checking store stock`; right tag `${n} of ${t} short` / `reserved when available`; line `${priority chip} priority · number ${p} of ${n} in the material queue · stock goes to higher priority first, then the earlier date`; table `Material` · `SAP code` · `Need` · `Free` · `Status`; per short line `Reserved first by 1 other work order|N other work orders (higher priority or earlier date)` + folded `Show which`; purchase line `${PR … · PO … · delivered … · n received}` or `No PR / PO yet`, links `Update shortage` and `Resolve without store stock`; resolve form select `Issued outside store (bought locally or issued directly)` / `Not needed for this job`, input placeholder `Reason (goes in the history)`, `Confirm`, `Cancel`. Footer `Store notified ${dd-Mon HH:MM}[ · store note]` and `Moves to Approval automatically when the stock is in · stock re-checked every ${15 min} · last check ${time}.` Bottom always: `${N days|today|1 day} in this stage · last: ${last history text, 48 chars…}`; overdue red `Overdue by N days (due …)`.
Other stage texts: 0 `Planned. Created automatically from PM plan "${task}" (${trigger}).` / `Raised manually as a ${kind} work order.` + `Waiting for the Planner to release it to the store for a material check (N part(s)).` / `for approval (no parts needed).`; 2 `Waiting for Maintenance Manager approval and technician assignment. Material is ready (n: Reserved, …).` / `No parts needed.`; 3 `Approved by ${name|the manager} and assigned to ${tech} for ${date}. Waiting for the technician to start.[ Needs equipment shutdown (N h downtime).]`; 4 `Work in progress by ${tech}. Checklist d of t done.[ Out-of-limit reading: …] Report: uploaded|not uploaded yet.`; 5 `Waiting for Maintenance Manager review. Submitted by ${tech}. Findings: … .|No findings written. N report(s) attached.|No report attached.`; 6 `Closed on ${date}[ · actual time N h]. Findings: …`; cancelled `Cancelled. ${reason}`.

### 2.11 New work order (`cwo`, 1450-1470)

Fields: `Equipment *` (`Choose equipment…`, `TAG · name`), `Type` (Corrective, Breakdown, Preventive (one-off), Inspection, Modification, or Master Data types), `Priority` (Critical/High/Medium/Low; default Medium), `What needs to be done *` (`e.g. Replace worn plough blade found during PM`), `Due date` (default today + 2), `Estimated duration (h)` (default 1), `Team` (default Mechanical), checkbox `Needs equipment shutdown` → `Estimated downtime (h) *` (`e.g. 2`, hint `Production stop needed for this job`), `Details / source` (`e.g. Raised from WO-2026-0012 findings`). Then Checklist, Condition parameters, Spare parts editors (no Readings). Buttons `Cancel`, `Create work order`.
Toasts: `Choose the equipment.` · `Describe the work.` · `Enter the estimated downtime.` · `${num} created at Planned.` Checklist defaults to LOTO + `Carry out the work` + test run when no steps given.

### 2.12 Inventory (`stock`, 1388-1430)

Loading state: `Loading the MyOrbix inventory…`. Button `+ Add material from SAP` → card: `SAP material code` (placeholder `8 digits`, datalist from `SAPX`), status `Type or pick a SAP code. Name and unit come from SAP.` / chip `Already in MyOrbix` / `Not found in SAP` / `${name} · unit ${unit}`; buttons `Add`, `Cancel`. Toast `${name} added from SAP. Set its levels and save.`
Then the stock-check bar; hold banner `${n} work order(s) on hold for material. Stock goes to the highest priority first, then the earliest date; each moves to Approval automatically when its parts are free.`
Filter bar: search `Search part, SAP code, supplier or location`, `All categories`, pills `All`, `Needs restock`, `Out of stock`, `Critical`, `Request raised` with counts.
Table: `Part` (name, code · location) · `Category` · `In stock` · `Reserved` · `Available` · `Min / Max` · `Status` chip `Out of stock`/`Needs restock`/`OK` [+ ` · request raised`]. Empty `No part matches.` Row click selects part.
Side panel (aria `Selected part`): code, name, `category · location`, big box `${n} ${unit} in stock` / `${av} available · ${res} reserved for ${n} work order(s)`; tabs `Details` · `Used on` · `Purchase`. Empty `Pick a part.`
- Details: `Minimum`, `Maximum`, `Reorder qty`, `Unit cost`, `Stock value`, `Criticality`, `Location`, `Supplier`, `Second warehouse`, `Blocked in SAP`; spec text; store: `Update stock in hand (${unit})` + help `After a goods receipt or a store count. Work orders waiting for this part are re-checked straight away.` + `Save stock`; `Edit material` → fields `Category` (Mechanical, Bearing, Electrical, Hydraulic, Filter, Lubricant, Wear part, Fastener, Consumable), `Criticality` (High, Medium, Low), `Minimum`, `Maximum`, `Reorder qty`, `Unit cost (₹)`, `Location` (Mechanical store, Electrical store, Oil store, Main store), `Supplier`, `Specification`; `Save`, `Cancel`, `Code, name and unit come from SAP.`
- Used on: `Plans that use it` (or `Not on any PM plan.`), `Reserved for work orders` (or `Nothing reserved.`), red `Waiting for this part · in queue order` with `need n`.
- Purchase: list `PRQ-…` `need by … · note · PR/PO text` + `Update`, qty + status chip; or `No purchase requests yet.` Raise form: `Quantity (${unit})`, `Needed by` (default today+14), `Note for Stores` (`e.g. second seal for PUMP-001 overhaul`), `Raise request`, `Cancel`. Footer button `Raise purchase request`.
Toasts: `${name} saved.` · `Only the store can update stock.` · `Enter the stock in hand.` · `${name}: stock in hand ${v}. Re-checked ${n} work orders[ — X released to Approval][ — Y back on hold].` · `${PRQ} raised for ${name} × ${q}. Stores creates the PR in SAP.`

### 2.13 Maintenance calendar — Task calendar (`cal`, 1630-1655)

Controls: `View` select, `Process` select (+ `Showing ${p} only · Show all processes`), `Month`/`Week`, `Today`, `‹`/`›`, month title (`December 2026`) or week range. Grid header `Mon`…`Sun`. Day cell: date, `NPD[ · area]` badge (title lists areas/notes), count; chips `TAG task` (max 3, `+N more`). Chip classes: plan (dashed grey), open (blue), prog (green), late (red), hold (amber), done (faded green). Tooltip `${tag} · ${task} · ${label}[ · drag to another day]`; labels: stage name, `Closed`, `PM due · not raised yet`.
Side: `No Production Day` panel (below), day card `${Day} ${date}[ · Today]  ${n} task(s)` or `No maintenance on this day.`; `This month`/`This week` KPIs `tasks`, `late`, `PM not raised yet`, `closed`.
Legend: `PM due (not raised)`, `Open work order`, `In progress`, `Late`, `Material hold`, `Closed`.
Reschedule dialog (aria `Reschedule`): `Reschedule ${num}|PM plan`, `TAG task`, `from → to`; blocks `Pick today or a later day.`; warnings `⚠ Sunday is a day off.`, `⚠ After the due date ${d} + ${n} d tolerance — it will count as late.`, `⚠ Needs a shutdown[ of N h] on a production day.`, `⚠ ${name} would have N h that day (over 8 h).`; ok `✓ On a No Production Day — no production loss.`; `Reason (goes in the history and the email)` placeholder `e.g. Waiting for shutdown slot`; `Who is told`: `• Technician(s): ${names} — sees “Date changed” on the job` / `not assigned yet`, `• Email: people set up for “Work order rescheduled” (Master Data › Event alerts)`, `• Email: Production and the machine’s department (shutdown job)`, or `• Nobody — the PM has no work order yet. The new due date is used when it is raised.`; buttons `Cancel`, `Move to ${dd-Mon}`. Toasts `${num} moved to ${date}.[ N people emailed[, technician notified].]`, `PM "${task}" now due ${d} (was ${d}).`

NPD panel (`npdPanel`, 1667-1678): title `No Production Day` + `How it works`/`Hide help`. Help text: `What: a day the plant (or one area) does not run. Why: machines can be stopped without losing production, so jobs that need a shutdown should be done on it. How: 1. Click the day on the calendar. 2. Mark it as NPD below (whole plant or one area). 3. MyOrbix lists shutdown jobs due in the next 30 days (never moved past their due date + tolerance) — click Move to plan them on the NPD. 4. On approval of a shutdown job, MyOrbix offers the next NPD as the planned date. 5. Email plan to Production sends the list of machines under maintenance that day. Production is told automatically when an NPD is marked. Recipients and timing: Master Data › Users & alerts › Plant communication › NPD announcement / NPD maintenance plan.` Entries `NPD · ${area|Whole plant}` + `Remove`; `${n} job(s) planned in ${area|the plant} · N h stop` or `No ${area|plant} jobs planned on this day yet. Use Move below, or drag a task here.`; `Email plan to Production`/`Resend plan`; `Plan emailed ${time}[ automatically] (N jobs).`; `${date} is a production day.`; form `Whole plant`/areas, placeholder `Reason, e.g. Monthly shutdown`, `Mark ${dd-Mon} as NPD`; `Next NPD: ${date}` `${area} · in N d`; `${n} shutdown job(s) could be done on it:` rows + `Move`; `Move all N to ${dd-Mon}`; `No open shutdown jobs to move.` Toasts: `${d} marked as NPD[ for ${a}][. N people notified.|. Announcement email is switched off.|.]`, `No jobs planned on this NPD yet.`, `NPD maintenance plan email is switched off in Plant communication.`, `NPD plan sent to N people. See Master Data › Email log.`, `NPD removed.`, `${num} planned on NPD ${d}.`, `N shutdown jobs planned on NPD ${d}.`
Approve form NPD hint: `On No Production Day ✓` or `Needs a shutdown · next NPD ${d}` + `Use it`.

### 2.14 Technician view / Workload (`load`, 1680-1717)

Grid: first column `TECHNICIAN`; day headers `Mon 21[ · Today| · Off]` + `NPD`, capacity bar `${h} / ${cap} h  ${%}`, or `${n} job(s) on day off`. Rows per technician: initials avatar, name, `${h} of ${cap} h · ${%}`; job cards `TAG  N h`, task, `👥 names` for crews, pill `Late`/`In progress`/`Assigned`/`Needs approval` + `PM`/`BD`/`CM`; `Free` when empty. Row `Not assigned` `${n} job(s) · waiting for approval`. Legend `Assigned`, `In progress`, `Late`, `Not assigned`, `On a day off`, `Bar at the bottom of a cell = that technician's load for the day (green · amber ≥ 75% · red over 8 h). Click a job to open it.` Side: `This week` (`N h planned of N h`, `team load`, `late jobs`, `on a day off`); `Needs attention`: `${tags} is|are late` `Past due, not closed`; `${n} job(s) planned on a day off` `Move to a working day or confirm overtime`; `${n} job(s) not assigned` `${h} h waiting for approval`; `All clear` `Nothing needs attention this week`; `Free capacity this week`. Bar colours: green `#8FB045`, amber `#E3A02F` ≥75 %, red `#B42318` >100 %. Capacity 8 h (`CAP_H`, 1593), Sunday off.

### 2.15 Master data (`masters`, 1718-1727) — not reached inside MyOrbix (shell opens `legacy.html`)

Cards (`MASTERS`, 529): `Areas` (`Where equipment is located`), `Teams` (`Maintenance teams that do the job`), `PM maintenance types` (`Used in PM plans`), `Work order types` (`Used for new work orders`); read-only text `From MyOrbix Master Data › Maintenance types`; input `Add…` + `Add`; `Only a Planner or Maintenance Manager can change master data.`; toast `Already in the list.`

### 2.16 Data Integration (`io`, 1730-1751) — see §4.9 for formats

Card `Export`: `Work orders`, `Equipment`, `PM plans`, `Store stock` each `${n} records` + `Download CSV`. Card `Import`: `Equipment` / `Store stock`, buttons `Template`, `Choose CSV file`; `Columns: …. Existing tags are updated; new tags are added.` / `Existing materials (same SAP code) get the new on-hand quantity.` Preview: `${label} file: ${n} row(s) ready[, N skipped]`, up to 5 errors, table of first 6 columns × 8 rows, `Import N row(s)`, `Cancel`. Toasts `N equipment|stock record(s) imported.`, `Could not read that file.`, `Download was not saved.`, `Download is not available here.`

### 2.17 Users and roles (`users`, 1567-1591) — legacy page, not used by the shell

Pills `All`, each role, `No role` with counts; search `Search people`. Table `Person` (`You`, role or `View only`, ` · owner, acts as Maint. Manager`) · `Role` select (`No role (view only)` + roles) · `Open jobs`. Add colleague: `Add a colleague who hasn't opened the module yet` (`Type a name`) + `Add as Technician`. Matrix `What each role can do` with columns `Planner`, `Store`, `Manager`, `Tech`, rows: `Register equipment and PM plans`, `Release work orders to the store`, `Update stock, record PR numbers`, `Approve plans and work orders`, `Assign technicians`, `Start job, checklist, readings, report`, `Review and close work orders`; footer `View only: can open every page but cannot act on a work order step. Everyone who opens the module appears in the list.` Toasts `Role saved.`, `Only the owner or an editor can change roles.`

### 2.18 Audit Log (`audit`) and System Settings (`system`)

Audit: search `Search action, work order, equipment or person`; columns `When` · `Work order` (or `PM plan`) · `Action` · `By`; plan approvals appear as `PM plan approved: ${task}`; max 300 → `Showing the latest 300 entries. Search to find older ones.`; empty `No activity found.`
System: KPIs `Equipment`, `PM plans`, `Work orders`, `Stock items`, `Users`. `About`: `Module` `MyOrbix Maintenance · Preventive`; `Your role`; `Work order numbering` `WO-2026-0001`; `Auto work orders` `From active PM plans, at each plan's lead time`; `Material check` `Automatic, against Store stock`; `All data is shared by everyone who opens this module.` `Data reset`: `Restore sample data` (+ `Puts back the demo equipment, PM plans, work orders, stock and users. Replaces what is there now.`), `Deletes all equipment, PM plans, work orders and stock for everyone. Users, roles and master data are kept. This cannot be undone.`, input `Type DELETE to confirm`, red `Delete all data`; non-admin `Only the owner or an editor can reset data.` Toasts `Restoring sample data…`, `All data deleted.`

### 2.19 Empty set-up (`vEmpty`, 949-957)

`Set up preventive maintenance`; buttons `+ Register first equipment`, `Load sample foundry data`; note `Sample data adds 9 foundry machines with PM plans so you can try the full workflow; delete it later from Settings.` Toasts `Still loading — try again in a moment.`, `Data already exists.`, `Loading sample data…`, `Sample data loaded. Work orders due within each plan's lead time are being created.`

### 2.20 Other shared UI

- SOP / file viewer (`sopView`, 1195-1213): dialog with PDF icon, file name, `Download`, `✕` (aria `Close`); `Opening…`; `This file type cannot be previewed here. Use Download.`; `The preview could not be opened. Use Download.` PDF rendered with `lib/pdf.min.js`. Escape closes.
- Date picker (2321-2371): header `‹ December 2026 ›` (click cycles day → month → year view), weekdays `Mo Tu We Th Fr Sa Su`, Sundays red, today outlined green, selected filled `#5F7B17`; footer `Clear`, `Today`.
- Pagination (2221-2244) on every table except Overview, forms and editable tables: `Showing a–b of n`, `Rows` (10/25/50; 5/10/25 on equipment detail and work-order pages), `‹`, page numbers with `…`, `›` (aria `Previous page`/`Next page`).
- Generic error toasts: `Not connected — change not saved` · `You have view-only access to this module, so the change was not saved.` · `Storage is full: …` · `Could not save (${code}). Please try again.` · `Something went wrong.` · `This step is for another role.` · `This step is not available at this stage.`

---

## 3. Work-order lifecycle

### 3.1 Stages and labels

`STAGES` (521): `0 Planned` → `1 Material check` → `2 Approval` → `3 Assigned` → `4 In progress` → `5 Closure review` → `6 Closed`; `stage < 0` = `Cancelled`. A stage-1 order with any `Short` line shows `Material check · Hold (shortage)` (`stageLabel`, 635) and counts as "on material hold". Chip tones `STONE` (523): grey, amber, blue, blue, blue, green, green; short = red; cancelled = grey.

### 3.2 Flow chart

```
                 PM plan active and inside lead window            Manual: "+ New work order"
                 generate()  (on every data load / save)          saveCWO()  any signed-in role
                         |                                         log "Raised (Kind, P priority)[: source]"
                         |  log "Created from PM plan (Every N days) for <eq>"   email reg "New request registered"
                         v                                                  |
   +--------------------------------- STAGE 0  Planned --------------------+
   | PM with parts: generate() moves it straight to stage 1                 |
   |   log "Sent to the store for material check automatically, so its     |
   |        parts are reserved by priority"                                 |
   | Otherwise button (role stage0):                                        |
   |   has parts  -> "Start material check"  -> stage 1                     |
   |                 log "Sent to store for material check"; runs check    |
   |   no parts   -> "Send for approval"     -> stage 2                     |
   |                 log "No parts needed, sent for approval"               |
   +---------------------------------+--------------------------------------+
                                     v
   +------------------------- STAGE 1  Material check ---------------------+
   | autoMaterial() (timer / stock change / "Check now" / "Re-check stock")|
   | per part line, queue order = priority, planned|due date, WO number    |
   |  free >= qty  -> st 'Reserved'  log "Stock check: P × q reserved (F   |
   |                  free, X priority)"                                   |
   |  free <  qty  -> st 'Short'     log "Hold: P short — need q, F free   |
   |                  [after WO…]. Notified to store for procurement"      |
   |                  first time -> email short "Material shortage"        |
   |  lost to higher job -> log "Stock check: P × q reservation given to   |
   |                  WO… (higher priority or earlier date)"               |
   | Store (stock/stage1 rights):                                          |
   |   "Update shortage" -> PR / PO / Delivered date / Received (prq)      |
   |       log on every waiting WO "Store: <part> — PR … · PO … (PRQ-n, s)"|
   |       received increase -> stock + re-check                          |
   |   "Resolve without store stock" -> 'Direct' ("Issued outside store")  |
   |       or 'NotNeeded' ("Not needed")  + reason, "Confirm"              |
   |       log "<part> × q: issued outside store — reason"                 |
   |   "Store note — PR number, expected date" field (w.shortNote)         |
   | every line Reserved / Direct / NotNeeded  ==> automatically:          |
   |   log "All material available and reserved — moved to Approval        |
   |        automatically. Maintenance Manager notified"; email ready      |
   +---------------------------------+-------------------------------------+
                                     v
   +--------------------------- STAGE 2  Approval -------------------------+
   | role approve: choose "Assign technician", "Planned date",             |
   |   "Also assign" crew  -> "Approve and assign" -> stage 3              |
   |   log "Approved and assigned to <tech> for <date>"                    |
   |   log(system) "Sent to <tech>'s work orders"; email asg               |
   | role approve: reason + "Reject" -> stage -1 (cancelReason             |
   |   "Rejected: r"), log "Rejected: r", parts released; PM plan advances |
   +---------------------------------+-------------------------------------+
                                     v
   +--------------------------- STAGE 3  Assigned -------------------------+
   | role assign|approve: "Lead technician" + "Reassign", crew toggles     |
   |   log "Reassigned from A to B" + system "Moved to B's work orders";   |
   |   email asg (body ends "Reassigned from A.")                          |
   | assigned technician: "Start work" -> stage 4, log "Work started"      |
   +---------------------------------+-------------------------------------+
                                     v
   +------------------------- STAGE 4  In progress -----------------------+
   | assigned technician ticks checklist, readings, condition values,     |
   | findings, actual time, report upload.                                |
   | "Submit for closure" enabled only when every step ticked, meter      |
   | entered (hours plans) and every condition value entered              |
   |   -> stage 5, log "Submitted for closure", email val                 |
   +---------------------------------+------------------------------------+
                                     v
   +----------------------- STAGE 5  Closure review ----------------------+
   | role close: "Close work order" -> stage 6                            |
   |   log "Closed" or "Closed; reserved parts issued from store";        |
   |   reserved parts consumed from stock; meter copied to equipment;     |
   |   PM plan advances (completed); no email                             |
   | role close: reason "What to redo, if sending back" + "Send back"     |
   |   -> stage 4, log "Sent back: r"; no email                           |
   +---------------------------------+------------------------------------+
                                     v
                          STAGE 6 Closed: "Raise corrective WO from findings"
                          (opens New work order, source "Raised from WO… findings: …")

 Skip / cancel (stages 0-3, role approve): reason + "Skip this PM" (PM) or "Cancel WO"
   -> stage -1, cancelReason = reason, log "PM skipped: r" / "Cancelled: r",
      reserved stock released; PM plan advances to next due; toast
      "PM skipped. The plan moves to its next due date."
 Stock drop below reservations (stages 2,3 only; stage >= 4 keeps parts):
   -> back to stage 1, Reserved -> 'Checking', log "Stock check: on-hand stock of
      <parts> fell below what was reserved. Reservation given back; moved back to
      Material check", email short
```

### 3.3 Server-side guards inside actions (`A.stage` 1918, and siblings)

| Move | Allowed from | Who (`can`) | Refusal toast |
|---|---|---|---|
| →1 | 0 | `stage0` | `This step is for another role.` / `This step is not available at this stage.` |
| →2 | 0 only (no parts) | `stage0` | `This job needs parts: send it to the store for a material check.` |
| 1→2 | only via `autoMaterial` | — | — |
| →4 | 3 | assigned technician (`can('tech')` = has `work` act, not Admin, and assigned) | as above |
| →5 | 4 | assigned technician; checklist all ticked and meter set | `Finish the checklist and readings first.` (condition values are checked only by the disabled button, not here) |
| approve | 2 | `approveWO` | silent return |
| reject | 2 | `approveWO` | `Only the approver can reject, at Approval.` |
| reassign | 3 | `assign` or `approveWO` | silent |
| skip/cancel | 0–3 | `skip` (= approve) | `Only the approver can skip or cancel, before work starts.` |
| send back | 5 | `close` | `Only the manager can send back, at Closure review.` |
| close | 5 | `close` | silent |
| resolve part | 1 | `shCan()` = `stock` or `stage1` | `Only the store can do this.` / `Only while the work order is in Material check.` / `Enter the reason.` |

Toasts after actions: `${num} approved and sent to ${tech}'s work orders.` · `${num} moved to ${tech}'s work orders.` · `${num} closed. Next PM ${date|at N h|scheduled}.` · `${num} closed.` · `${part}: issued outside store.| not needed.[ ${num} moved to Approval.| Still waiting for other parts.]` · `Stock re-checked.` · `Stock checked: N work order(s) in Material check[, N released to Approval][, N still on hold].`

### 3.4 Who can do what (action keys → roles)

Action keys (`RM_ACTS`, 548): `eq` Register equipment and PM plans · `stage0` Release work orders to the store · `stage1` Material check (store) · `stock` Update stock and material master · `approve` Approve PM plans and work orders · `assign` Assign and reassign technicians · `close` Review and close work orders · `work` Work on assigned jobs (technician) · `meter` Update running hours · `admin` Manage users and roles.

`can()` (585-589): `eq/plan/areas`→eq; `stage0`; `approvePlan/approveWO/skip`→approve; `close`; `assign`→assign or approve; `stage1`; `tech`→work + assigned; `meter`; `stock`→stock or stage1; `admin`; `cwo` (new work order) → any role. `purchase` is not a case, so always false. Admin role name always passes `roleHas` (561).

Roles used in practice come from the shell (`orbix-mnt-v2.roleCfg`, defaults in `legacy.html:1023-1026`):

| Role | Acts | Modules |
|---|---|---|
| Maintenance Manager | eq, stage0, stock, approve, assign, close, meter, admin | dash, eq, plans, wos, stock, io (+ twin, pa, masters) |
| Maintenance Engineer | eq, stage0, approve, assign, close, meter | same + twin |
| Supervisor | assign, close, meter | dash, eq, plans, wos |
| Technician | work, meter | dash, eq, wos |
| Operator | — | dash, eq, wos |
| Store Manager | stage1, stock | dash, wos, stock, io |
| Purchase Manager | — (cannot update shortages) | dash, stock |
| Plant Manager | approve | dash, eq, plans, wos, stock, io, twin |
| Production Manager | — | dash, eq, wos, twin |
| Admin | everything | everything |

Fallback when no roleCfg: `RM_DEF` (551-554) Planner / Store / Maint. Manager / Technician, aliases to Maintenance Engineer / Store Manager / Maintenance Manager / Technician (556).

---

## 4. Rules

### 4.1 PM plan → work order (`generate()`, 826-843; `makeWO()`, 816-824)

Runs after each data snapshot, after saving a plan, approving, resuming, closing, saving a meter reading, loading sample data. For every plan with `status==='active'` and existing equipment:
- Calendar: skip if no `nextDue`; in window when `nextDue − today ≤ lead` days; key = `nextDue`; due = `nextDue`.
- Running hours: in window when `runHours ≥ nextAt − lead`; key = `'h'+nextAt`; due = today + ceil((nextAt − runHours)/hpd) days (hpd default 20).
- id = `pm_<planId>_<key>`; skipped if that id exists, was made this session, or the plan already has an open work order (stage 0–5).
- Work order gets: `num` = next `WO-<year>-NNNN`, kind PM, priority = plan priority, task, type, trigger text, checklist = [LOTO] + plan steps + [test run] unless `safety===false`, readings `label (unit)` with min/max, condition params, spares with `st:''`, stage 0 → 1 if it has parts.
- Also moves any PM work order still at stage 0 with parts to stage 1.
- Then runs `autoMaterial('raised')` 300 ms later.

Frequencies/trigger text (`trigText`, 616): `Every ${n} run h` or `Every ${n} days`. Next date after a job (`advancePlan`, 844-851): completed → `lastDone = today` (hours: `lastAt` = meter or current hours). Hours: `nextAt = max(meter, nextAt) + interval`. Calendar: start from today if basis is `completion` and completed, else from the work order's due key; add interval; for fixed basis keep adding until after today. Skip and reject also advance the plan (not completed).

Plan status chip (`planStatus`, 624-633): `Pending approval` (info) · `Paused` (grey) · with open WO `WO: ${stage}` or `Overdue · ${stage}` (red if late or short) · `Overdue N d` (red) · `Due today` / `Due in N d` (amber, ≤ 7 days) · `Up to date` (green).

PM compliance (`compliance`, 852-861): PM work orders due in the last 90 days up to today, not cancelled; closed ones are on time when closed ≤ due + plan tolerance; open late ones count as misses.

Overdue (`woLate`, 799): stage 0–5 and due date before today.

### 4.2 Priority

`PRIO = Critical, High, Medium, Low` (648). Plan priority (`planPrio`, 650): plan's own value, else equipment criticality A→High, B→Medium, C→Low, else Medium. Work-order priority (`woPrio`, 651): live plan priority if it has a plan, else `w.priority`, else Breakdown → Critical, else Medium. Chip tones: Critical red, High amber, Medium blue, Low grey (653). Queue order (`woSeq`, 655): priority, then planned (or due) date, then number. Note: none of the 28 seed plans has a priority, so seed priorities come from criticality (MX-1, DISA-1/2/3, POUR-1, PUMP-001, CMP-01 → High).

### 4.3 Stock allocation (`autoMaterial`, 686-732; same rules in `server/stock-allocation.js`)

Pool per part = on-hand (SAP stock − blocked). 1) Stages 2–5 keep their `Reserved` lines while stock allows; started jobs (stage ≥ 4) first, then queue order; a stage 2/3 job that no longer fits goes back to stage 1 (lines → `Checking`). 2) Stage-1 jobs (plus those just sent back) in queue order: a line is reserved only if the full quantity is free; otherwise `Short`, with `avail` = free and `by` = work orders that got it first. Lines `Direct`/`NotNeeded` are skipped. All lines OK → stage 2. 3) Save changed work orders; for local (non-shared) stock rewrite `reserved`. Emails de-duplicated in `S.mat.mailed` (`ready:<id>`, `short:<id>`; one clears the other; removed when the job leaves stages 1–5). Only one run at a time (`matBusy`/`matAgain`). Scheduled run that releases jobs toasts `N work order(s) released to Approval — material now in stock.`
Server version tests (`stock-allocation.test.js`, 9 cases, message `All 9 stock allocation tests passed.`): 10 + 8 vs 12 example; same priority earlier date first; receiving stock releases; committed job keeps parts; stock drop sends lowest back; started job keeps parts; part not in stock (avail 0); criticality and Breakdown priority; Direct/NotNeeded take no stock.
Stock consumed on close (`moveStock(w,'consume')`) and released on reject/skip (`'release'`) — these only change `reserved`/`onHand` documents; with the shared inventory, `reserved` is derived anyway.

### 4.4 Timer and the "Automatic stock check" bar (`matBar`, 765-771)

Bar tooltip: `Material-shortage work orders are re-checked against store stock in priority order. When every part is free it is reserved, the work order moves to Approval and the Maintenance Manager is emailed.` Text: `Automatic stock check` · `Every` select (`Off`, `5 min`, `15 min`, `30 min`, `1 hour`; default 15; editable by `stock` or `approveWO`) · `Last ${HH:MM} · ${n} checked · ${n} on hold` (red if >0, green if 0) or `Last —` · `Next ${HH:MM}` or `Timer off · re-checks on every stock or work order change` · `Released ${list} at ${HH:MM}` · button `Check now`. Change toasts: `Stock is now checked every ${label}.` / `Timed stock check off. Stock is still re-checked when it changes.`
Timer (735): every 20 s, runs when `now − lastRun ≥ every × 60 000`. Overdue email check (734): 60 s after load, then every 10 min. NPD auto-plan check on each `settings/npd` snapshot.

### 4.5 Purchase records (`prq`, 736-751, `A.shSave` 1950)

Stored in `orbix-mnt-v2.prq[]`: `{id:'PRQ-0001', code, qty, need, note, status, by, at, pr, po, eta, recv, wos[], upd:{by,at}}`. One open record per part (newest not `Received`). Status (`prqStatus`): `Requested` → `PR raised` (pr) → `Ordered` (po) → `Part received` (0 < recv < qty) → `Received` (recv ≥ qty). Tones: Requested red, PR raised amber, Ordered blue, Part received blue, Received green. Auto-created record note: `Material shortage for WO…, …`. Text form (`prqText`): `PR x · PO y · delivered dd-Mon-yyyy · n received` (adds "PR "/"PO " prefixes if missing) or `${id} · ${status}`. Raise from Inventory: id `PRQ-${count+1}`, default qty max(reorder qty, max − available), need by today + 14.

### 4.6 Emails (`evMail`, 662-671)

Recipients = active users in `orbix-mnt-v2.users` whose role is in the event's `to`, plus event `mails`, plus extra list; written to `orbix-mnt-v2.log` (newest first, max 400: `{t:'YYYY-MM-DD HH:MM', ev, to[], subj, body, wo}`); if `ORBIX_CONFIG.mailApi` is set (default `''` in `assets/orbix-config.js:9`) it is POSTed as `{event,to,subject,body,wo}`. An event with `on:false` sends nothing (this is the switch for "turn off emails"; with `mailApi` empty nothing leaves the browser anyway).

| Key | Name | Default to | Subject | Body |
|---|---|---|---|---|
| `ready` | All materials available | Maintenance Manager | `${num} ready for approval: material available for ${eq}` | `All material for ${task} on ${tag} ${eq} is now in store and reserved (${part × q, …}). The work order moved from Material check to Approval. Priority ${p}, due ${date}.` |
| `short` | Material shortage | Store Manager, Maintenance Manager | `${num} on hold: material shortage for ${eq}` | `${task} on ${tag} ${eq} is waiting for ${part (need q, n free[ after WO…])}; …. Priority ${p}, due ${date}. It moves to Approval automatically when the stock is in.` |
| `reg` | New request registered | Maintenance Manager | `New ${kind lower-case} work order ${num}: ${eq}` | `${task} on ${tag} ${eq}. Priority ${p}, due ${date}.` |
| `asg` | Work order assigned | `Technician (assigned)` + named tech/crew (`techMails`) | `${num} assigned to you: ${eq}` | `${task} on ${tag} ${eq}, planned ${date}.[ Needs equipment shutdown.]` / `… Reassigned from ${name}.` |
| `val` | Work submitted for validation | Maintenance Manager | `${num} submitted for review: ${eq}` | `${tech|The technician} finished ${task} on ${tag} ${eq}. Review the checklist, readings and findings, then close or send back.` |
| `over` | Work order overdue | Maintenance Manager | `${num} overdue: ${eq}` | `${task} on ${tag} ${eq} was due ${date} and is still at ${stage}.` (once per WO per due date, `S.mat.over`) |
| `resched` (`reschedMail`, 1609) | Work order rescheduled | Maintenance Manager, Supervisor + technicians + (shutdown, stage ≥ 3) Plant/Production Manager and same-department users | `${num} moved to ${date}: ${eq}` | `${task} on ${tag} ${eq} moved from ${d1} to ${d2}.[ Needs a shutdown (N h).][ Reason: r.][ Technician: names.]` |
| `npd` (`npdMail`, 1596) | NPD announcement | Plant Manager, Production Manager, Maintenance Manager | `No Production Day ${date} · ${area| whole plant}` | `${area|The whole plant} will not run on ${date}[ (note)]. Maintenance will plan shutdown jobs on this day; the job list follows.` |
| `npdplan` | NPD maintenance plan (auto 2 days before) | same | `Maintenance plan for No Production Day ${date} · N job(s)` | `${area|Whole plant}, ${date}[ (note)]. Machines under maintenance: ${TAG name – task (N h stop)}; …. Total stop N h.` |

No email on close, send back, reject, skip, cancel.

### 4.7 History (log) entries — every text written

`{at, by, r, t}` via `logEntry` (612; `by = S.meId`, `r` = role label [+ ` (test)`]) or `sysLog` (638; `by:'system'`). Texts: `Created from PM plan (${trigger}) for ${eq}` · `Sent to the store for material check automatically, so its parts are reserved by priority` · `Raised (${kind}, ${p} priority)[: ${source}]` · `Sent to store for material check` · `No parts needed, sent for approval` · `Material ready, sent for approval` (unreachable) · `Work started` · `Submitted for closure` · `Approved and assigned to ${tech} for ${date}` · `Sent to ${tech}'s work orders` · `Reassigned from ${a} to ${b}` · `Moved to ${b}'s work orders` · `Rejected: ${r}` · `PM skipped: ${r}` · `Cancelled: ${r}` · `Sent back: ${r}` · `Closed` / `Closed; reserved parts issued from store` · `Stock check: ${part} × ${q} reserved (${n} free, ${p} priority)` · `Stock check: ${part} × ${q} reservation given to ${list} (higher priority or earlier date)` · `Hold: ${part} short — need ${q}, ${n} free[ after ${list}]|not in store stock. Notified to store for procurement` · `Stock check: on-hand stock of ${parts} fell below what was reserved. Reservation given back; moved back to Material check` · `All material available and reserved — moved to Approval automatically. Maintenance Manager notified` · `${part} × ${q}: issued outside store — ${why}` / `…: not needed — ${why}` · `Store: ${part} — ${PR/PO text} (${PRQ}, ${status})` · `Rescheduled from ${d1} to ${d2}[ — ${reason}]` · `Planned date moved from ${d1} to No Production Day ${d2}` · `Report uploaded: ${file}` · `Condition out of limit: ${p} = ${v}[ ${unit}] (limit ${limit})`. Dead handler (no UI): `Material shortage: ${part} × ${q}[ (SAP n)] — notified to store for procurement`, `All material available — moved to Approval automatically` (2161-2164).
Seed history uses older wording (see §5.4).

### 4.8 Condition parameters (805-815)

Equipment `cps:[{id,p,u,min,max,wb}]`; plan/WO `cpm` = ids to measure (null = all); WO `cond:[{…,v,by,at}]`. State: below min → `low`, above max → `high`, within warning band of a limit → `near`, else `ok`. Colours: red `#D92D20`/`#FEF3F2`/`#B42318`, amber `#F79009`/`#FFFAEB`/`#B54708`, green `#12B76A`.

### 4.9 Import / Export formats (1728-1751, 2017-2088)

- File type: CSV only (`.csv,text/csv`). Parser accepts `,` and `;` as separators, quotes, BOM; headers lower-cased with spaces and `/` → `_`; max 2,000 data rows; each cell trimmed to 200 characters.
- Equipment import columns: `tag, name, area, criticality, location, sap_no, manufacturer, model, serial, commissioned, power_kw, voltage, rpm, capacity, weight_kg, running_hours`; required `tag, name`; criticality A/B/C else keeps old or B. Template file `equipment-template.csv` with sample row `DC-1,Dust collector ID fan,Sand plant,B,Sand plant roof,EQ-100900,Kirloskar,KFD-90,SN-1234,2021-05-10,90,415,1480,"45,000 m³/h",3200,12000`.
- Store stock import: `sap_code, material, on_hand`; required `material, on_hand`; template `stock-template.csv` row `10004530,Bearing 6205 2RS,4`.
- Errors: `The file is empty.` · `Missing column(s): x, y. Download the template for the right headings.` · `Row N: x empty` · `Row N: on_hand is not a number`.
- Exports (UTF-8 CSV, CRLF, every field quoted, values starting `= + - @` prefixed with `'`): `work-orders.csv` = `WO, Kind, Equipment tag, Equipment, Task, Due, Stage, Technician, Report, Closed, Actual h, Findings`; `equipment.csv` = the 16 import columns; `pm-plans.csv` = `equipment_tag, equipment, task, type, trigger, interval, last_done, next_due, status, skill, duration_h`; `store-stock.csv` = `sap_code, material, on_hand, reserved, available`.

### 4.10 Work-order numbers

`nextNum()` (800-804): highest `WO-<current year>-NNNN` + 1, 4 digits (browser-side; DEVELOPER §9 says move to server). Seed numbers: `WO-2026-0001…0064` (closed history), `WO-2026-0101…0123`, and `MR-2026-0101`, `0111-0114`, `0129`, `0130` (an older "MR" prefix that `nextNum` ignores).

---

## 5. Data model

### 5.1 Document store (browser, 432-499)

localStorage `orbix-mpm-v1` = `{v:1, docs:{path:doc}}`, saved 60 ms after change. Uploaded files: IndexedDB `orbix-mpm-files`, store `f`. Seeded once from `#orbix-seed`, with every `YYYY-MM-DD` string shifted by the days between seed `base` `2026-12-11` and today. `user.id()` always returns `u1` (438, 477).

| Path | Fields |
|---|---|
| `equipment/<id>` | id, tag, name, area, loc, crit (A/B/C), sap, make, spec{manufacturer, model, serial, commissioned, power, voltage, rpm, capacity, weight, supplier, warranty}, extra[{k,v}], cps[], imgId (`img:…`, `loop:<block>`, or file id), hsrc, runHours, hpd, runUpdated, createdAt; loop-synced also blk, btype, src:'loop' |
| `plans/<id>` | id, eqId, task, type, assembly, sop, sopFile{id,name,type,at}, trigger (calendar/hours), interval, nextDue, nextAt, lastDone, lastAt, lead, tol, basis (fixed/completion), shutdown, downtime, safety, checklist[str], readings[{l,u,min,max}], cpm, spares[{n,sap,q}], skill, duration, priority, status (pending/active/paused), approvedBy, approvedAt, createdBy, createdAt, nextManual (form only) |
| `wos/<id>` | id (`pm_<plan>_<key>` or `cw…`), num, kind (PM/Corrective/Breakdown/…), priority, eqId, planId, task, type, trigger, hoursPlan, due, dueKey, stage, tech, techId, crew[], planned, skill, duration, shutdown, downtime, sop, sopFile, checklist[{t,d,by,at}], readings[{l,min,max,v}], cond[], spares[{n,sap,q,st,auto,avail,by[],notifiedAt,outWhy}], findings, actual, meter, reports[{id,name,size,type,at,by}], details, shortNote, cancelReason, dateChg{from,to,at,by,seen[]}, approvedBy, approvedAt, startedAt, closedAt, closedDate, log[], createdAt |
| `stock/<key>` | key, sap, name, unit, onHand, reserved, updatedAt (replaced by `orbix-mnt-v2.mats` when it exists: `onHand = sap.stock − sap.blocked`, `orbix:true`) |
| `settings/main` | techs[], areas[], skills[], ptypes[], wtypes[] |
| `settings/matcheck` | every, by, at |
| `settings/npd` | list[{d, area, note, by, at, sentAt, sentN, auto}] |
| `settings/roles` | read into `S.rmaster` but unused |
| `roles/<uid>` | role, by, at |
| `members/<uid>` | at, name |

### 5.2 Other browser keys

| Key | Use |
|---|---|
| `orbix-mnt-v2` | Shared MyOrbix data (created by `legacy.html`): `mats[]` {code, name, unit, cat, spec, min, max, reo, crit, loc, sup, cost, sap{stock, blocked, wh2}}, `SAPX[]` [code, name, unit], `prq[]`, `users[]` {id, name, email, role, active, dept}, `roleCfg[]`, `rcApp`, `events[]` {k, name, to[], mails[], on}, `comm[]` {k, name, off, txt, to, mails, dept, on}, `log[]`, `types[]` {name, plan, on}, `teams[]` {name, on} |
| `orbix-mnt-v2-who` | Signed-in user id (shell) |
| `orbix-matcheck` | `S.mat`: lastRun, last{at,src,checked,released[],back[],moved,queued}, lastChange, mailed{}, over{} |
| `orbix-mpm-v1` | the document store above |

### 5.3 Sample data in the seed (line 431) — check for real customer data

- Plant label "Plant 1" (hard-coded, 1013).
- **People** (`names`): u1 `R. Senthil` (manager), u2 `J. Arun` (planner), u3 `P. Anand`, u4 `K. Ravi` (tech), u5 `M. Suresh` (tech), u6 `S. Prakash` (tech), u7 `Bala` (logs him raising requests "from Production"/"from Moulding"), u8 `Meena` (store), u9 `V. Ramesh`, u10 `A. Kumar`, u11 `D. Vijay`, u12 `N. Lakshmi`. `DEF_SET.techs`: `S. Prakash`, `M. Suresh`, `K. Ravi`.
- **Equipment (13)**: `MX-1` Sand muller (Sand preparation, A, "Drive 110 kW; batch 2,000 kg"); `DISA-1` Moulding line 1, `DISA-2` Moulding line 2, `DISA-3` Moulding line 3 (A; "Hydraulic 200 bar; 300 moulds/h", line 3 240 moulds/h); `POUR-1` Pouring unit 1 (A, make "Panel / MCC", "Ladle 1.2 t"); `SO-1` Shakeout 1 (B); `CD-1` Cooler drum (B, "Drum 2.8 m x 12 m; 45 kW"); `BE-1` Bucket elevator 1 (B, "Lift 22 m; 120 t/h"); `PS-1` Polygon sieve (C, "Mesh 6 mm"); `DC-1` Dust collector (B, "Bag filter, 480 bags"); `PUMP-001` Cooling water pump (A, "30 kW; 180 m³/h; head 32 m"); `CMP-01` Air compressor 1 (A, "Screw, 75 kW; 7.5 bar"); `EOT-02` EOT crane 5 t (B, "5 t; span 18 m"). All runHours 20000, hpd 20, source PLC / SCADA tag, SAP number blank. Photos `img/BE-1, CD-1, DC-1, MLD, MUL-1, PS-1, PU-1, SO-1 .webp`.
- **Areas** (settings): Fettling, Moulding, Pouring, Sand preparation, Shakeout, Utilities. Teams: Mechanical, Electrical, Hydraulic, Utility, Instrumentation. PM types: Preventive, Predictive, Inspection, Calibration. WO types: Corrective, Breakdown, Preventive (one-off), Inspection, Modification.
- **PM plans (28)** P01–P28 with SOP-MNT-001…028 (PDFs in `mnt/sop/`): e.g. P01 PUMP-001 Quarterly service (90 d, 5 parts), P03 MX-1 Plough blade change (1,500 run h), P05 CMP-01 3,000 hour service, P06 DC-1 Filter bag replacement (one row) (40 bags), P07 BE-1 Bucket and belt check (8 buckets), P12 EOT-02 Statutory load test (360 d, "Load test 110%", "Upload certificate"), P23 CMP-01 Weekly checks: oil level and pressure, P26 DISA-2 Hydraulic oil change. All active, approved by u1, created by u2, lead 1–20 d, tolerance 2.
- **Work orders (94)**: 65 closed (log "Closed (earlier record, imported)"), 7 at Material check, 10 Approval, 3 Assigned, 4 In progress, 5 Closure review. Kinds: PM 62, Corrective 21, Breakdown 11. Breakdown tasks: Bearing seized, Contactor failed, Sensor fault, machine stopped, Motor tripped on overload, Hydraulic hose burst. All closed history is by u4 K. Ravi.
- **Store stock (20)** SAP codes 10004512 Mechanical seal 35 mm (3), 10004530 Bearing 6205 2RS (1), 10004531 Bearing 22220 EK (2), 10004532 Bearing 6205 (alternative make) (2), 10004540 Gasket set, pump (5 Set), 10004550 Lubricating oil ISO VG 68 (37 Litre), 10004551 Gear oil ISO VG 320 (84 Litre), 10004552 Grease EP2 (34 kg), 10004561 Filter element, pump strainer (0), 10004562 Air filter element, compressor (3), 10004563 Oil filter, compressor (4), 10004570 Muller plough blade set (2 Set), 10004580 Elevator bucket (12), 10004581 Elevator bucket bolt set (44 Set), 10004590 Filter bag 160 x 3000 (162), 10004600 Sieve mesh panel 6 mm (3), 10004610 V-belt B-68 (14), 10004620 Electrical contactor 3P 100 A (2), 10004630 Hydraulic hose 1/2" 1.2 m (2), 10004640 Motor 15 kW 4 pole (1). (Inside MyOrbix these are replaced by `orbix-mnt-v2.mats` from `legacy.html`.)
- **`A.sample()` data (1982-2013, only on an empty store)**: 9 machines `SM-1` Sand muller (Küttner 75 kW), `POUR-1` (Inductotherm), `ML-2` Moulding line 2 (DISA 231), `SO-1`, `CD-1`, `BE-1`, `PS-1`, `AC-1` Air compressor 1 (Atlas Copco 110 kW), `CWP-1` Cooling water pump (KSB 30 kW); 13 plans; 8 stock items with *different* SAP codes (e.g. V-belt B-68 10003875, Grease EP2 10002211, Plough blade set 10005501, Hydraulic seal kit 10005120, Compressor service kit 10007012, Gear oil ISO VG 220 10002298).
- **Spec filler (2291-2298)** writes illustrative manufacturer/model/supplier on every machine without a manufacturer: DISA "231 vertical flaskless" / "DISA India"; Simpson Technologies "Multi-Mull 32" / "Simpson India"; Inductotherm "Pour-Tech 2", "VIP Power-Trak 1500" / "Inductotherm India"; General Kinematics "Vibra-Drum VD-2" / "GK India"; Didion "RC-36 rotary cooler"; Bühler "BE-400"; Sinto "Polygon PS-6"; Fenner; Sand Tech "Bolted steel silo" / "Sand Tech Engineers"; Flexicon "SF-250"; Martin Engineering "Belt plough BP-650"; Thermax "DC-12" / "Thermax Ltd"; KSB "Etanorm 65-200" / "KSB Pumps"; Siemens "1LE1 IE3"; fallback "Generic Std" / "Local supplier"; serial = tag + number; commissioning 2016–2022 from a hash; warranty +2 years. These are real brand names shown as if they were the plant's equipment.
- No e-mail addresses, phone numbers or "gmail" in this file; e-mails come from `orbix-mnt-v2.users` (legacy page).

### 5.4 Seed history wording (older flow)

`Closed (earlier record, imported)`, `Request created from plan "Quarterly service" (due in 15 days)`, `Request registered from Production`/`from Moulding` (by Bala), `All parts in stock: work order created automatically. Pending manager approval`, `Escalated: Pending manager approval to approve for N d`, `Escalated: Pending manager approval to schedule for N d`, `Escalated: Closure review to close for N h`, `Breakdown reported; went straight to work order (no approval for Breakdown)`, `Work completed by technician. Moved to Closure`, `Submitted for validation`, `Work order created`, `Approved and assigned to K. Ravi, M. Suresh`. Author name field `n` = `MyOrbix` for system lines.

---

## 6. UI design

### 6.1 Colour tokens (theme layer wins, 151)

`--ink #18212B`, `--ink2 #344054`, `--mut #5D6875`, `--line #DCE2E8`, `--line2 #E9EDF1`, `--bg #F2F4F6`, brand green `--g #5F7B17`, hover `--gd #4C6312`, light green `--gl #EEF3E1`, `--blue #1F5FA8`, accent lime `#9CC22F` (active nav bar, toast dot). Rail `#212428` with hover `#2A2E33`, active `#2E3237`. Table header `#EEF0F3` text `#32363A`; row hover `#F1F5EA`. Chips: ok `#ECFDF3`/`#067647`/`#ABEFC6`; warn `#FFFAEB`/`#B54708`/`#FEDF89`; bad `#FEF3F2`/`#B42318`/`#FECDCA`; info `#EFF8FF`/`#175CD3`/`#B2DDFF`; mute `#F9FAFB`/`#475467`/`#EAECF0`. Primary button green, secondary white with `#C3CCD5` border, red variant `#B42318`. Overview tile and donut colours in §2.1. Calendar: open `#1F5FA8` on `#EEF3FA`, progress `#5F7B17`, late `#B42318` on `#FFF2F0`, hold `#E3A02F`, done `#3F7D1E`, NPD `#1E7B3A` on `#EAF6EC`, today `#F6F9EF` with green top bar, Sunday hatched.

### 6.2 Type

Declared: Inter (Google Fonts) for text, `JetBrains Mono`/`IBM Plex Mono` for numbers, labels, tags (`--mono`). Since 21 Dec `assets/frutiger.css` forces Frutiger on every element except `code, pre, kbd, samp` with `!important`, so the mono number styling (`--mono` on KPI values, chips, calendar) is overridden and Inter/IBM Plex are downloaded but not used. Sizes: body 14 px/1.45; h1 24 px 700; h2 15.5 px 600; crumb 12.5 px; KPI label 12 px uppercase 600, value 26 px; table header 12 px 700, cells 13.5 px; chips 12 px 600; flow-card values 30 px; minimum 12 px (a11y pass), micro-badges 11 px.

### 6.3 Shapes and spacing

All corners square (415 overrides every radius). Cards white, 1 px `#DCE2E8` border, no shadow (Overview cards get a soft shadow). Page padding 28 px 32 px; buttons/inputs 38 px tall; topbar 56 px (52 embedded).

### 6.4 Charts

Only one chart: the Overview donut "Maintenance status". Other visuals are bars: checklist progress bar (green `#3f8f2a`), capacity bars in Workload (green/amber/red), stock-check bar, PM compliance % (number only).

### 6.5 Responsive

≤ 860 px rail becomes a horizontal strip (standalone only); ≤ 1100 px Overview rows single column, flow 3 per row; ≤ 640 px one column; ≤ 1600 px calendar side panel goes under, inventory side 340 px; ≤ 1400 px inventory/users/calendar single column; ≤ 1300 px plan schedule row 3 columns; ≤ 900 px equipment health and condition add-row 2 columns; ≤ 760 px stock-check bar wraps. Tables scroll sideways inside `.tw` with min widths 640–900 px.

### 6.6 Accessibility (2407-2424 and inline)

Rows/cards with `data-act` get `tabindex=0` and `role=button` (not rows), Enter/Space click; focus ring `2px #2E6FE0`; info buttons 24 × 24; link buttons ≥ 24 px; form controls inherit the page font; dialogs `role="dialog" aria-modal="true"` with aria-label (no focus trap); tabs `role="tablist"`/`role="tab"`/`aria-selected`; tooltip `role="tooltip"` linked by `aria-describedby`; toast `role="status"`; donut `role="img"` with label; `prefers-reduced-motion` disables transitions; Escape closes viewer, tooltip, date picker, reschedule dialog. Gaps: Overview gradient cards flagged for contrast (DEVELOPER §6); emoji `👥` in workload cards; dialogs do not move or trap focus.

---

## 7. Hooks with the parent shell (`app/index.html`)

| Hook | Where | Use |
|---|---|---|
| `parent.ORBIX_ROLE()` | 571 | Role name of the signed-in user (shell `who().role`, `index.html:1442`). Wins over the module's own roles. |
| `parent.ORBIX_USER()` | 577 | `{user, role, mods, admin, ready}`; `user.name` matched to the technician list (name, `n:<name>`, or prefix) for "me". |
| `parent.ORBIX_CONFIG.mailApi` | 670 | Email POST endpoint (also `window.ORBIX_CONFIG`). |
| `parent.ORBIX_MNT_GO(page, extra)` | 2205-2206 | Leaving the module: `masters` → `setup` (legacy Master Data); with `?only=dash` any navigation is sent to the shell. |
| `window.ORBIX_MNT_COUNTS()` | 2245-2250 | Shell menu badges: `{wos, plans, short, stock, inv, eq, dash, alert:{wos, short, stock, inv}}`. |
| `window.go` override + `OLD` names | 2201-2213 | Old page names accepted: overview, dashboard → dash; eqlib → eq; wol, woc, sch, plan, mat, exe, val, clo → wos; pm, reg → plans; inv → stock; setup, mmaster, teams, types → masters. |
| URL hash | 2218, 2251 | Route kept in `#<route>`; `hashchange` opens dash, eq, plans, wos, short, stock, masters, io, users, audit (plus old names). Not `cal`, `load`, `system`. |
| `?only=dash` | 2199, 2215 | Overview pop-out: body `dash-only`, top bar hidden, route fixed to `dash`. |
| `body.emb` | 2200 | Embedded: rail hidden. |
| `parent.document.getElementById('app').contentWindow` (the Studio) | 489-493, 1163, 2258, 2275 | Machine pictures (`bk_<id>` image or `palIcon`), `__oxK` blocks/registry/values, `mcQr`, `mcUrl`, `mstState`, `DOC.blocks` via `eval`. |
| `ORBIX_SVC.use('db'|'user'|'assets'|'downloads')` | 498 | Local platform replacement. `window.ORBIX_RESET()` clears `orbix-mpm-v1`. |
| `legacy.html?seed=1&v=20261217` hidden iframe | 776, 1391 | Creates `orbix-mnt-v2` when missing. |
| `storage` event on `orbix-mnt-v2` | 467 | Re-render when the shell/Master Data changes shared data. |

---

## 8. Problems, inconsistencies, leftovers

### 8.1 Serious

1. **Equipment silently deleted on load (2254-2264).** After data loads, every equipment whose tag is not a block name in the Studio loop is deleted with its PM plans and work orders (`del('plans/…')`, `del('wos/…')`). Outside the shell the fallback list deletes `DC-1`, `PUMP-001`, `CMP-01`, `EOT-02`. So 4 of the 13 seed machines, 10 of 28 plans (P01, P02, P05, P06, P12, P17, P18, P19, P23, P27) and their work orders (incl. `MR-2026-0101`) disappear on first open; DEVELOPER §3.9's test ("6 work orders waiting" for 10004561) matches this. Any user-registered equipment not on the loop would also be deleted.
2. **Loop sync adds equipment automatically (2266-2286)** named by block type (e.g. `Moulding line`, `Dust cyclone`) with criticality from type; combined with (1) the equipment register is driven by the Studio drawing, not by the user.
3. **"Me" is always u1 (R. Senthil) (438, 477).** `logEntry.by`, `approvedBy`, `createdBy`, `checklist.by`, PRQ `by` all record u1 whoever is signed in; history shows `R. Senthil · Technician` for a technician's action; Overview sub-line shows `R. Senthil, <signed-in role>`.
4. **Reschedule email goes to everyone without a department (1612):** `u.dept===eqOf(w.eqId).dept` is true when both are undefined (seed equipment has no `dept`).
5. **Reschedule and NPD emails never use `mailApi`** (`reschedMail`, `npdMail` only write the log), unlike `evMail`.
6. **Admin cannot do technician steps** (`can('tech')` needs `isTechR()`, which excludes Admin, 566/588), contrary to "Admin always has everything".
7. **Store-stock import of a material not in the MyOrbix inventory is lost**: `stockSet` returns false, the doc is written to the local store, but the `stock` collection is read from `mats`, so it never shows; toast still counts it as imported (2037-2039, 469-472).
8. **No photo upload**: Equipment form shows "Equipment photo / No photo yet" and the detail page offers `Add photo`, but no file input exists (`data-eqimg` handler at 2152 has no element).
9. **Purchase Manager** role has no acts, and `can('purchase')` is not handled, so purchase staff cannot update shortages (752, 589).

### 8.2 Wording / leftovers (visible)

- `index.html:2177` — `Sign in to claude.ai to use the module.` (platform leftover).
- `index.html:2069, 2150, 2153` — `Uploading needs Contributor access to this module.`; `605` `You have view-only access to this module…`; `1578`, `1782`, `2063` `owner or an editor` — platform terms.
- `index.html:942` — `…Users and roles › Role master.` (page is now Administration › Role & Access).
- `index.html:956` — `delete it later from Settings.`; `1491` — `add them in Settings › Users and roles.` (no Settings page).
- `index.html:1131` — back link `‹ Equipment Hub`; `1127` `Back to register`; page heading is `Equipment`.
- Rail `Overview` vs heading `Command Centre` (888 vs 1013); rail `Activity log` vs `Audit Log` (899 vs 1758); rail `PM plans` vs `Maintenance Plan`; rail `Store stock` vs `Inventory`; rail `Import / Export` vs `Data Integration`.
- Inventory crumb `Asset Performance · Maintenance` (1391, 1418, 1438) though it is a Data Management page (DEVELOPER §11 known).
- Old role names in visible text: stepper `Planner`, `Store`, `Maint. Manager` (522); decisions (993-997); `Waiting for the Planner…`/`the Store` (1343, 1479); `Only a Planner or Maintenance Manager…` (1318, 1726, 1840, 1875, 1901); `Only the Store or a Maintenance Manager can change stock.` (1448); `Users and roles` matrix (1577, 1588). Real roles are Maintenance Engineer / Store Manager.
- `Plant 1` hard-coded in Overview (1013).
- Placeholder `e.g. PR 4500123 raised, expected 14-Dec` (1489) uses a 45… number (PO range per 757-758 `PR 31000…`/`PO 45001…`).
- Seed history uses the older flow words (`Pending manager approval`, `Moved to Closure`, `Submitted for validation`, `Escalated: …`) that do not match current stage names.
- Seed has both `WO-2026-0111…0114` and `MR-2026-0111…0114`; mixed prefixes.
- `vEmpty` says sample adds 9 machines (true for `A.sample()`), but `Restore sample data` loads the 13-machine seed; the two sample sets use different SAP codes for the same parts.
- `index.html:1226` — empty-state `colspan="6"` but the plans table has 7 columns.
- `index.html:2205` — `v==='stock'?'inv':'setup'` inside `if(v==='masters')` — the `inv` branch can never run.

### 8.3 "ORBIX", "Sandman", "DISA" in visible text

- "ORBIX" (all caps): none visible in this file; only code names (`ORBIX_*`, `orbix-*` keys, comments such as 459 "one stock for ORBIX"). Title is `MyOrbix · Maintenance` (6).
- "Sandman": none in this file.
- "DISA" visible: seed equipment tags `DISA-1`, `DISA-2`, `DISA-3` (line 431; shown in every table, calendar chip, email); `A.sample()` make `DISA 231` (1987); spec filler manufacturer `DISA`, model `231 vertical flaskless`, supplier `DISA India` (2291) — shown on the equipment Specification card. Internal type keys `dl_disa_moulding_line_only`, `dl_disa_pouring_unit` (2271) are not visible.
- Other real brand names presented as plant data: Küttner (1068 placeholder, 1987), Kirloskar (2025 template), Inductotherm, Atlas Copco, KSB, Simpson, General Kinematics, Didion, Bühler, Sinto, Fenner, Flexicon, Martin Engineering, Thermax, Siemens (2291-2298).

### 8.4 Dead or unreachable code

`vStock0` (1431) and its `addStock`/`data-stk` handlers; `vMy` route `my` (no link); `data-wsp` handler (2161); `toggleMaint`, `addTech`, `rmTech`, `addArea`, `rmArea`, `info`, `rmEqImg`, `newCWO` (no buttons); "Test as role" (`false&&`, 901); `S.rmaster`; `lib/mammoth.browser.min.js` not referenced; comment `docs/PORTING_GUIDE.md` (436) — file not in the bundle; `.od-strip` styles unused; comment "chosen by Gokul" (1681, not visible).

### 8.5 Other behaviour notes

- Submit for closure: condition-value completeness is enforced only by the disabled button, not in `A.stage` (1924).
- No email on close, send back, reject or cancel.
- At Material check the "Next action" card (Re-check stock, All material shortages) is shown to every role, not only the store (`allowed[1]=true`, 1478); only the store note field is role-gated.
- Timer, overdue check and NPD auto-mail run only while this page is open in a browser (DEVELOPER §4/§11).
- Google Fonts are fetched although Frutiger overrides them (10 vs `frutiger.css`).
