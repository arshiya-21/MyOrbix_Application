# 02 · MyOrbix app shell (version 1): side panel, top bar, Factory View, traceability, shared scripts

Scope: `app/index.html` (shell, 1777 lines), `app/plant.html` (Factory View), `app/trace.html` (Component traceability), the shared scripts they load, and how the shell embeds `studio.html`.
All paths below are relative to `C:\Users\gokul\Desktop\ORBIX\versions\version-1\app\`. "index:123" = `index.html` line 123.
Text in `code` or "quotes" is verbatim, punctuation included (· › ‹ — … ✕ ⋮ ▾ are the real characters used).

Read this first: `index.html` is built in **layers**. Each dated block adds a new look on top of the older one, and the older DOM stays in the page (hidden) because its click handlers still do the work. What the user sees today is the **17 Dec side panel** (`nav-17dec`, index:1514–1775) on top of the **11 Dec `.xr` menu** (hidden, index:678–788), on top of the **9 Dec `.rail`** (hidden, index:380–582), on top of the original **top-tab header** (`.mod` buttons, index:142–146). The newest layer clicks the older layers' buttons.

---

## 1. Side-panel menu tree (`NAV`, index:1634–1667)

Each entry: key `k`, label `t`, icon `ic`, access key `acc`, and exactly one of `page` (a module page key sent to `ORBIX_MNT_GO`), `go` (a function) or `soon` (placeholder text). `SHOW_PLANNED=false` (index:1671): every `soon` entry is hidden, and a module with no visible entries is not drawn (index:1672, 1691).

### 1.1 Visible entries (Admin sees all of these)

| Module (icon) | Group | Entry (icon) | What it opens |
|---|---|---|---|
| **Digital Twin** (cube) | – | **Factory View** (folder) | `go: twin(true)` → clicks old `.xit[data-m=cockpit]`, then adds `#v-cockpit.plant-on` → `plant.html` overlay (index:1675) |
| | – | **Process View** (proc) | `go: twin(false)` → `ORBIX_PLANT('loop')` → removes `plant-on`, shows the Studio (`studio.html`) behind it |
| **Asset Performance** (layers) | **Maintenance** (wrench; dark nested header) | **Command Centre** | `page:'dash'` → `mnt/index.html` route `dash` |
| | | **Equipment** | `page:'eq'` |
| | | **Work Orders** | `page:'wos'` |
| | | **Maintenance Plan** | `page:'plans'` |
| | | **Inventory** | `page:'inv'` → mapped to `stock` (index:291) |
| **Data Management** (db) | – | **Data Integration** (link) | `page:'io'` → `mnt/index.html#io` |
| | – | **Master Data** (grid) | `page:'setup'` → `mnt/legacy.html` route `setup` (index:291) |
| **Administration** (cog) | – | **User Management** (users) | `go: openUsersTab('users')` → `#v-adusr` frame `mnt/legacy.html#users`, only the Users section |
| | – | **Role & Access** (key) | `go: openUsersTab('roles')` |
| | – | **Plant & Configuration** (factory) | `go:` clicks old `.xit[data-m=admin]` → `show('admin')` → `#v-admin` (Administration page, §3.4) |
| | – | **Audit Log** (list) | `page:'audit'` → `mnt/index.html` `vAudit()` (mnt/index.html:947) |
| | – | **System Settings** (cog) | `page:'system'` → `mnt/index.html` `vSystem()` |

Pages under Maintenance have no icon; they show as a tree of dots (hollow `#98A2B3` ring, filled `#101828` when active, index:1543–1544).

### 1.2 Hidden entries (`soon`, shown only if `SHOW_PLANNED=true`), placeholder text verbatim

| Module › group › entry | `soon` text |
|---|---|
| Digital Twin › Equipment View | "A live view of each machine: its picture on the loop, running state, tags and open work orders in one place." |
| Digital Twin › Energy & Utilities | "Power, compressed air, water and gas by process and per tonne, with targets and peak demand." |
| Asset Performance › Maintenance › Reliability Analytics (`ap-rel1`) | "MTBF, MTTR and failure patterns per machine, from closed work orders and breakdowns." |
| Asset Performance › Equipment Health | "A health score per machine from condition readings, alarms and maintenance history." |
| Asset Performance › Condition Monitoring | "Vibration, temperature and other condition parameters against their limits, with trends." |
| Asset Performance › OEE & Utilization | "Availability, performance and quality per line and shift, with the losses behind them." |
| Asset Performance › Reliability Analytics (`ap-rel`) | "MTBF, MTTR and failure patterns across the plant." |
| Asset Performance › Alerts & Anomalies | "Unusual behaviour found in machine and process data, ranked by risk." |
| Process Analytics › Process Monitoring | "Live process parameters by area with their limits and alarms." |
| Process Analytics › Parameter Analytics | "Trends, distributions and SPC charts for any process parameter." |
| Process Analytics › Quality Analytics | "Rejection and defect analysis linked to sand, melt and moulding parameters." |
| Process Analytics › Root Cause Analysis | "Guided analysis of a defect or stoppage back to the parameters that changed." |
| Process Analytics › Optimization | "Recommended set points that reduce rejection and energy for each product." |
| Data Management › Data Quality | "Missing, frozen and out-of-range tags, and manual entries that are late." |
| Data Management › Data Storage | "Where plant data is kept, for how long, and how much space it uses." |

The whole **Process Analytics** module is therefore invisible today.

### 1.3 Coming-soon page (`#v-soon`, index:1677–1681, CSS index:1583–1589)
Built only when a `soon` entry is clicked (never today). Layout, top to bottom: 64 px green icon tile; small caps line "<Module>" or "<Module> · <Group>" (e.g. `Asset Performance · Maintenance`); `<h2>` entry name; `<p>` the `soon` text; grey pill `Coming soon · being built`. Top-bar title = module name.

### 1.4 Behaviour
- Group headers (`.ong-h`) fold/unfold in place; chevron turns −90° when open. Open state in `localStorage.oxNavOpen` (default all open: `{dt,ap,'ap-mnt',pa,dm,ad}`), index:1685.
- The entry for the page on screen is highlighted every 0.7 s (`sync()`, index:1724, `setInterval(sync,700)` index:1740) using `where()` (index:1717–1723):
  - `#v-cockpit` → Factory View if `plant-on`, else Process View; `#v-ploop` (a process loop) → Factory View; `#v-trace` and `#v-admin` → Plant & Configuration; `#v-adusr` → User Management / Role & Access by `data-only-tab`, other tabs → Plant & Configuration; `#v-mnt` → by the module's hash through `HK` (index:1716), `legacy.html` → Master Data, default Command Centre; `#v-soon` → that entry.
  - `#v-kpis`, `#v-kplib`, `#v-cspec` (pages added by `kpi.js`) and `#v-data` return nothing, so no entry is highlighted on them.
- Collapsed panel (`body.rc`): module icons only; clicking a module opens a fly-out (`.on-fly`, index:1700) titled `<h4>` module name, `<h5>` "Maintenance" above its pages.
- The panel is re-rendered on `storage` events for `orbix-mnt-v2` / `orbix-mnt-v2-who` and at 0.9 s and 2.5 s (index:1772–1773).

---

## 2. Top bar, Digital Twin tabs, greeting, language, "Simulating", ⋮ menu, footer

### 2.1 Top bar (`header.hb`, white, 60 px, index:19, 103)
Left to right as finally assembled:
1. `☰` phone menu button (`.ox-menu`, only ≤760 px), aria-label "Open menu" / "Close menu" (index:1378, 1383).
2. Page title `<b class="hbt">` (index:395). Text set by `sync()` to the module name of the highlighted entry: `Digital Twin`, `Asset Performance`, `Data Management`, `Administration`. Two older scripts also write it: index:396 (`.mod.on .lb` → "Digital Twin" / "Maintenance" / "Data Management" / "Administration") and index:766 ("Data Management" or "Maintenance" on module pages), so on Maintenance pages it can briefly read "Maintenance" before `sync()` sets "Asset Performance".
3. Digital Twin tabs (`.dt-tabs`, only when `#v-cockpit` is on and not an Administration screen): `Factory View` | `Process View` (index:952; created as "Plant Loop" and renamed to "Process View" by `sync()` index:1728). `role=tablist`, aria-label "Digital Twin views"; ←/→ keys switch (index:960).
4. Studio mode tag `.pvmode` (index:577–580): copies the Studio's `#brandMode` text every 0.7 s while the Digital Twin top tab is active: `Design`, `Simulating`, `Traceability` (Simulate with traceability on) or `Publish` (studio.html:17367). This is the "Simulating" tag. Shown even on Factory View (the Studio is behind it). Hidden ≤600 px (index:127). Look: 12 px semibold, `#3F5410` on `#EFF5E4`, border `#D5E3BC`, pill.
5. Right group `.r`: greeting (§2.2), language button (§2.3). The original items there are hidden or moved: `✦ What's new` (`#kpNew`, injected by kpi.js), `⛶ Full screen` (`#fsBtn`, title "Use the whole browser window"), `↗ New tab` (`#ntBtn`, title "Open MyOrbix in its own browser tab") are hidden by index:436; `Plant 1 ▾` chip, `LIVE · <clock>` and the `AD` avatar were moved into the old rail (index:389, 464) which is hidden.
- The header logo (`.oxlk`, `assets/myorbix-lockup-light.png`, alt "MyOrbix by MPM Infosoft", aria-label "MPM Infosoft MyOrbix — Live plant intelligence", index:143) is moved into the hidden rail; the visible logo is in the side panel (§2.6).
- Phones ≤600 px (`phone-header`, index:124–135): header `overflow:hidden`, "Simulating" tag hidden, title hidden on Digital Twin pages (the tabs say where you are), tabs 12.5 px, greeting hidden.

### 2.2 Greeting (index:1731–1739)
Shown only while an **Asset Performance** entry is highlighted (Command Centre, Equipment, Work Orders, Maintenance Plan, Inventory), and not ≤760 px.
Text: `Good morning` (before 12:00), `Good afternoon` (12:00–16:59), `Good evening` (17:00 on), then `, <first name>`. First name = first word of the signed-in user's name that has more than 2 letters and no full stop: "N. Lakshmi" → `Good morning, Lakshmi`; "K. Ravi" → `Good morning, Ravi`; "Meena" → `Good morning, Meena`. Hidden when no name. Style 14 px `#344054`, 1 px `#D0D5DD` divider on its right, placed left of the language button.

### 2.3 Language button (`assets/i18n.js`)
Mounted in `.hb .r` (i18n.js:62): `.chip` with a globe icon, the language name, `▾`; title "Language". Menu (`role=menu`, radio items): `English`, `中文 · Chinese`, `日本語 · Japanese`, `Deutsch · German` (i18n.js:6). Saved in `localStorage['orbix.lang']`. The language name is hidden ≤1680 px (index:118), so most laptops see only globe + ▾.

### 2.4 Footer of the side panel (`.xme`, index:730, 1552–1558, 1743–1759)
Avatar circle 40 px `#101828` with white initials (e.g. "NL"), name (14 px bold `#101828`), role (13 px `#1F5FA8`; "Administrator" for Admin, else the role name), then the `⋮` button (aria-label "More", `aria-haspopup=menu`). Before the user data loads it shows "Admin" / "Administrator" / "AD". aria-label "Signed in as <name>, <role>" (index:1474). Collapsed panel: avatar only.

### 2.5 ⋮ menu items, verbatim and in order (index:1750)
| Shown when | Item | Action |
|---|---|---|
| viewing as someone else | `Return to <admin name>` (users icon) | `ORBIX_VIEWAS_RETURN()` → reload |
| Admin, or viewing as someone | `View as another user` (users icon) | `ORBIX_VIEWAS(⋮)` (§3.7) |
| always | `Search` + key hint `Ctrl+K` (search icon) | `findOpen()` |
| – | divider | |
| always | `Full screen` (grid icon) | clicks hidden `#fsBtn` → browser full screen (label does not change to "Exit full screen" here) |
| always | `Open MyOrbix in a new tab` (link icon) | clicks hidden `#ntBtn` (`target=_blank`, href = current URL without hash, index:263) |
| always | `What's new` (bolt icon) | clicks hidden `#kpNew` → KPI tour (§3.6) |
| – | divider | |
| always | `Log out` (red `#B42318`, exit icon) | `ORBIX_LOGOUT()` |
Menu: white, 250 px min, radius 10, 16 px outline icons `#667085` (fix of 21 Dec, index:1563). Esc or click outside closes.

### 2.6 Side-panel head (`.xh`)
`assets/ox-mark.png` mark (44 px in the `navgl` style, index:1195) + the wordmark image `assets/myorbix-word-light.png` (`.oxw img.oxwl`, width 138 px, alt "MyOrbix by MPM Infosoft", index:1201, 1323) + the `☰` collapse button (36 px, index:1580–1582). Its name follows the state: "Collapse the side panel" / "Expand the side panel" (index:1769). The tagline "BY MPM INFOSOFT" is inside the PNG.

---

## 3. Screens: exact visible text

### 3.1 Loader (index:138–139, assets/orbix.css, assets/orbix-logo.css)
- Full-page `#ox-load` (aria-label "Loading"): dark `#0B0B0C` screen with the spinning mark `ox-mark.png` (84 px, `.oxspin`, alt "Loading"). Removed 100 ms after DOMContentLoaded, at the latest after 1 s. Hook `window.ORBIX_LOADER.show()/.hide()`.
- Studio loader `#ckl` inside Digital Twin (index:148): spinning mark + `Opening Digital Twin…` on `#F4F2F1`, with a 140 px green progress bar; hidden when `studio.html` fires `load`.

### 3.2 Factory View (`plant.html`, shown as overlay `#plantOv` iframe `plant.html?v=20261217` over the Studio, index:917–936)
Page `<title>` "MyOrbix · Factory overview"; `<main aria-label="Factory overview">`.

**Header** (plant:82–83): `<h1>Factory Overview</h1>` · `<p>End-to-end view of the foundry from raw material to casting dispatch. Monitor process status, key performance and alerts.</p>` · black button `Open Cockpit view ›` (→ Process View).

**Status strip** (`#kpis`, aria-label "Plant status", plant:132–136), 4 cells:
1. `Plant status` · green dot + `Running` · `2 of 3 monitored processes running · ` + red `Moulding line 2 stopped 18 min, waiting for sand`
2. `Equipment effectiveness` · `84.6 %` + 9 mini bars · `Last 9 shifts · ` + green `up 1.2 points on last week`
3. `Rejection rate today` · `2.4 %` · limit bar (fill 45 %, red mark at 75 %) · `Top defect: sand inclusion · limit 4 %`
4. `Open alerts` · red `4` · `● 1 alarm` (red) `● 3 to watch` (orange)

**Process flow** (aria-label "Process flow"): row 1 = Material Handling → Core Making → Melting; row 2 = Digital Sand Loop (large) → Shot Blast & Fettling → Machining → Inspection → Dispatch; arrows `→` between cards; an orange (`#F79009`) elbow line with arrow head from Melting down into the Digital Sand Loop (drawn in SVG by `elbow()`, plant:152).

Cards from `PROCESSES` (plant:92–102). Card = icon + name (+ grey subtitle) + status pill + picture + two values + loop line:

| Card | Status shown | Picture | Value 1 | Value 2 | Extra |
|---|---|---|---|---|---|
| Material Handling | `No data` | striped blank | `Inventory` `—` | `Feed rate` `—` | loop line |
| Core Making | `No data` | blank | `Core rate` `—` | `Core rejection` `—` | loop line |
| Melting | `Running` | `assets/plant/melting.webp` | `Metal temp` `1,512 °C` | `Melt rate` `6.1 t/h` | loop line |
| Digital Sand Loop · subtitle `Sand preparation, mixing, moulding, pouring and sand return` | `Stopped` (red frame) | `assets/plant/loop.webp` | `Moulds` `310 /h` | `Return sand` `36 t/h` | red note `Moulding line 2 stopped 18 min, waiting for sand`; no loop line |
| Shot Blast & Fettling | `Running` | `assets/plant/finishing.webp` | `Castings` `2,100 /h` | `Rejects` `1.2 %` | loop line |
| Machining | `No data` | blank | `Machine OEE` `—` | `Cycle time` `—` | loop line |
| Inspection | `No data` | blank | `Inspection rate` `—` | `Defect rate` `—` | loop line |
| Dispatch | `No data` | blank | `Dispatch today` `—` | `On-time` `—` | loop line |

Status words: `Running` (green `#067647`), `Watch` (orange `#B54708`, unused today), `Stopped` (red `#B42318`), `No data` (grey `#98A2B3`) (plant:113).
Loop line (plant:120): `**No loop yet**` … `Build loop ›`, or `**Loop** · N machine(s) · M reading(s)` … `Open ›` (machines = Studio blocks that are not areaBox/title/legend/label/text/note/image; readings = number of tags in the saved loop).
Card aria-label: "<Name>, <Status>. Open its process loop" (cards with a loop) or "… Open in the Cockpit view" (Digital Sand Loop).

**Panels** (plant:143–149):
- `Process status` table, columns `Process` | `Status`, one row per process.
- `Downtime today` + `41 min in all`: `Moulding line 2` `Waiting for sand` `18 min` (red bar); `Mixer MX-1` `Moisture correction` `9 min` (orange); `Furnace 2` `Waiting for ladle` `8 min` (orange); `Shakeout 1` `Belt jam cleared` `6 min` (grey).
- `Alerts and notifications` + `latest 3 of 4`: red ⓘ `Moulding line 2 stopped, waiting for sand` `11:02`; ⚠ `Mixer moisture above target` `10:51`; ⚠ `Furnace 1 sulphur above spec` `10:36`.
- `Energy today` + `48.2 MWh`: big `565` `kWh per tonne melted`, red `target 550`; stacked bar and list: `Melting` `31.6 MWh`, `Sand prep` `5.1 MWh`, `Moulding` `4.3 MWh`, `Utilities` `3.9 MWh`, `Finishing` `2.2 MWh`, `Other` `1.1 MWh`.

**Footer**: `Sample figures until live data is connected. Processes without data stay blank.`

Layout: ≥1200 px the page is scaled (0.78–1.15) to fit the window height (plant:168–176); <1200 px the Sand Loop goes full width and the other four sit in one row; ≤760 px one card per row, arrows turn 90°, elbow hidden, panels one column.

### 3.3 Process View and process loops
- **Process View** = the Studio (`#app`, `studio.html?v=20261217`, index:148) behind the Factory View overlay. On every load the Studio opens the sample loop "Final Version 150T 2" (studio.html:54762–54768) unless `?process=` is set.
- **Process loop screen** `#v-ploop` (index:158, 205–216): bar `‹ Factory View` / `<Name> · process loop` + hint (only when the loop is empty) `New loop: add machines from the library, connect them, link their tags. It saves by itself.` + `✕`. Frame: `studio.html?v=20261217&process=<id>&pname=<Name>`. In the Studio, an empty process loop's canvas reads `Build your <Name> loop` (e.g. "Build your Melting loop") and the sample-loop buttons ("Open Final Version", "Other sample loops…") are hidden (studio.html:54799–54803). The paragraph under it is unchanged: "Drag equipment from the library onto the canvas. / Connect its ports to map your process." Back or ✕ returns to Factory View and posts `{orbix:'loops-changed'}` so the card lines refresh.
- Loop ids: `mh`, `core`, `melting`, `fet`, `mach`, `insp`, `disp` (plant:93–101).

### 3.4 Administration page (`#v-admin`, "Plant & Configuration", index:158; restyled and extended by kpi.js:871–936)
Heading `<h2>Plant &amp; Configuration</h2>` → "Plant & Configuration"; text `Teams, alerts, tickets, cameras and the MyOrbix Engine in one place. Set them up in this order, top to bottom.`

Status strip added by kpi.js "Control centre (design B)" (kpi.js:895–896), 5 cells: `Teams with email` `x / y` · `Parameters with limits` `x / y` · `KPIs monitoring` `x / y` · `Open tickets` `n` · `Emails today` `n` (orange/red when incomplete/late). Only drawn when the Studio has loaded (reads its data).

Groups (numbers re-counted by kpi.js:874 after a "Library" group is inserted), cards in DOM order. Each card: icon, title, one line, and `›` (replaced by `Open →`). When the strip is drawn, a status pill is added top-right and the grey line is **replaced** by live counts (kpi.js:897–907):

| # | Group heading · line | Card title | Original line (verbatim) | Live pill / replaced line | Opens |
|---|---|---|---|---|---|
| 1 | `Teams` · `Create teams and keep their email addresses.` | Teams & emails | "Teams, people and their email addresses" | `N without email` or `Complete` / "N teams · M people" | Studio `asOpen(1)` full-page, bar "‹ Administration / Teams & emails ✕" |
| | | Who gets emails | "Choose which team is told for each process zone" | `Routed` / "N zones" | `asOpen(2)` |
| | | Sent emails | "Everything queued and sent, with time and status" | `N queued` or `Up to date` / "N sent this week" | `rtOpen('log')` |
| 2 | `Library` · `Equations that turn tags into KPIs.` (kpi.js:874) | KPI library | "Your own formulas: upload an equation picture or paste it, choose the equipment, reuse everywhere" | `Ready` / "45 built-in · N own formulas" | `#v-kplib` page (kpi.js) |
| 3 | `Alerts` · `Decide what raises an alert.` | Tag alerts | "Limits, email and ticket for every parameter" | `N without limits` or `Complete` / "X of Y parameters have limits" | `asOpen(3)` |
| | | Calculated field alerts (**hidden**, index:114) | "Alerts on your ƒx calculated fields and on several readings together" | – | `asOpen(4)` |
| | | Maintenance email alerts (added by index:226) | "Which work-order events send an email, and to whom" | none | `openUsersTab('events')`, bar title "Maintenance email alerts" |
| | | Plant communication (index:226) | "Notices to production before and after maintenance" | none | `openUsersTab('comm')` |
| | | Alert email log (index:226) | "Every alert email MyOrbix has sent" | none | `openUsersTab('log')` |
| | | Equipment KPI alerts (kpi.js:636) | "Equation-based KPIs on every equipment: limits, messages and who is told" | `N monitoring` or `None yet` / "N KPIs · M drafts" | `#v-kpis` page |
| | | Component spec limits (kpi.js:844) | "Min and Max per component for each process or machine, from the Component Master. Excel upload and download." | `N tag(s) on component limits` or `Not checking yet` / "N component groups" | `#v-cspec` page |
| 4 | `Tickets` · `Turn repeated alerts into tickets and chase them.` | Ticket rules | "When an alert becomes a ticket and who owns it" | `Active` / "After 3 days in a row" | `tkwRules()` |
| | | Deadlines & people | "Response and fix deadlines, people and PINs" | `Set` or `No people yet` / "High 1 h / 24 h" | `tkwSettings()` |
| | | Tickets | "Open, in progress and closed tickets" | `N overdue` or `On time` / "N open · M late" | Studio Publish view + Tickets page (`setMode('monitor',true);setPresent(true);tkPageOpen()`) |
| 5 | `CCTV cameras` · `Show live camera feeds under each process area.` | CCTV cameras | "Add cameras and assign them to Sand preparation, Moulding, Pouring, Shakeout" | none | `cctvAdmin()` (orbix-cctv.js) |
| 6 | `MyOrbix Engine` · `Follow each component's sand from moulding to the muller.` | Component traceability | "Which component is at the moulding line, pouring line and mixer, from Production Booking" | none | `openTrace()` → `#v-trace` |
| | | Shift configuration | "Shift names and timings; the production day starts at the first shift" | none | `oxShiftForm()` (orbix-trace.js:666) |

Settings screens opened inside the Studio (`openAdm`, index:186–194) are the Studio's own modal stretched full page (`ADM_CSS`, index:172) under the bar `‹ Administration` / `<card title>` / `✕` (`#adBar`, index:148); its "Done" buttons are hidden (index:200); closing the modal returns to the Administration page.
Grid: 4 cards per row (2 ≤1100 px, 1 ≤640 px).

**Users & alerts frame** `#v-adusr` (index:158, 217–223): bar `‹ Administration` / title / `✕`. Titles (`USR_T`, index:218): `User management`, `Role & access`, `Maintenance email alerts`, `Plant communication`, `Alert email log`.
**Traceability frame** `#v-trace`: bar `‹ Administration` / `MyOrbix Engine · Component traceability` / `✕` (index:158).

### 3.5 Component traceability (`trace.html`)
`<title>` "MyOrbix Component Traceability".
Header (trace:83–89): `<h1>Component traceability</h1>` · `Which component is at each stage of the sand loop, worked out from Production Booking` · status pill (`Shown on canvas` / `Hidden on canvas · data still connected` / `Disconnected · hidden on canvas`) · button `Hide traceability on canvas` / `Show traceability on canvas` · loop select (`Sand loop · <mixer names>`, e.g. "Sand loop · MX-1") · tabs `Configuration` | `Data Mapping`.

**Configuration tab** (`#v-cfg`):
- Card `Loop equipment` + source note: `Read from the Digital Loop drawing · updates when the loop changes` or `Example loop · inside MyOrbix this is read from the Digital Loop drawing`. Six tiles: `Moulding lines` (one per line), `Pouring` (one per line), `Shakeout` (one per line), `Cooler drum` (shared), `Return sand` (shared), `Mixer` (shared · traced), each with a count and name chips. Example names: DISA-1/2/3, POUR-1/2/3, SO-1/2/3, CD-1, SILO-1/2, MX-1 (trace:212).
- Card `Line configuration`, note: "Everything is counted in **moulds made** (Total Mould Made), so the trace follows the line's real speed and pauses when the line stops. One cycle is counted on all lines together; the pouring gap and the pouring → shakeout gap are per line. The shakeout gap can be in moulds (it pauses when the line stops) or in minutes (clock time after pouring). With FIFO on, the cooler drum and return sand are traced too: their gaps count the moulds of all lines added together, or minutes."
  Table `Setting | Value | Unit`. Rows: band `Whole loop · N moulding lines → MX-1`; `Boxes per cycle` ("Total Mould Made of **all lines added together** for one complete cycle, moulding → mixer", moulds, default 1500); `FIFO sand system` Off/On ("On: sand moves in order through CD-1 and SILO-1, SILO-2, so both are traced. Off: only moulding, pouring, shakeout and mixer are traced."); when FIFO on: `Shakeout → cooler drum gap`, `Cooler drum → return sand gap` (units moulds / t / min), band `Cooler drum and return sand: capacity`, `Cooler drum capacity`, `Return sand silos` (`Together (one pool)` / `In turn (fill one, empty the other)`), `<silo> capacity`, `Return sand total`, `Sand per mould` (`Component Master` / `Fixed value`), `Fallback sand per mould` / `Fixed sand per mould` (kg, default 1100); `Mixer time` with pill `saved · used later`; per line band "DISA-1 → POUR-1 → SO-1 → shared cooler, return sand, mixer" with `Moulding → pouring gap`, `Pouring → shakeout gap` (moulds/min), `Shakeout time` (`saved · used later`). Each value gets an estimate "≈ N moulds · ≈ x t … at current rate".
  Footer: `Cycle:` "1,500 moulds, all lines ≈ x h at this loop's N moulds/h" + pill `First cycle completes at HH:MM` or `Longer than this booking (N moulds)`.
- Card `Foundry loop`: `Loop`, `Moulding lines feeding this mixer`, `Configured at` (`Each moulding line` / `Whole loop (one setting)`); note "When several lines share one return-sand system and muller, the muller receives sand from all of them at once. MyOrbix then shows each line's component with its share, based on how many boxes each line knocked out in that window."; button `Reset to example settings`; hidden button `See live trace ›`.

**Data Mapping tab** (`#v-pb`): card `Database connection` + pill (`Not connected · showing example data`, `MyOrbix server not set up yet · showing example data`, `Connected · N booking rows · read HH:MM:SS`, `Database error`, `MyOrbix server not reachable`, `Disconnected · Component traceability hidden on the canvas`). Text: "Pick the database where Production Booking is kept, from the data sources MyOrbix already has. MyOrbix reads it every minute." Selects `Data source`, `Database`, `Table`; note "<host:port · user> · the list comes from Data › Data sources: add or change a database there and it appears here. Passwords stay in the gateway's credential store." `Columns` (`All needed columns found automatically (n of 9 matched)` / red `Not found: …. Choose them below.`, link `Check or change` / `Hide columns`); column pickers `Moulding line`, `Component number`, `Component name (optional)`, `Date`, `Start time`, `End time`, `Total Mould Made`, `Foundry line (loop) column` (+ value, default "103"), `Deleted flag`. `Production day` "starts 08:00 · from the first shift in MyOrbix Engine › Shift configuration · booking times before 08:00 belong to the next calendar day". `Which line is which` mapping. Buttons `Test connection`, `Save and connect`, red `Disconnect`. Messages: `Testing…`, `Not working: <error>`, `Works · N rows in the last 48 h · line values: …`, `Saving…`, `Not saved: …`, `Saved · reading the booking now`, `Could not reach the traceability server at that address`, "The MyOrbix server address is not set up yet (orbix-config.js, deployment setting).". Confirm box: **"Disconnect from Production Booking?"** "MyOrbix stops reading the booking and Component traceability is hidden on the canvas. Settings and column mapping are kept, so Save and connect brings it back." `Cancel` / `Disconnect`.
A hidden card `Production booking` (table Line/Component/Name/Start/End/Total Mould Made) and a hidden `#v-live` section (clock, `❚❚ Pause`/`▶ Play`, `● Now`, speeds `Real time`, `1 min / s`, `5 min / s`, `15 min / s`, "Component bands at each stage", "How the mixer answer is worked out", "Next component changes at the mixer") still exist and still re-render every 0.4 s.

### 3.6 What's new tour (kpi.js:650–683)
Starts automatically 2.5 s after the Studio is ready, once per browser (`orbix.kpi.tour.v1`), only if Digital Twin is on screen and not in Publish; or from ⋮ › What's new.
- Intro modal: badge `NEW IN MyOrbix`, `<h2>Equipment KPIs</h2>`, "Turn engineering equations into live monitoring for every equipment on your loop.", list "Pick a KPI, upload an equation picture or paste a formula" / "Link it to tags you already have" / "Get alerts and tickets before equipment fails"; buttons `Maybe later`, `Show me how · 1 min`.
- Steps (`Step n of 6`, dots, `Skip`, `Back`, `Next`/`Finish`; ←/→ keys, Esc ends):
  1. "Click any equipment" — "Select a motor, pump or fan on the loop. Here: Motor 1 in the Sand Muller."
  2. "Open the new KPIs tab" — "It sits next to Equipment, Cards and Connections. The number shows how many KPIs this equipment has."
  3. "Every KPI at a glance" — "Live value, status and how often it is calculated. Orange means a warning is active. Click a KPI to change it."
  4. "Add a KPI" — "Pick from the motor library, upload an equation picture for Claude to read, or paste a formula. Then link tags, set limits and activate."
  5. "Warnings show on the loop" — "The equipment gets a coloured outline and a chip. Operators click it for the reason, the suggested action and a ticket."
  6. "One list for the whole plant" — "Administration › Equipment KPI alerts shows every KPI, its limits and who is told. Tickets go to the existing Tickets module."
- End modal: badge `ALL SET`, `<h2>You are ready</h2>`, "Start with one motor. When it works, use “Apply to similar equipment” to copy its KPIs to the others. Replay this tour from “What's new” in the header."; `Replay`, `Start using KPIs`.

### 3.7 Search (Ctrl+K) and View as
- **Search** (`menu-search-js`, index:1267–1316; shown via `body.ox-srch`): field placeholder/aria-label `Search or jump to`, key hint `Ctrl+K`, list (max 10) of "<page> <small>module</small>", e.g. "Work Orders · Asset Performance · Maintenance"; no hits → `No page called that`. ↑/↓/Enter/Esc. Items = `ORBIX_NAV_ITEMS()` (visible side-panel entries, labelled `Module` or `Module · Group`) plus every Administration card with `data-go` (labelled `Administration`) when the role has `admin`. Ctrl+K on a collapsed panel first expands it (index:1310).
- **View as** (index:1481–1500): popup `<h4>View MyOrbix as</h4>` + every active user as "<name>" over small "<role>" ("Administrator" for Admin), current one marked. Pick → saves who started (`orbix-mnt-v2-viewas-from`), sets `orbix-mnt-v2-who`, reloads. Picking the original admin again ends View as.

### 3.8 Access messages (index:1445–1461)
Toast (bottom centre, `#101828`, 2.6 s): `Your role cannot open Digital Twin.` · `Your role cannot open Administration.` · `Your role cannot open this page.`
Empty state (no page allowed): **"No pages for your role yet"** "Ask an administrator to give your role pages in Administration › Users & alerts › Role configuration."

### 3.9 Other shell screens still in the page
- `#v-data` "Data Management" (index:151–156): "Tags, manual entries and history for the plant." Cards `Tag table` "Every PLC, database and ƒx tag with limits"; `Plant data` "Lab readings and manual entries"; `Calculated tags` "Your formulas from live tags" (hidden, index:115); `QR stickers` "Machine and category QR". **Not reachable** from the side panel (its top tab is hidden, index:364).
- Maintenance overview overlay `#mdOv` (index:276–288): bar `Maintenance overview` · `Open Maintenance` · `✕`, frame `mnt/index.html?only=dash&v=20261217`; opened by the `Maintenance` button the shell adds to the Studio's Publish bar (`#pMntD`, title "Maintenance overview", index:303–311).
- Publish view bar restyle (`BAR_JS`, index:171): buttons relabelled `Main screen`, `Fit view`, `Areas`, `Traceability`, `Fault alarm` (+count), `QR cards`, `Maintenance` (hidden), `Tickets`, `Parameters`, `Reports`, `Exit`; plus icon buttons "Full screen" and "Show side bar and header".
- `▾ Show header` / `▴ Hide header` (`#hbTab`) and `⛶ Full screen` / `⛶ Exit full screen` (`#fsPub`) floating buttons exist but are never displayed (CSS index:89–98).

---

## 4. Roles

### 4.1 Roles and default page keys
Keys: `twin` Digital Twin · `dash` Command Centre · `eq` Equipment · `wos` Work Orders · `plans` Maintenance Plan · `stock` Inventory · `io` Data Integration · `masters` Master Data · `admin` Administration (users, roles, alerts, settings, audit log) · `pa` Process Analytics (shell only, not shown in Role configuration).
Defaults are created in `mnt/legacy.html:1023–1026` (seed) and migrated once (`rcApp`=2) both there (legacy:1029–1031) and in the shell (index:1429–1432).

| Role | twin | dash | eq | wos | plans | stock | io | masters | admin | pa |
|---|---|---|---|---|---|---|---|---|---|---|
| Maintenance Manager | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – | ✓ |
| Maintenance Engineer | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – | – | ✓ |
| Supervisor | – | ✓ | ✓ | ✓ | ✓ | – | – | – | – | – |
| Technician | – | ✓ | ✓ | ✓ | – | – | – | – | – | – |
| Operator | – | ✓ | ✓ | ✓ | – | – | – | – | – | – |
| Store Manager | – | ✓ | – | ✓ | – | ✓ | ✓ | – | – | – |
| Purchase Manager | – | ✓ | – | – | – | ✓ | – | – | – | – |
| Plant Manager | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – | – | ✓ |
| Production Manager | ✓ | ✓ | ✓ | ✓ | – | – | – | – | – | ✓ |
| Admin | always everything (shell `ALL`, index:1423, 1439) |

Page-key aliases (`PAGE`, index:1425–1426): `overview/dash`, `eqd/eqf→eq`, `pf/pm→plans`, `wo/cwo/my/load/cal/short→wos`, `inv→stock`, `setup/mmaster/teams/types→masters`, `users/audit/system→admin`. Any other key (e.g. `eqlib` sent by the Studio) is always allowed (index:1441).

### 4.2 Enforcement
- Hiding (`apply()`, every 4 s and on storage events, index:1463–1479): side-panel entries via `itemAcc`; old menu items via `.ox-noacc`.
- `window.show(v)` guard: `cockpit`/`ploop` need `twin`; `admin`/`adusr` need `admin`; `trace` needs `twin` or `admin` (index:1458). `ORBIX_MNT_GO(v)` guard: `ORBIX_ACCESS(v)` (index:1461). Not guarded: `show('mnt')`, `ORBIX_MNT_DASH()`, the KPI pages `#v-kpis/#v-kplib/#v-cspec` (they switch views directly, kpi.js:640, 619).
- If the page on screen is no longer allowed, `landing()` goes to the first allowed: Digital Twin → dash, eq, plans, wos, inv, setup, io → Administration → empty state (index:1450–1454).
- The Maintenance module reads `parent.ORBIX_ROLE()` and `parent.ORBIX_USER()`.

### 4.3 Sample users (mnt/legacy.html:773–776; e-mail = name lower-cased with dots + `@plant.example`)
u1 R. Senthil · Maintenance Manager · u2 J. Arun · Maintenance Engineer · u3 P. Anand · Supervisor · u4 K. Ravi · Technician · u5 M. Suresh · Technician · u6 S. Prakash · Technician · u7 Bala · Operator (Moulding) · u8 Meena · Store Manager · u9 V. Ramesh · Purchase Manager · u10 A. Kumar · Plant Manager · u11 D. Vijay · Production Manager · u12 **N. Lakshmi · Admin** (IT). The shell's default user is the first active Admin = N. Lakshmi (index:1437).

---

## 5. Flows, step by step

### 5.1 First visit
1. `index.html` head runs `session-guard` (index:5–9): no `orbix.session` in localStorage or sessionStorage → `location.replace('login.html?next=index.html'+hash)`.
2. `login.html` (preview accepts only admin@gmail.com (local preview only), see DEVELOPER 12.3) stores `orbix.session` and returns to `next`.
3. Shell loads: loader; side panel built; `show('cockpit')` (index:334) sets the Studio frame `studio.html?v=20261217` (14.5 MB) with "Opening Digital Twin…"; the Factory View overlay (`plant.html?v=20261217`) is on top (`plant-on`), so the user first sees **Factory View**.
4. `access-js`: no `orbix-mnt-v2` yet → treated as full access, and a hidden 1×1 iframe at −9999 px loads `mnt/legacy.html?seed=1&v=20261217`, which seeds users, roles, teams, inventory. 0.8 s after its `load`: `apply(true)`, a synthetic `storage` event for `orbix-mnt-v2` (side panel re-renders), frame removed (index:1508–1511).
5. Current user = `orbix-mnt-v2-who`, else first active Admin (N. Lakshmi), saved to `orbix-mnt-v2-who`. Footer shows name/role. If the role has no `twin`, `landing()` moves to its first allowed page.
6. When the Studio is ready (polled up to 30 s, index:173–178): Studio theme layer off, light theme, the Studio's `engTick` disabled, shell CSS/JS injected, `KPI_HOOK`, `I18N_HOOK`; during the first 20 s every newly opened loop has its maintenance records emptied once (index:330). 2.5 s later the KPI tour may start (§3.6).

### 5.2 Page switching
- Module pages: `ORBIX_MNT_GO(page,arg)` (index:289–302, guarded index:1461): closes the Maintenance overlay; `inv→stock`; `setup`/`masters` use `mnt/legacy.html`, everything else `mnt/index.html`; adds `?v=` + `window.ORBIX_V` (never set, so `20261217`); replaces the frame only if a different file is loaded; `openMnt()` shows `#v-mnt` and also makes sure the Studio is loaded (the Equipment library reads the loop); then every 200 ms (max 80 tries) when the frame really holds the file and `go` exists: `w.go(page,arg)` once, re-sent up to 3 times while the module still shows `#dash`.
- Shell views: `show(v)` toggles `.view.on` for `v-cockpit`, `v-mnt`, `v-admin`, `v-adusr`, `v-trace`, `v-ploop`, `v-data`, `v-soon` (+ kpi.js `v-kpis`, `v-kplib`, `v-cspec`).
- Version tags `?v=20261217`: studio (index:148, 209), `mnt/index.html` (index:158, 284, 293), `trace.html`, `mnt/legacy.html` (index:158, 1508), `plant.html` (index:921). Studio loads `orbix-mstat.js?v=21`, `orbix-trace.js?v=38`.

### 5.3 Factory View card clicks (plant:158–165)
- Digital Sand Loop card or `Open Cockpit view ›` → `parent.ORBIX_PLANT('loop')` → removes `plant-on` → Process View (the parameter is ignored, index:928).
- Every other card (all have `loop`) → `parent.ORBIX_PROCESS_LOOP(loopId, name)` (index:207–214): id must match `^[A-Za-z0-9_-]{1,40}$`; needs `twin`; sets `#plS` src `studio.html?v=…&process=<id>&pname=<name>`; title "<name> · process loop"; hint if `localStorage['sandman-flowsheet-v2@<id>']` has no blocks; `show('ploop')`.
- In the Studio, `ORBIX_PNS='@<id>'` is appended to the save keys `sandman-flowsheet-v2` and `sandman-loops` (studio.html:10915–10916, 33940); a new process loop is `blankDoc()` named "<pname> loop" (studio.html:32113).
- Cards refresh their loop line on `storage` events for `sandman-flowsheet-v2@*` and on `{orbix:'loops-changed'}` (plant:163–164).

### 5.4 Log out
⋮ › Log out → `ORBIX_LOGOUT()` (index:8): removes `orbix.session` from both storages → `login.html?out=1` ("You have signed out" on the login page). `orbix-mnt-v2-who` and View-as state are **not** cleared.

### 5.5 View as / return
⋮ › View as another user (Admin only, or while viewing) → popup → pick → `orbix-mnt-v2-viewas-from` = admin id (first time), `orbix-mnt-v2-who` = picked id → reload; the whole app now uses that role. ⋮ › `Return to <admin>` → restores `who`, removes `viewas-from`, reload. `ORBIX_VIEWAS()` refuses when `viewState().can` is false.

### 5.6 Phone and tablet (`responsive-shell`, index:1356–1401)
- ≤1180 px (tablet): panel forced collapsed (`body.rc`, 72 px) whatever the saved state.
- ≤760 px (phone): panel becomes a fixed slide-in drawer 280 px (max 86 vw) with a dark scrim; ☰ in the top bar opens it, focus goes to the first button; scrim click or Esc closes; picking a page (`.oni`, `.xsi`, `.xit`) closes it after 150 ms; collapse button hidden; greeting hidden.
- ≤600 px: `phone-header` rules (§2.1).
- Height ≤720 px: tighter old-menu rows (index:676).

---

## 6. UI design

**Fonts.** `assets/frutiger.css` forces `"Frutiger","Frutiger LT Std","Frutiger LT Pro","Frutiger Next Pro","Frutiger Next LT W1G","Segoe UI","Helvetica Neue",Arial,sans-serif` on everything in a cascade layer with `!important` (except KaTeX, code, kbd, `.my`, `.oxmy`); no font files ship (the `@font-face` rules are commented out), so most users get Segoe UI / Helvetica Neue. Google Fonts Inter Tight / Inter / IBM Plex Mono are still loaded (index:15) but mostly overridden. Sizes: panel module headers 15 px/600, entries 14 px/400 (13.5 px under Maintenance), top-bar title 15 px/600, dt-tabs 13.5 px, footer name 14 px, role 13 px, menu 14 px.

**Colours (current visible layer).**
- Top bar `#FFFFFF`, border `#E3E8EF`; title `#0B1320`; dt-tabs track `#F2F4F7`, selected `#FFFFFF`/`#101828`, others `#475467`.
- Side panel (`navgl` + `nav-17dec`): background `#FFFFFF`, right border `#DCDEE0`; group header text `#101828`, separators `#EAECF0`; entry text `#344054`, hover `#F2F4F7`; active entry `#EEF4E6` with 3 px inset bar `#3F7D1E`; active module icon `#3F7D1E`; Maintenance nested header `#1F2937` (hover `#111827`) white text; tree line `#D0D5DD`; avatar `#101828`; role `#1F5FA8`; ⋮ hover `#F2F4F7`; Log out `#B42318`.
- Brand greens: `#9CC22F` (focus ring, mark), `#7C9C24`, `#6C8A1D`, `#5F7B17`, `#3F5410`; live green `#16A34A`/`#22C55E`.
- Status: red `#F04438`/`#B42318`/`#D92D20`, orange `#F79009`/`#B54708`, green `#12B76A`/`#067647`, blue `#2E6FE0` (Factory View main card frame).
- Page backgrounds: shell `#F3F6F9`, Factory View `#F3F5F8`, module frame `#F3F5F7`, loader `#0B0B0C`.
- Focus: `outline:2px solid #9CC22F; offset 3px` (index:100).

**Widths.** Side panel 264 px expanded / 72 px collapsed (`navgl`, index:1190–1191); phone drawer 280 px; header 60 px; screen bars (`#adBar`, `.trbar`) 48 px; old-menu row heights 36/32 px (index:1350–1351); panel rows 40 px headers / 34 px entries / 30 px sub-entries.

**Breakpoints.** 1680 (language name, new-tab button), 1420 (full-screen button), 1200 (What's new chip; Factory View stacking), 1180 (tablet collapse), 1100, 900, 760 (phone), 640, 600 (phone header), height 720.

**Icons.** Inline SVG line icons (Lucide-style, 1.6–1.8 stroke) defined in `P` (index:1594–1627): cube, layers, trend, db, gear, wrench, folder, proc, equip, flow, bolt, pulse, radio, gauge, bars, alert, monitor, sliders, check, search, target, plug, link, shield, archive, grid, users, key, factory, list, cog, chev. Favicon: `assets/ox-mark.png` (and an older inline SVG favicon, index:13). Factory View icons: silo, box, flame, loop, blast, gear, search, truck (plant:109–112).

---

## 7. Hooks and storage

### 7.1 `window.*` hooks defined in this scope
| Hook | Where | Meaning |
|---|---|---|
| `ORBIX_LOGOUT()` | index:8 | clear session, go to `login.html?out=1` |
| `ORBIX_LOADER.show/hide` | index:139 | page loader |
| `ORBIX_OPEN(id,title)` | index:195; wrapped index:934 | open a Studio screen by card id (`AMAP`, index:162–167); wrapper also drops `plant-on` |
| `ORBIX_PROCESS_LOOP(id,name)` | index:207 | open a process loop |
| `openUsersTab(tab)` | index:219 | Users & alerts frame on one section |
| `oxOpenSourcesFromTrace()` | index:247 | from trace.html: open Data sources, then come back to traceability |
| `ORBIX_MNT_DASH()` | index:288 | toggle Maintenance overview overlay |
| `ORBIX_MNT_GO(page,arg)` | index:289; guarded index:1461 | open a module page |
| `ORBIX_PLANT(where)` | index:928 | leave Factory View (show Process View) |
| `ORBIX_ACCESS(key)` / `ORBIX_ROLE()` / `ORBIX_USER()` | index:1441–1443 | access check, role name, `{user,role,mods,admin,ready}` |
| `ORBIX_VIEWAS_STATE()` / `ORBIX_VIEWAS(anchor)` / `ORBIX_VIEWAS_RETURN()` | index:1496–1498 | View as |
| `ORBIX_NAV_ITEMS()` | index:1766 | visible entries for search |
| `ORBIX_V` | read at index:209, 293, 1508 | release tag; never set (default `20261217`) |
| `ORBIX_CONFIG` | orbix-config.js | `equationApi`, `traceApi`, `mailApi` (all `''`) |
| `ORBIX_I18N` {lang,set,watch,mount,t}, `I18N_HOOK`, `ORBIX_DICT` | i18n.js, i18n-dict.js | languages |
| `KPI_HOOK` | kpi.js:106 | inject KPI bridge into the Studio |
| `ORBIX_FLOW`, `OrbixFlow` | orbix-flow-studio.js:13, orbix-flow.js | MyOrbix Engine |
| `ORBIX_BOOKING` | orbix-booking.js | sample booking + mixer cycles |
| `CCTV_DEMO` | orbix-cctv-demo.js | 3 demo clips |
| Studio-side `oxLoopEquip`, `oxDataSources`, `oxCatalog`, `oxShiftStart`, `oxShiftForm`, `oxOpenDataSources`, `oxTraceComp`, `oxTraceOpen`, `oxTraceResetDots`, `oxTraceVessel`, `oxTraceVesselN`, `oxTraceSilos` | orbix-trace.js:271–716 | used by trace.html and kpi.js |
| Internal flags | `__oxBackTrace`, `__oxPend`, `__mntIv`, `__oxBarH`, `__oxPub`, `__oxMntClr`, `__oxK`, `__oxCL`, `__oxCLp` | |
Used but defined elsewhere: `ORBIX_MNT_COUNTS` (mnt/index.html), `ORBIX_LOGIN_SUBMIT`, `ORBIX_FORGOT` (login.html).
postMessage: `{ox:'pub',on}`, `{ox:'fs'}`, `{ox:'hd'}` (Studio → shell), `{orbix:'loops-changed'}` (shell → plant.html).

### 7.2 Storage keys
| Key | Store | Meaning |
|---|---|---|
| `orbix.session` | local or session | `{email,name,at}` sign-in |
| `orbix-mnt-v2` | local | users, roles (`roleCfg`, `rcApp`), events, inventory, email log (shared with mnt/) |
| `orbix-mnt-v2-who` | local | current user id |
| `orbix-mnt-v2-viewas-from` | local | admin who started View as |
| `oxRail` | local | `'1'` collapsed panel |
| `oxNavOpen` | local | open groups of the new panel |
| `oxMntOpen`, `oxDmOpen` | local | open groups of the old (hidden) menu |
| `oxNavStyle` | local | removed on load (old menu-style switch) |
| `sandman-theme` | local | Studio theme (shell forces light if unset) |
| `sandman-flowsheet-v2@<id>`, `sandman-loops@<id>` | local | process loops |
| `orbix.lang`, `orbix.i18n.v1.<lang>` | local | language, translation cache |
| `orbix.kpi.v1`, `orbix.kpi.tour.v1` | local | KPI data, tour seen |
| `oxTrace8` | local | traceability settings + booking (shared trace.html ↔ orbix-trace.js) |
| `oxTraceVis` | local | `{conn,hide}` traceability on canvas |
| `oxTraceDots`, `oxTraceDotCfg`, `oxTraceLayers`, `oxTraceApi` | local | canvas markers (orbix-trace.js) |
| `orbixFlowPrefs` | local | MyOrbix Engine on/off, signs |

---

## 8. Shared scripts

| File | Loaded by | What it is | Visible text it adds |
|---|---|---|---|
| `assets/orbix-config.js` | index:337, trace:2 | deployment settings `ORBIX_CONFIG` | none |
| `assets/i18n.js` + `i18n-dict.js` | index:337 | language layer: English, 中文, 日本語, Deutsch; dictionary of 469 strings per language; anything else is translated by Claude only when the app runs inside claude.ai (`window.claude.use('sample')`), cached in localStorage and a shared `db`; equipment names, tag ids and formulas are protected | language button and menu (§2.3) |
| `assets/kpi.js` (227 KB) + `kpi.css` | index:337 (kpi.css injected, kpi.js:870) | **KPI layer = "Equipment KPIs"**: equation-based KPIs per piece of equipment, a formula engine without `eval`, a KPI library per equipment type, Claude reading an equation picture, KaTeX display, limits/persistence, alerts and tickets via a bridge into the Studio (`__oxK`), chips on the loop, Component spec limits (min/max per component group, Component Master, Excel upload), change history, shared storage via `claude.use('db')` or browser only; plus the Administration "Control centre" restyle | `✦ What's new` chip (hidden); Studio panel tab `KPIs` (+count); pages `Equipment KPI alerts` ("Every equation-based KPI in the plant. Add new ones from the equipment panel in the Live Cockpit.", summary `KPIs`/`Monitoring`/`Drafts`/`Alerting now`, tables `All KPIs`, `Recent alerts`, `Change history`, empty "No KPIs yet.", "No alerts yet.", "No changes recorded yet."), `KPI library`, `Component spec limits`; dialog headings "Equation MyOrbix will calculate", "What MyOrbix understood", "Link each input", "How often to calculate", "An alert fires only when all of these are true", "Alert message", "What the team receives", "Review"; sync label "● Saved for everyone on this MyOrbix" / "● Saved in this browser only. Open MyOrbix inside Claude to share with your team." / "● Connecting to the shared store…"; the tour (§3.6); the Admin cards and pills (§3.4) |
| `assets/orbix-flow.js` | studio.html:54791 | **MyOrbix Flow Engine v0.2**: general "what is inside each piece of equipment" engine (parcels with quantity, lot mix, attributes; mixed and FIFO stores, paths, splits, sinks); browser + Node | none |
| `assets/presets/foundry-sand.js` | studio.html:54792 | foundry green-sand preset: booking rows → records (lot = component, unit = mould, kg sand), six reference layouts, `describe()` (poured %, metal kg/t, "group" vs "heat-load" limits) | labels "Moulding line n", "Pour to shakeout n", "Shakeout n", "Return belt n", "Cooler", "Diverter", "Return hopper n", "Mixer n", "Earlier sand" |
| `assets/orbix-booking.js` | studio.html:54793 | `ORBIX_BOOKING` sample data from `Production_data_1.csv` and `Mixer_cyceldata1.csv`, 162 kg sand per mould, runs on lines `Disa1..3` | none directly |
| `assets/orbix-flow-studio.js` | studio.html:54794 | connects the engine to the Studio: Sand tab, Sand balance pills, Publish click card, Traceability, Sand flow check | "Sand flow check", "MyOrbix Engine: Sand flow check — what is inside every piece of equipment", "The MyOrbix Engine is off. Turn it on from Simulate › Sand flow.", "Running now", "Sand inside now", "Not running", "Empty at the moment.", "Where is its sand now?", "Sand flow settings", "Earlier sand", fix hints such as "Connect it to the next equipment in Design mode." |
| `assets/orbix-mstat.js` | studio.html:54795 | machine status: a STOPPED or NO DATA machine blinks red on the canvas and QR card; demo = Moulding line 3 | Data › "Machine status", "Blink stopped / no-data machines", "No data after (s)", "A machine with no new value for this long blinks red as NO DATA", "Simulate no data from this machine", "Restore data from this machine (simulation)" |
| `assets/orbix-cctv-demo.js` | studio.html:54796 | 2.5 MB: `window.CCTV_DEMO` = 3 base64 WebM clips (≈0.3, 1.1, 1.1 MB), shown for cameras with no stream | none |
| `assets/orbix-cctv.js` | studio.html:54797 | CCTV per process area: admin dialog, area "CCTV" button in Publish, camera tiles, go2rtc/MediaMTX relay | "CCTV cameras", "Assign each camera to a process area (an area can have several). …", "Media relay on the MPM Gateway", "Relay address", "Process area", "— choose area —", "+ Add camera", "Remove camera", "No cameras yet.", "No cameras assigned to this area.", "No stream set", layout choices "Beside the loop" / "Below the loop" / "Thin strip below" / "Floating window over the loop", "Close cameras (Esc)", "Full screen (or double-click the picture)" |
| `assets/orbix-trace.js` | studio.html:54798 (`?v=38`) | component traceability on the canvas: blinking markers on traced machines, popups, layer boxes, shift configuration, data-source catalogue hooks | "Click to see the component", "Component traceability · click: component · drag: move · right-click: size and colour", "Mixer component mix", "No traced sand here yet", "Cycle not complete · n / m moulds", "Colour of the component", "Show component", "Apply to", "All dots", "This one", "Layer box", "Reset position", Shift configuration dialog ("One set of shifts for the whole plant.", "+ Add shift", "Save shifts", errors "Give every shift a name." / "Two shifts have the same name." / "Give every shift a start and an end time.", toast "Shifts saved · production day starts HH:MM") |
| `assets/orbix.css`, `orbix-logo.css`, `frutiger.css` | index:16, 102, 123 | design tokens, loader, animated logo, Frutiger | – |

**How the shell embeds `studio.html`.** One iframe `#app` (index:148) for Digital Twin, plus one iframe per process loop (`#plS`). The shell reaches into it (same origin): `studio(cb)` waits until `asOpen` and `#modal` exist, then injects CSS/JS and runs Studio functions by name (`asOpen`, `rtOpen`, `tkwRules`, `cctvAdmin`, `oxShiftForm`, `setMode`, `setPresent`, `tkPageOpen`, `mntWindow`, `closeModal`). The Studio's own end-of-file scripts: a brand layer that rewrites visible text "DISA n" → "Moulding-n", "Disa" → "Moulding", sets "MyOrbix", "Digital Twin", "MyOrbix ›", "SandMan Gateway" → "MPM Gateway" and the title "MyOrbix — Digital Twin" (studio.html:54771–54788); the preview loader of "Final Version 150T 2" (skipped for `?process=`); and the process-loop empty-canvas fix (studio.html:54799–54803). Inside studio.html "MyOrbix" appears 32 times; "ORBIX" only in code names (`ORBIX_PNS`, `ORBIX_MNT_GO('eqlib',…)` at studio.html:37825).

---

## 9. Problems, dead code, inconsistencies, leftover names

**Visible text still saying ORBIX / SandMan / DISA**
1. kpi.js:16 toast "You can view but not change KPIs on this ORBIX."
2. orbix-cctv.js:417 CCTV dialog "Camera passwords stay in the relay's configuration on the gateway, never in ORBIX." (also comment at :7).
3. trace.html:379 sample data source name "SandMan Production DB", db "SandMan_Prod", user "sandman_ro" (shown in the Data source select and info line); trace.html:381 "Add the SandMan database in **Data › Data sources** first, then pick it here"; trace.html:391 default catalogue "SandMan_Prod".
4. trace.html:174–176, 212, 360 and orbix-trace.js:9–10 line names "DISA-1/2/3" — trace.html is its own frame, so the Studio's DISA→Moulding text rewrite does not reach it; DISA names show in "Loop equipment", "Line configuration" and "Which line is which".
5. i18n-dict.js has the key "DISA waiting for shakeout"; orbix-booking.js lines are "Disa1..3" (data); orbix-mstat.js:40 comment "(DISA-3)".
6. mnt/legacy.html:2753 "Everyone who uses ORBIX. …" (outside this scope, seen in passing).
7. Comments only: index:402 "SandMan dark", index:485 "SandMan pattern".

**Inconsistent wording**
8. Factory View tab vs page heading: tab "Factory View", `<h1>` "Factory Overview", title "MyOrbix · Factory overview", aria "Factory overview", button "Open Cockpit view ›" (the tab is "Process View").
9. "Plant Loop" is still the tab's source label (index:952), renamed by a 0.7 s timer (index:1728): it can flash "Plant Loop".
10. Users frame titles "User management", "Role & access" (index:218) vs side-panel "User Management", "Role & Access".
11. Empty-role message points to "Administration › Users & alerts › Role configuration" (index:1447); the menu now says Administration › Role & Access.
12. Tour step 6 and end text say Equipment KPI alerts is under Administration and "Replay this tour from “What's new” in the header" — the header button is hidden; it is now in the ⋮ menu. Step 6 points at `.mod[data-v="admin"]`, which is hidden, so it shows centred with no spotlight.
13. "Reliability Analytics" is defined twice (ap-rel1 under Maintenance, ap-rel under Asset Performance), index:1644, 1648.
14. Top-bar title written by three scripts (index:396, 766, 1715): "Maintenance" vs "Asset Performance".
15. Plant status shows "Running" even though the Digital Sand Loop is Stopped (plant:133).
16. Comment index:1318 says the menu is "fixed to N2 (Zoho style, dark)", but the code applies `navgl` (Grafana white).
17. trace.html:161 hidden note "Consumption booking SAVELLI (line 1) · 8 Dec 08:13 to 9 Dec 10:25" does not match the loaded data (10–11 Dec, trace:184).
18. Signed-in identity: login stores `admin@gmail.com`, but the app shows the first Admin from sample data (N. Lakshmi); the two are not linked. Log out leaves `orbix-mnt-v2-who` and View-as state.

**Bugs / risks**
19. Search lists hidden "Calculated field alerts" for admins: the `ORBIX_NAV_ITEMS` branch does not skip hidden cards (index:1280; the fallback at :1285 does).
20. Ctrl+K on a collapsed panel expands it and saves that (index:1310).
21. `ORBIX_MNT_DASH()` / `show('mnt')` / KPI pages are not role-guarded (index:288, 313; kpi.js:619, 640).
22. index:330 empties the Studio's maintenance records (`DOC.maint` plans, log, outbox, parts…) for every loop opened in the first 20 s after load: any real records saved in the Studio loop would be wiped on each load.
23. index:177 disables the Studio's `engTick` (its engine timer) whenever the shell attaches.
24. The KPI tour may auto-start over the Factory View overlay; its spotlights target Studio elements that are behind the overlay (kpi.js:683, tourStart does not leave Factory View).
25. Version tags still `20261217` after the 21 Dec release; `ORBIX_V` never set; `<link rel="prefetch" href="studio.html">` (index:102) has no `?v=`, so it prefetches a different URL than the one loaded.
26. trace.html: `#v-live` is hidden with no tab but its render loop still runs every 0.4 s (trace:293–295); `goLive` handler queries a tab that does not exist (trace:349); duplicate `style` attribute on `#goLive` (trace:135); default `DAY0 = new Date(2026,10,13)` (13 Nov) (trace:207).
27. i18n dictionary has old Administration text ("Teams, alerts and tickets in one place. …"), so the current heading is not in the dictionary; outside claude.ai, missing strings never translate.
28. Typo in data file name: "Mixer_cyceldata1.csv" (orbix-booking.js:1).
29. Real customer component names in sample data (TAFE, JD/John Deere, Escorts, CNH, Montanari, Carraro… trace:184; Centurion etc. trace:176; Component Master in kpi.js:693). Check before showing to other customers.

**Dead code still in index.html**
30. Three superseded side-menu builds and five unused menu themes: `.rail` 9 Dec blocks (index:338–582), `.xr` 11 Dec menu and its themes (index:583–1005), N3 Zoho (index:1007–1063), N2 Zoho dark (index:1065–1114), G Grafana dark (index:1124–1186); `.oxmy` grey "My" CSS unused (index:1198–1199, the wordmark is a PNG).
31. `#v-data` Data Management cards view (unreachable), `#hbTab` and `#fsPub` (never displayed), `openMntOld()` (index:316, unused), the hidden plant selector chip "Plant 1 ▾" / `.xsite` "SITE · Plant 1" (no handler), old `SUB` lists (index:470, 573), `menu-search` box styled only for `navgl`, `#plantBack` "Factory overview" button (hidden, index:940), `ADM` key `adRoute` / `AMAP.adRoute` and `dSrc` with no card.
32. `meta name="claude:search"` (index:11) still describes "Live Cockpit", "calendar", "Dark industrial dashboard" — out of date.
