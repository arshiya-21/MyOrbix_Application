# MyOrbix (ORBIX) — Developer handover

**Latest: changes of 21 Dec 2026** (details in section 12). The product name is now **MyOrbix**.

| # | Change | Section |
|---|---|---|
| 11 | **Rename ORBIX → MyOrbix** in all visible text and page titles (369 places). Code names (`ORBIX_*`, `orbix-*`, storage keys) are unchanged | 12.1 |
| 12 | **Final logo** (option 2, "Balanced My"): green mark + grey "My" + ORBIX + BY MPM INFOSOFT, as image files, used in the app menu, landing page and login | 12.1 |
| 13 | **Fix**: icons in the ⋮ menu (side-panel footer) had no size rule and filled the whole menu | 12.2 |
| 14 | **Login page** (`login.html`), sign-in check on `index.html`, **Log out** in the ⋮ menu | 12.3 |
| 15 | **Landing page for myorbix.ai** (`landing.html`, chosen design: white MPM-Group style in green), with **Request an invite** and **Request a demo** forms | 12.4 |
| 16 | **Website assistant** "Ask MyOrbix" on the landing pages (answers from website content; hook for a real AI service) | 12.5 |
| 17 | **Frutiger** as the font for the whole application, through one file (`assets/frutiger.css`) | 12.6 |
| 18 | **Quality pass and fixes**: app top bar fits phones (was 625 px wide), phone menu closes after picking a page, "Ask Sandman" renamed **Ask MyOrbix**, sharper Chairman photo, floating header on the landing page | 12.8 |

**Changes of 16–17 Dec 2026**, on top of the original ORBIX build `ORBIX — Digital Twin (2)`.

| # | Change | Section |
|---|---|---|
| 1 | Side menu: new **Data Management** group (Store stock, Master Data, Import / Export); Calendar removed from the sub-menu; **Dashboard renamed Overview**; Plant selector removed; slightly larger icons and even spacing | 2 |
| 2 | **Automatic stock check** for material-shortage work orders on a timer (Off / 5 / 15 / 30 / 60 min), on every stock change, and with Check now | 3.4–3.5 |
| 3 | **Priority-based stock reservation**: PM plan priority, then planned / due date; the same stock is never reserved twice (the 10 + 8 vs 12 example) | 3.3–3.4 |
| 4 | Emails: "All materials available" to the Maintenance Manager, "Material shortage" to Store and Maintenance Managers, one per change of state | 3.6 |
| 5 | **Work orders › Material shortages** tab: the Store Manager records SAP PR, PO, delivered date and received quantity; received stock is handed out by priority. The whole loop stays inside Maintenance | 3.9 |
| 6 | Fixes: tabs no longer jump; menu clicks right after Master Data no longer land on the wrong page; compact one-line stock-check bar; inner pages versioned so browsers never show an old copy | 2, 3.7, 3.9, 8 |
| 7 | **Accessibility and small screens** (WCAG 2.2 AA): phone ☰ menu, tablet auto-collapse, keyboard access to rows, 12 px minimum text, 24 px targets, named icon buttons | 6 |
| 8 | **Digital Twin tabs**: Factory View and Process View; **new Factory View**: the foundry as one flow, raw material to dispatch; **process loops** (pilot: Melting) | 7 |
| 10 | **New side panel, app-wide roles, Administration re-arranged**: Digital Twin · Asset Performance · Process Analytics · Data Management · Administration; Users & alerts moved to Administration and now controls the whole app; Admin always has everything; "View as" in the ⋮ menu | 10 |
| 9 | **Workflow audit fixes**: one work order list (Master Data stops its own), 4 more email alerts (new request, assigned, submitted for validation, overdue), PM work orders go to the store automatically, store can resolve a part outside the store, no deleting equipment with open work, role and stage checks inside every action | 9 |

## What is in this bundle

| Path | What it is |
|---|---|
| `DEVELOPER.md` | This document |
| `app/` | **The complete MyOrbix application with every change applied, ready to run** (131 files, including the 21 Dec changes). Use this as the code base |
| `changes/21-dec/orbix-21dec.patch` | **21 Dec changes only**, as a git patch against the 18 Dec `app/` (45 files: 20 changed, 25 new, images included). From the 18 Dec `app/` folder: `git apply --binary -p1 orbix-21dec.patch`. Checked: applying it to the 18 Dec app gives exactly this `app/` (0 differences) |
| `changes/21-dec/src/` | The 45 files changed or added on 21 Dec, same paths as in `app/`. `changes/21-dec/files.txt` lists them (new / changed) |
| `changes/orbix-changes.patch` | 16–17 Dec changes against the original build. Apply from that app's root with `patch -p1 < orbix-changes.patch` |
| `changes/src/` | (16–17 Dec) The 6 changed files on their own, same paths as in `app/`: `plant.html` (new Factory View, section 7.1), `studio.html` (one loop per process, section 7.2), `index.html` (ORBIX shell: side panel, app-wide access, Digital Twin tabs, Administration cards, page switching, phone / tablet layout), `mnt/index.html` (Maintenance: stock check, reservation, priority, material shortages, alerts, workflow checks, accessibility), `mnt/legacy.html` (Master Data and Users & alerts: roles for the whole app, no own work-order automation), `assets/orbix-config.js` (`mailApi` setting) |
| `server/stock-allocation.js` | The stock-reservation rules as a pure function, for a server-side job |
| `server/stock-allocation.test.js` | 9 tests for the rules, including the 10 + 8 vs 12 example |
| `tools/serve.py` | Local web server for `app/`, with `Cache-Control: no-cache` (the browser checks for updates) |

For the 16–17 Dec changes, every other file was unchanged from the original build. Checked at the time: the patch applied to the original files gives exactly the files in `changes/src/` and `app/` (all 106 files compared). `studio.html` changes are a few short lines (section 7.2); the rest of the 14 MB file is unchanged.

## Run it

1. `python tools/serve.py` (Python 3). It serves `app/` on http://localhost:8000. Opening `app/index.html` straight from disk does not work, because the shell loads its modules in frames.
2. Open http://localhost:8000. You are sent to `login.html` first. Preview sign-in: **admin@gmail.com** (local preview only; password not listed) (browser-only check, section 12.3). After sign-in you are the Admin (N. Lakshmi). Use ⋮ › **View as another user** to see MyOrbix with another role, ⋮ › **Return to …** to come back, and ⋮ › **Log out** to sign out.
   The landing page is at http://localhost:8000/landing.html (section 12.4).
3. Tests: `node server/stock-allocation.test.js` (9 tests, all pass).

Sample data is kept in the browser (localStorage `orbix-mnt-v2` and the module's own store). A new browser starts from the sample data.

> Line numbers in this document were exact when each section was written; later sections added code above them. If a number is off, search the file for the named function or `id="…"` instead.

---

## 1. App structure (for orientation)

ORBIX is a static web app with no build step. Serve the folder over HTTP (e.g. `python -m http.server 8000`) and open `index.html`. Opening it from disk does not work, because the shell loads modules in iframes.

| Page | Role |
|---|---|
| `index.html` | Shell: side menu (`.xr`), top bar, Digital Twin dashboard. Loads modules into iframe `#mnF`. |
| `mnt/index.html` | Maintenance module: overview, equipment, PM plans, work orders, Store stock, Import / Export. |
| `mnt/legacy.html` | Master Data (teams, types, users & alerts, email log). Also seeds the shared inventory. |
| `studio.html`, `plant.html`, `trace.html` | Digital Loop Studio, factory overview, traceability. Not changed. |

`window.ORBIX_MNT_GO(page)` in `index.html` opens a Maintenance page in `#mnF`. `inv` maps to `mnt/index.html#stock`, and `setup` maps to `mnt/legacy.html#setup`.

**Data store.** `mnt/index.html` talks to a small document store (`db.collection(...)`, `db.doc(path).set(...)`), which this build keeps in the browser. The paths used here are:

| Path | Content |
|---|---|
| `wos/<id>` | Work orders |
| `plans/<id>` | PM plans |
| `equipment/<id>` | Equipment |
| `stock/<sapCode>` | Stock documents |
| `settings/main` | General settings |
| `settings/matcheck` | **New.** Check frequency |

**Shared inventory.** localStorage key `orbix-mnt-v2` holds the ORBIX inventory (`mats`) and the users, event alerts (`events`) and email log (`log`) used by Master Data. When it exists, `stock/*` reads come from `mats` (`onHand = sap.stock − sap.blocked`), and `stock/*` writes go through `stockSet()` to `mats[].sap.stock`. The reserved figure is always derived from work orders.

---

## 2. Side menu changes — `index.html`

> The side menu was later replaced by the new side panel; the final menu, names and access rules are in **section 10**. This section records the earlier steps that the new panel still builds on (the hidden old menu's handlers).

### 2.1 Calendar removed from the Maintenance sub-menu
The `['cal','Calendar']` entry was removed from the sub-menu list. The calendar page still exists in `mnt/index.html` (route `cal`) and can still be opened from the "Calendar view ›" link on the Maintenance overview and from the Work orders planning view.

### 2.2 New module: Data Management
The Maintenance group now has Overview, Equipment, PM plans and Work orders. **Dashboard was renamed Overview** (side menu `SUB`, page heading "Maintenance overview", the module's own menu, the role-access list `RM_MODS`, the "Back to overview" button and the shell's pop-out title). The route key stays `dash`, so links and saved roles still work. The new Data Management group has Store stock, Master Data and Import / Export. The pages themselves did not move; they are still served by `mnt/index.html` and `mnt/legacy.html`.

| Line | Change |
|---|---|
| 242–251 | `ORBIX_MNT_GO()`: only one page switch pending at a time (`window.__mntIv`), the page is sent only once the frame really holds the target file, and it is sent again if the module still opens on its default Overview page. Fixes menu clicks (mostly right after Master Data, which is a different file) landing on the wrong page. This race was already in the original build |
| 652–654 | `SUB` (Maintenance pages), `DSUB` (Data Management pages), `DK` (their keys), `subHtml()` renderer |
| 660–669 | MODULES count shows `03`. Second `.xgrp[data-g="dm"]` with button `.xit[data-g="dm"]` and its own fly-out |
| 683–684 | `dgrp` / `dBtn` handles. `inDm()` is true when the Maintenance iframe is on a Data Management page |
| 689 | Maintenance button goes to the Maintenance overview when you are on a Data Management page |
| 695–698 | `setDmOpen()`, open state kept in `localStorage.oxDmOpen`. Data Management button opens Store stock; a second click folds the group |
| 712–715 | `syncMod()`: highlights Data Management (not Maintenance) on `inv` / `setup` / `io`, and sets the top bar title to "Data Management" |
| ~728 | Red alert dot is per group (`.xgrp .pip`, on when the group has a `.rd.al` badge) |
| 733, 737 | Collapsed-menu tooltips skip both group buttons, which show their fly-out instead |
| 1224–1226 | Ctrl+K search labels each page with its own module and adds "Data Management" as a module |
| 1271–1280 | CSS: open/active look of the Data Management header, matching Maintenance |
| 708 | `MAP` gains `short:'wos'`, so Work orders stays highlighted on its Material shortages tab |
| 1281–1298 | `<style id="nav-icon-size">`, last in the page so it wins over the theme layers: side-menu icons slightly larger (module icons and footer buttons 16 → 18 px, search 15 → 16 px), and the **Plant selector (`.xsite`) hidden** in both expanded and collapsed menu, with 10 px space under the search box. Even spacing: module rows 36 px, page rows 32 px, 2 px between rows, 6 px extra before each group, 10 px either side of the divider, and page labels aligned with their module label (46 px). It is hidden, not deleted, because the shell's scripts still look up `.xsite` |

Pages are still reached by key, so nothing else needed to change. The page headings inside `mnt/` (e.g. "Maintenance" above "Store stock") were not changed.

---

## 3. Automatic stock check and stock reservation — `mnt/index.html`

### 3.1 Requirement
1. ORBIX re-checks stock for Material Shortage work orders on a timer that can be set (e.g. every 15 or 30 minutes).
2. When all material for a work order is available, ORBIX reserves it, moves the work order on, and emails the Maintenance Manager.
3. When the store person updates inventory by hand, ORBIX re-checks and updates the shortage work orders.
4. The same stock is never reserved for more than one work order. When several PM plans need the same material, stock goes by PM plan priority and execution sequence.

**Example.** PM Plan 1 needs 10, PM Plan 2 needs 8, and stock is 12. Plan 1 gets 10, 2 are left, so Plan 2 is a material shortage.

### 3.2 Work order stages (existing)
`0` Planned → `1` Material check → `2` Approval → `3` Assigned → `4` In progress → `5` Closure review → `6` Closed. A value below 0 means Cancelled.

Each part line is `spares[] = { n, sap, q, st }`, where `st` is `'' | 'Checking' | 'Reserved' | 'Short'`. "Material shortage" means stage 1 with at least one `Short` line (`isShort(w)`).

For this flow, "creating the work order" is the existing step from Material check (hold) to Approval. The work order already exists from the moment the PM plan raised it.

### 3.3 Priority

| Item | Rule |
|---|---|
| Levels | `PRIO = ['Critical','High','Medium','Low']` |
| PM plan | New field `plan.priority`, set on the plan form (Resources block). If empty, it comes from equipment criticality: A → High, B → Medium, C → Low (`planPrio(p)`). |
| Work order (`woPrio(w)`) | 1) its PM plan's priority, live, so changing the plan re-orders its open work orders. 2) otherwise `w.priority` (manual work orders; the form now offers Critical too). 3) otherwise Breakdown → Critical, else Medium. |
| New PM work orders | `makeWO()` stores `priority: planPrio(p)` |

**Execution sequence (`woSeq`).** Sort by priority, then planned date (or due date when not planned), then work order number.

### 3.4 Allocation rules (`autoMaterial(src)`, line 678)
Every check rebuilds the allocation from on-hand stock and the work orders, so stock cannot be reserved twice, even after manual edits.

```
pool[part] = on-hand stock (SAP stock − blocked)

1. COMMITTED: work orders in stages 2..5 keep their Reserved lines while stock allows.
   Order: started jobs (stage ≥ 4) first, then woSeq.
   - The work order fits (or has started): subtract its quantities from pool.
   - It does not fit (stock was lowered below what is reserved) and it has not started:
     reserved lines go back to 'Checking', the work order goes back to stage 1, and the history is logged.

2. QUEUE: stage-1 work orders, plus any just sent back, sorted by woSeq. For each part line:
   - pool ≥ full quantity: st='Reserved', pool −= q, avail = free stock at that moment
   - otherwise: st='Short', avail = free stock (0 if not in store stock),
                by = work orders that took this part first (committed + earlier in the queue)
   - every line Reserved: stage 1 → 2 (Approval), "ready" email
   - a line became Short for the first time: "short" email

3. SAVE: only changed work orders are saved. In a store without the shared inventory,
   stock/<code>.reserved is rewritten to the sum of Reserved lines.
```

| Behaviour | Why |
|---|---|
| A line is reserved only when its full quantity is free; there are no partial quantities | Avoids splitting a part across jobs |
| Each line is earmarked on its own: a higher-priority job holds a free line even while it waits for another part | Its place in the queue is kept |
| Once a job reaches Approval, a higher-priority job arriving later cannot take its parts | Stops parts moving back and forth. The reservation is released only by a stock drop, cancel or close |
| Started jobs (In progress and later) always keep their parts, even if a count shows less | Parts may already be issued. Lower jobs give way |
| `matBusy` / `matAgain` let only one check run at a time; a request arriving during a run triggers one more run straight after | Two overlapping checks could otherwise act on the same stock |

**Triggers.**

| Trigger | Where |
|---|---|
| Any store snapshot (work orders, stock, plans, equipment) | Existing `sub()` → `autoMaterial()` |
| Store person saves stock on the Store stock page | `A.ivStock` |
| "Check now" button | `A.matNow` |
| "Re-check stock" on a work order | Existing |
| Work order released to the store (stage 0 → 1) | Existing |
| Timer | Line 727: every 20 s, if `Date.now() − S.mat.lastRun ≥ matEvery() min`, runs `autoMaterial('scheduled')` |

### 3.5 Check frequency
| Item | Detail |
|---|---|
| Setting | Document `settings/matcheck = { every, by, at }`, subscribed at line 2180 into `S.matcfg` |
| Values | `MAT_EVERY`: 0 (Off), 5, 15, 30, 60 minutes. Default 15 when not set |
| Who can change it | Roles with stock (`can('stock')`) or work-order approval (`can('approveWO')`) rights |
| Off | Stops the timer only. Change-triggered checks still run |
| Run record | `S.mat` in localStorage `orbix-matcheck`: `lastRun` (ms), `last` (`{at, src, checked, released[], back[], moved, queued}`), `lastChange`, `mailed` (email de-duplication) |

### 3.6 Emails
`evMail(k, subject, body, woNum, extra)` (line 654) uses the existing Master Data alert setup in `orbix-mnt-v2.events`:

| Event `k` | Name in Master Data | Default recipients | Sent when |
|---|---|---|---|
| `ready` | All materials available | Maintenance Manager | A work order's parts are all reserved and it moves to Approval |
| `short` | Material shortage | Store Manager, Maintenance Manager | A work order gets a new short line, or is sent back by a stock drop |

- **Recipients:** active users whose role is listed in the event, plus any extra addresses (`mails`). The roles and addresses can be edited in Master Data › Users & alerts › Event alerts.
- **Email log:** each email is added to `orbix-mnt-v2.log` (newest first, max 400) and shows in Master Data › Email log.
- **Sending:** set `mailApi` in `assets/orbix-config.js`. ORBIX then `POST`s each email as JSON:
  ```json
  { "event": "ready", "to": ["R. Senthil <r.senthil@plant.example>"], "subject": "...", "body": "...", "wo": "WO-2026-0202" }
  ```
- **No duplicates:** each work order sends one email per change of state (`S.mat.mailed["ready:<id>"]` / `["short:<id>"]`). A ready email clears the short key and the other way round. Keys are removed when the work order leaves stages 1–5.

### 3.7 Screen changes
| Screen | Change |
|---|---|
| Store stock (line ~1413) and Work orders › Material shortages | "Automatic stock check" bar (`matBar()`, line 757), one compact line (CSS `.mc-*`, line ~419): frequency, last check / count checked / on hold, next check, last released (shortened with "…" when space is short, full text on hover), Check now. The explanation is the bar's hover tooltip. It wraps only below 760 px. Store stock keeps its hold banner; the shortage table itself is only in Work orders (section 3.9). |
| Store stock › part › Details (~1404) | "Update stock in hand" with Save stock (store roles). Saves `stock/<code>` with the new `onHand`, re-checks and reports released / sent-back work orders. |
| Store stock › part › Used on | "Reserved for work orders" and "Waiting for this part" lists in queue order, with priority and quantity needed |
| Work order › Material check (~1340) | Priority chip, place in queue ("number 6 of 7"), Free column, one summary line per short part ("Reserved first by 5 other work orders (higher priority or earlier date) · Show which"; the list of work orders is folded in a `<details>`, CSS `.by-s` / `.by-d`), PR / PO / delivered date per short part with "Update shortage" (store roles), timer and last check |
| Work order › Details | Priority always shown ("from PM plan" when inherited) |
| PM plan form (~1301) | Priority select, defaulting from equipment criticality. Saved as `plan.priority` (~1890) |
| Manual work order form | Priority now includes Critical |

### 3.8 Data model additions
| Where | Field | Notes |
|---|---|---|
| `plans/<id>` | `priority` | `Critical \| High \| Medium \| Low`. Missing → from equipment criticality |
| `wos/<id>` | `priority` | Stored on new PM work orders. PM work orders follow their plan live |
| `wos/<id>.spares[]` | `avail` | Free stock when last checked |
| `wos/<id>.spares[]` | `by` | Work order numbers that got this part first (Short lines) |
| `wos/<id>.spares[]` | `auto`, `notifiedAt` | Existing fields, still set |
| `settings/matcheck` | `every`, `by`, `at` | New document |
| `orbix-mnt-v2.prq[]` | `po`, `eta`, `recv`, `wos[]`, `upd{by,at}` | Added to the existing purchase-request records (section 3.9). `status` now also takes `PR raised`, `Ordered`, `Part received` |

Existing data needs no migration: missing fields fall back as described.

### 3.9 Material shortages: Store Manager updates (added 16 Dec)

**Requirement.** The Store Manager must be able to update a material shortage: SAP purchase request, purchase order, delivered date and received quantity. This is the same as the old "Shortages & purchase" tab in `legacy.html`, which was removed on 9 Dec. Receiving stock must release the waiting work orders without breaking the priority rules.

**Design: one purchase record per part, not per work order.** Received stock goes into the shared pool, and `autoMaterial()` gives it out by priority (3.4). If a record belonged to one work order, typing "received" on its row could silently fill a higher-priority job instead. So a delivery is recorded against the part, and the waiting work orders are listed with it in queue order.

| Item | Detail |
|---|---|
| Where the data lives | The existing purchase-request list `orbix-mnt-v2.prq` (also used by Store stock › part › Purchase and Master Data). One open record per part; a new one starts once a record is fully received. Work orders do not copy it; they read it (`prqFor(code)`). |
| Record | `{ id:'PRQ-0001', code, qty, need, note, status, by, at, pr, po, eta, recv, wos[], upd:{by,at} }`. `qty` is the short quantity when the record is created, and `need` is the earliest needed-by date of the waiting work orders. |
| Status (`prqStatus`) | `Requested` → `PR raised` (PR set) → `Ordered` (PO set) → `Part received` (0 < recv < qty) → `Received` (recv ≥ qty) |
| Who can update | `can('stock')` or `can('purchase')` (`shCan()`). Others see the panel read-only. |
| Save (`A.shSave`) | 1) Saves the record. 2) If PR / PO / delivered date / received changed, adds a history line to each waiting work order ("Store: Filter element — PR … · PO … · delivered … · 2 received"). 3) The **increase** in received quantity is added to `stock/<code>.onHand` (in the shared inventory, `mats[].sap.stock`). 4) Runs `autoMaterial('received')`. The released work orders move to Approval and the "ready" emails go out as in 3.6. 5) A toast reports what was released. |
| Guard | Received quantity for a part that is not in store stock is refused: add it from SAP first. |

**Screens.**

| Screen | Change |
|---|---|
| Work orders › **Material shortages** tab (route `short`, `vShort()` line 767, tabs `woTabs()` line 765, table `shPanel()` line 776) | Second tab on the Work orders page, next to "Work orders", with a red count. No separate menu item: the side menu keeps Work orders highlighted. Hidden for technicians. One row per short part: material and supplier, short quantity and free stock, waiting work orders in queue order (priority, need), needed by (red when late), SAP PR, SAP PO, delivered date (red when after needed-by), received, status, and **Update**. Shown only while something is short. |
| Update dialog (`shDlg()`, line 745; drawn from `render()`, line 870) | SAP PR, SAP PO, **Delivered date** (stored as `eta`), received quantity, plus a summary: short, free, needed by and the waiting list. Opened from the panel, from the work order, or from the part's Purchase tab. |
| Work order › Material check | Each short line shows its PR / PO / delivered date / received, or "No PR / PO yet", and an "Update shortage" link for store roles. "Open store stock" became **All material shortages** (line 1482), which opens the tab. |
| Links that used to leave Maintenance | Top-bar "N on material hold" chip and the dashboard's "parts short · Follow up" card now open Work orders › Material shortages instead of Data Management › Store stock. |
| Store stock › part › Purchase | Requests show PR, PO, delivered date and received, the status chip uses the new statuses, and the open record has **Update**. |

Code: helpers `prqStatus`, `prqList`, `prqFor`, `prqText`, `shortParts`, `shCan`, `shDlg`, `matBar`, `woTabs`, `vShort`, `shLine` and `shPanel` (lines 732–776), actions `shOpen` / `shNo` / `shSave` (line ~1942), CSS `.wo-tabs` and `.sh-*` (line 399). Both tabs draw exactly the same page heading, so the tab bar never moves when you switch; `html{scrollbar-gutter:stable}` (line 394) keeps the layout from shifting sideways when a page is shorter than the window. The route uses the same role access as Work orders.

**Tested in the app (16 Dec 2026).** Filter element, pump strainer (10004561): 0 in stock, 6 work orders waiting. Entered PR 3100045990, PO 4500129001, delivered date 19-Dec, received 2. Stock became 2. MR-2026-0112 and MR-2026-0129 (first two in the queue, High) moved to Approval, with "ready" emails to the Maintenance Manager. The other four stayed short with the PR / PO in their history. The row then showed 4 short, "Part received". No script errors.

**Server version.** In production the received quantity comes from the SAP goods receipt, not from typing. Run the stock check after each goods receipt (section 4, step 1).

---

## 4. Moving the check to the server (recommended for production)

In this build the timer runs in the browser while `mnt/index.html` is open. Opening Master Data swaps the iframe to `legacy.html` and pauses it. For checks around the clock:

1. Run `server/stock-allocation.js` as a scheduled job every `settings/matcheck.every` minutes. Also run it after each SAP stock sync and goods receipt, and after work orders are created, cancelled or closed.
2. Input: open work orders (stages 1–5), on-hand stock per SAP code (stock − blocked), PM plans (priority, eqId), equipment (crit).
3. Output: save the changed work orders and the reserved total per material. Email `released` (ready) and `shortNew` / `sentBack` (short), using the de-duplication rule in 3.6.
4. Run it inside one database transaction, or under a lock on the materials concerned, so two runs (timer + manual stock update) cannot interleave. This plays the same role as `matBusy` in the browser.
5. Keep the browser check as is. It gives instant feedback, and because each run rebuilds from scratch, both sides arrive at the same result.

Suggested tables, if you move off the document store:

```sql
CREATE TABLE pm_plan        (id VARCHAR PRIMARY KEY, eq_id VARCHAR, priority VARCHAR(8) NULL, ...);
CREATE TABLE work_order     (id VARCHAR PRIMARY KEY, num VARCHAR UNIQUE, plan_id VARCHAR NULL, kind VARCHAR,
                             priority VARCHAR(8) NULL, stage SMALLINT, due DATE, planned DATE NULL, ...);
CREATE TABLE wo_part        (wo_id VARCHAR, line SMALLINT, sap_code VARCHAR, qty NUMERIC, status VARCHAR(10),
                             avail NUMERIC NULL, notified_at TIMESTAMP NULL, PRIMARY KEY (wo_id, line));
CREATE TABLE stock          (sap_code VARCHAR PRIMARY KEY, on_hand NUMERIC, blocked NUMERIC, updated_at TIMESTAMP);
CREATE TABLE stock_check    (id SERIAL PRIMARY KEY, every_min SMALLINT, updated_by VARCHAR, updated_at TIMESTAMP);
CREATE TABLE purchase_req   (id VARCHAR PRIMARY KEY, sap_code VARCHAR, qty NUMERIC, need_by DATE, pr_no VARCHAR NULL, po_no VARCHAR NULL,
                             eta DATE NULL, received NUMERIC DEFAULT 0, status VARCHAR(16), note VARCHAR, raised_by VARCHAR, raised_at TIMESTAMP,
                             updated_by VARCHAR, updated_at TIMESTAMP);
CREATE TABLE purchase_req_wo (req_id VARCHAR, wo_id VARCHAR, PRIMARY KEY (req_id, wo_id));
CREATE TABLE mail_sent      (wo_id VARCHAR, event VARCHAR(8), sent_at TIMESTAMP, PRIMARY KEY (wo_id, event));
-- Reserved per material = SUM(qty) FROM wo_part JOIN work_order WHERE status='Reserved' AND stage BETWEEN 1 AND 5
```

---

## 5. Testing

**Unit.** `node server/stock-allocation.test.js` runs 9 cases:
1. The 10 + 8 vs 12 example
2. Same priority, earlier date first
3. Stock received releases the waiting job
4. A committed job keeps its parts
5. A stock drop sends back the lowest job
6. A started job keeps its parts
7. A part not in stock
8. Priority from criticality and Breakdown
9. A part resolved outside the store (`Direct` / `NotNeeded`) takes no stock and releases the job

**In the app (done on 16 Dec 2026).** Elevator bucket 10004580, with 8 already reserved by WO-2026-0103 (Assigned).

| Stock in hand | Result |
|---|---|
| 20 (12 free) | Plan 1 (High, 10) → Approval. Plan 2 (Medium, 8, earlier due) short, 2 free, "after WO-…0201, WO-…0103" |
| 28 | Plan 2 → Approval. "All materials available" email to R. Senthil (Maintenance Manager) |
| 19 | WO-2026-0103 (Medium, latest date) back to Material check, 1 free. Shortage email to Store and Maintenance Manager |
| Timer at 5 min | Ran by itself (`src = 'scheduled'`). Plan priority saved from the form. No script errors |

**Manual checklist after deploying.**
- Change a PM plan's priority while two of its work orders compete for one part → the queue order on the work order page changes.
- Set Off / 15 / 30 on Store stock → "Next by" updates. With Off, a stock save still re-checks.
- Lower a part's stock below what is reserved → the right job returns to Material check, and its history shows why.
- Master Data › Email log shows one email per change of state, not one per check.
- Work orders › Material shortages › Update: enter a received quantity smaller than the shortage → only the top work orders in the queue move to Approval, the row shows "Part received" and the rest stay short.
- Log in as a role without store rights → the panel is read-only and has no Update buttons.
- Switch Work orders ↔ Material shortages quickly → the tabs and buttons stay in place. Click Master Data, then straight away another menu page → that page opens (not the Overview).

---

## 6. World-standard pass: accessibility and small screens (16 Dec)

Audit of every page against WCAG 2.2 AA, consistency and phone / tablet layout, then fixes. After the fixes the audit reports zero issues on Overview, Equipment, PM plans, Work orders, Material shortages and Store stock.

| Finding | Fix | Where |
|---|---|---|
| Phone: side menu stayed open (264 px), page got 126 px | Below 760 px the menu is hidden and slides in from a ☰ button at the left of the top bar, over a dimmed page. Escape, the backdrop or picking a page closes it. Collapse arrow hidden on phones | `index.html` `<style id="responsive-16dec">` (line 1299), `<script id="responsive-shell">` (line 1314) |
| Tablet: menu took a third of the screen | 761–1180 px: menu starts collapsed (icons only, 72 px). It is not saved as the user's choice; above 1180 px the saved choice (`localStorage.oxRail`) applies again | same script |
| 4 icon buttons had no name | `aria-label` taken from each button's `data-tip` (Collapse, Full screen, Open in new tab, What's new); the ☰ button has "Open menu" / "Close menu" and `aria-expanded` | same script |
| Clickable table rows could not be used with the keyboard | Every `[data-act]` element that is not a native control gets `tabindex="0"` (and `role="button"` unless it is a table row); Enter or Space opens it. A `MutationObserver` keeps new rows covered after each render. Visible focus ring (`:focus-visible`) | `mnt/index.html` `<script id="a11y-keys">` and `<style id="a11y-16dec">` (line 2399) |
| Text under 12 px (table headers, labels, chips) | In the module's stylesheets, 11–11.5 px → 12 px and 10–10.5 px micro-badges → 11 px (48 values). Inline template styles were not changed | `mnt/index.html` `<style>` blocks |
| Buttons fell back to Arial | `button, input, select, textarea { font-family: inherit }` | `<style id="a11y-16dec">` |
| Targets under 24 px | Info buttons `.ib` 18 → 24 px; text-link buttons `button.link` at least 24 px tall | `<style id="a11y-16dec">` |

Not changed: the Overview's coloured stat cards were flagged for contrast by the automatic check, which cannot read gradient backgrounds; by eye the white text on them is readable. Chart labels inside SVGs scale with the chart.

**Manual checks.** Phone (390 px): ☰ opens the menu; picking a page closes it. Tablet (820 px): menu shows icons only. Keyboard: Tab to a work-order row, press Enter, the work order opens.

---

## 7. Digital Twin: Factory View and Plant Loop tabs (16 Dec)

> The "Plant Loop" tab is now labelled **Process View** (section 10.1).

Digital Twin now has two tabs in the top bar, next to the title. They show only while Digital Twin is open.

| Tab | Shows | Notes |
|---|---|---|
| **Factory View** | The Factory overview (`plant.html`): plant status, the process tiles, downtime, alerts | Opens first, as before |
| **Plant Loop** | The existing single loop in the Studio (Design / Simulate / Publish), unchanged | Same as "Open full drawing" |

Code: `index.html` `<style id="dt-tabs">` (line 887) and `<script id="dt-tabs-js">` (line 897). The tabs only switch the existing `#v-cockpit.plant-on` state (`ORBIX_PLANT('loop')` for Plant Loop), so everything that already opened the loop or the overview keeps working; a `MutationObserver` keeps the selected tab in step. The old floating "Factory overview" button (`#plantBack`) is hidden. Keyboard: Tab to the tabs, Left / Right to switch.

**Pending.** The connected process-step screen (Raw material receipt → … → Casting cooling & knockout, with status, open counts and parameter cards per process) is not in this build. When that build is available, it replaces the Factory View content; the tabs stay as they are.

### 7.1 New Factory View (`plant.html`, 17 Dec)

The Factory View now shows the foundry as one flow, from raw material to dispatch, as in the approved design:

`Material Handling → Core Making → Melting ↘ Digital Sand Loop → Shot Blast & Fettling → Machining → Inspection → Dispatch`

| Part | Detail |
|---|---|
| Status strip | Plant status (running count of monitored processes, and what is stopped) · Equipment effectiveness · **Rejection rate** with its limit · Open alerts |
| Process cards | Name, icon, status (Running / Watch / Stopped / No data), picture, two figures. The **Digital Sand Loop** card is the large one with the loop drawing; it covers sand preparation, mixing, moulding, pouring and sand return. A stopped process gets a red frame and the reason |
| Blank processes | Material Handling, Core Making, Machining, Inspection and Dispatch have no data and no picture yet: they show the name, a blank picture area, "—" and **No data**, and are left out of the running count |
| Panels | Process status (every process), Downtime today, Alerts and notifications ("latest 3 of 4"), Energy today (MWh per area, adds up to the total) |
| Clicks | Digital Sand Loop, Melting, Shot Blast & Fettling and "Open Cockpit view" open **Process View** (`parent.ORBIX_PLANT('loop')`) |
| Layout | Desktop: two rows with arrows and the orange line from Melting into the Sand Loop (drawn by script, follows resizing); scaled to fit the window like before. Below 1200 px the flow stacks; on phones one card per row |

**Fixed against the design:** "Throughput 152 of 269 moulds" was the live-tags figure in the wrong box, so that box shows the **rejection rate** instead (kept from the earlier page); the Sand Loop shows **Stopped** because Moulding line 2 is stopped; the alerts panel says it lists the latest 3 of the 4 open alerts; the energy split is in MWh and adds up to the total; repeated "310 /h" figures are not invented for processes without data.

**Adding data or a process:** all cards come from `PROCESSES` at the top of the script in `plant.html` (`name`, `icon`, `status`, `pic`, `vals`, `go`). Fill `pic` and the `vals` when a process gets a picture and data; add an entry to add a process. Later this list should come from the process master (section 7, Planned).

### 7.2 One loop per process (18 Dec)

Every process has its **own loop drawing in the Studio**, kept apart from the Digital Sand Loop: Material Handling (`mh`), Core Making (`core`), Melting (`melting`), Shot Blast & Fettling (`fet`), Machining (`mach`), Inspection (`insp`), Dispatch (`disp`). The Digital Sand Loop card still opens the existing loop (Process View). Melting was the pilot; the table below uses it as the example.

| Step | What happens |
|---|---|
| Open | Factory View › **Melting** card (line "No loop yet · Build loop ›") → screen "‹ Factory View / Melting · process loop" with its own Studio frame: `studio.html?process=melting&pname=Melting` (`window.ORBIX_PROCESS_LOOP(id, name)` in `index.html`) |
| First time | A **blank** drawing named "Melting loop", in Design mode, with the full equipment library |
| Build | As in the Sand Loop: drag machines from the library (e.g. Induction Furnace, Holding Furnace), connect ports, link tags (Gateway / database / lab, or keep simulated), set limits. The Studio saves by itself |
| Card | The Melting card shows **"Loop · 2 machines · 3 readings · Open ›"** (machines = blocks that are not labels, zones, titles or legends; readings = tags). It refreshes when the loop is saved or when you come back |
| Back | "‹ Factory View" returns to the Factory View; Process View still shows the Digital Sand Loop |

**Where the loop is kept:** the Studio's own save key with a process suffix: `sandman-flowsheet-v2@melting` (and `sandman-loops@melting` for File › My loops). Without `?process` every key is as before, so the Digital Sand Loop is untouched (checked: same name, 255 blocks, same layout before and after).

**Changes in `studio.html`** (search for `ORBIX`):
1. `ORBIX_PNS` from `?process=` (letters, digits, `-`, `_`), appended to `LS` and `LOOPS_KEY`.
2. The default-loop refresh (`FV_VER`) skips process loops.
3. A new process loop starts as `blankDoc()` named "<pname> loop" instead of the default Final Version.
4. The preview script at the end that opens "Final Version 150T 2" on every load returns early for `?process=`.
5. A small script at the end names the empty canvas after the process and hides the sample-loop buttons.

**Adding another process:** add an entry to `PROCESSES` (`plant.html`) with a `loop:'<id>'`; its card gets "Build loop", and its loop is saved as `sandman-flowsheet-v2@<id>`.

**Empty process loop:** says "Build your <process> loop"; the Studio's sample-loop buttons (which would open the Sand Loop) are hidden for process loops (small script at the end of `studio.html`).

**Tested (18 Dec 2026).** Machining: blank "Build your Machining loop", machine tool MC-1 added (3 readings), saved as `…@mach`, card "Loop · 1 machine · 3 readings"; all other cards still "No loop yet"; Digital Sand Loop identical before and after. Note: the preview browser's storage was cleared once between sessions (all sample data re-created), which also removed a Melting test loop: browser storage is not a safe home for loops, so production must save them on the server.

**Pilot limits:** the empty-canvas text still says "Build your sand loop" with sample-loop buttons (Studio wording); the card's two figures and status are still the sample figures, not read from the loop's KPIs; there is no separate "published" state per process yet (the Studio's Publish is a view mode). Control-panel logs and SOP runs (`sandman-cp-*`, `sandman-sop-runs`) are still shared between loops. In production the loops belong in the database (one row per process loop and version), not in the browser.

**Tried and dropped (16 Dec):** a connected-flow layout of the Factory View cards (metal line into Pouring, return-sand loop, status-coloured connectors) was built and then removed on review; `plant.html` stayed as the original grid until the approved design above replaced it.

### Planned: one loop per process

1. **Process list (master data)**: name, sequence, icon, owner team, area (Melt shop, Sand plant, Moulding, Finishing), "feeds into" (allows return paths such as Shakeout → Sand preparation). Factory View is drawn from this list, so 6 or 15 processes need no layout work.
2. **Process loops in the Studio**: a new loop is created for one process and goes Draft → Publish on its own, with its own versions.
3. **Process cards fill from the published loop**: no loop = "Not monitored"; draft = "Being built"; published = live parameters and alarms. Clicking a card opens that process's loop.
4. **More than about 7 processes**: grouped by area (worst status per area, expand to see its processes); side-scroll on small screens.
5. **Plant Loop** stays until every process loop is checked; then it is kept, generated from the process loops, or retired.

Suggested table if this moves to a database: `process (id, name, seq, icon, owner_team, area, feeds_into, loop_id NULL, status)`.

---

## 8. Releasing updates (browser cache)

Every page that the shell loads inside a frame is requested with a version tag, so browsers fetch the new file after an update instead of reusing an old saved copy. Without it, a user can see the new menu but an old Maintenance page (this happened during testing).

| Where | Address |
|---|---|
| `index.html` | `studio.html?v=20261217`, `mnt/index.html?v=20261217` (frame `#mnF` and the Overview pop-out `?only=dash&v=…`), `trace.html?v=20261217`, `plant.html?v=20261217`; `ORBIX_MNT_GO()` adds `?v=` from `window.ORBIX_V` (default `20261217`) |
| `mnt/index.html` | `legacy.html?seed=1&v=20261217` (two places) |

**On each release:** replace `20261217` with the release date (search for `v=20261217` and `'20261217'`), or set `window.ORBIX_V` early in `index.html` and update it with every deployment. On the web server, serve `.html` files with `Cache-Control: no-cache` (not `no-store`): the browser keeps its copy and checks with the server each time; unchanged files come back as 304 with no download, so the 14 MB `studio.html` is not fetched again on every visit, while a changed file is always fetched.

---

## 9. Workflow audit fixes (17 Dec)

An end-to-end check of the Maintenance workflow (PM plan → work order → store → approval → technician → review → close, plus cancel / reject / send back) found six gaps. All are fixed and were tested in the app.

| # | Gap | Fix | Code |
|---|---|---|---|
| 1 | **Two work-order lists.** Master Data (`legacy.html`) kept its own older list (96 work orders, stages like "planned") and on every screen draw ran `autoFlow()` and `runSLA()`, raising its own work orders and sending reminders, shortage and escalation emails about jobs that were different or missing in Maintenance | `LEGACY_WO_AUTOMATION = false`: Master Data keeps teams, types, users, alert set-up and the email log, but no longer raises, reminds about or escalates its own list. Maintenance is the only work-order list and sends all alerts. Opening Master Data now sends no email | `mnt/legacy.html` line 1309 |
| 2 | **4 of the 6 alerts set up in Master Data were never sent** by Maintenance | `reg` New request registered (new corrective / breakdown work order), `asg` Work order assigned (on approve and reassign, to the lead technician and crew, matched by name in Master Data › Users), `val` Work submitted for validation (technician submits for closure), `over` Work order overdue (one email per work order per due date, checked a minute after load and every 10 minutes; stored in `S.mat.over`). `evMail()` takes an optional list of extra recipients | `mnt/index.html` `evMail` (654), `techMails` (667), `overdueMail` (670), `saveCWO`, `approveWO`, `reassign`, `stage` |
| 3 | **Priority started only at Material check.** New PM work orders waited at Planned until someone clicked "Start material check", so a lower-priority job released earlier could take the parts | `generate()` sends PM work orders **with parts** straight to Material check (also any already waiting at Planned), logs it, then runs the stock check. PM work orders without parts and manual work orders still start at Planned | `generate()` |
| 4 | **No way out for a part that never comes through the store** (bought locally, not in SAP, not needed) | Store roles get **Resolve without store stock** on a short line: "Issued outside store" (`st:'Direct'`) or "Not needed for this job" (`st:'NotNeeded'`), with a required reason that goes into the history. Such a line takes no stock; the work order is released when every line is reserved or resolved (`spOk`). Also in `server/stock-allocation.js` (test 9) | `SP_DONE`, `spOk` (676), `shLine` (774), `A.spOut` (1937) |
| 5 | **Equipment with open corrective / breakdown work orders could be deleted** | `delEq` refuses while the equipment has an open work order | `A.delEq` |
| 6 | **Role checks were only on screen**, not in the actions | Every action checks role and stage: `stage()` allows only 0→1, 0→2 (no parts), 3→4, 4→5 (checklist and meter done); `approveWO` and `rejectWO` only at Approval by an approver; `reassign` only at Assigned; `skipWO` only before work starts, by an approver; `sendBack` and `closeWO` only at Closure review, by the manager. Material goes 1→2 only through the stock check | `A.stage`, `approveWO`, `reassign`, `rejectWO`, `skipWO`, `sendBack`, `closeWO` |

**Tested in the app (17 Dec 2026).** Master Data opened: 0 emails, old list unchanged. A PM work order with parts at Planned was released to Material check and queued. Overdue check: 2 emails, a second run 0. New corrective work order: "New request registered" to the Maintenance Manager. Short filter marked "Issued outside store" with a reason: the work order moved to Approval. Approve: "Work order assigned" to K. Ravi. Technician submit: "Work submitted for validation" to the Maintenance Manager. Reject, send back, submit and close at the wrong stage, and a 1→2 jump past the stock check: all refused. Deleting equipment with an open breakdown work order: refused. Closing a job did not hand its parts to a waiting job before they were deducted. Test records were cancelled afterwards.

**Still for the server version.** Work-order numbers are allocated in the browser (`nextNum()`, highest + 1), so two users at once could get the same number: allocate them on the server. The timer, overdue check and emails need the server job and `mailApi` (section 4). The Master Data "Teams" page still counts plans from its own older plan list.

---

## 10. Side panel, app-wide roles and Administration (17 Dec)

### 10.1 New side panel (`index.html` `<style id="nav-17dec">`, `<script id="nav-17dec-js">`)

Only entries that open a real page are shown:

| Module | Entries → what opens |
|---|---|
| **Digital Twin** | Factory View → Factory overview · Process View → the loop in the Studio (Component traceability stays under Administration › ORBIX Engine) |
| **Asset Performance** › **Maintenance** | Command Centre → Maintenance overview (heading "Command Centre") · Equipment · Work Orders · Maintenance Plan → PM plans · Inventory → Store stock |
| **Data Management** | Data Integration → Import / Export · Master Data |
| **Administration** | User Management → Users & alerts › Users · Role & Access → Role configuration · Plant & Configuration → Administration page · Audit Log · System Settings |

**Planned, hidden for now.** The design also lists Equipment View, Energy & Utilities, Reliability Analytics, Equipment Health, Condition Monitoring, OEE & Utilization, Alerts & Anomalies, all of **Process Analytics** (Process Monitoring, Parameter Analytics, Quality Analytics, Root Cause Analysis, Optimization), Data Quality and Data Storage. They are in `NAV` with a `soon` text and stay hidden while `SHOW_PLANNED = false`. When a page is built, give its entry `page` or `go` instead of `soon` and it appears. A module with no visible entries is not shown (Process Analytics today). Setting `SHOW_PLANNED = true` shows them all with a "coming soon" page (`#v-soon`).

- The list is one array, `NAV`, in `nav-17dec-js`: each entry has a key, label, icon and either `page` (a Maintenance / Data page key for `ORBIX_MNT_GO`), `go` (a function) or `soon` (placeholder text). Adding a real page later = replace `soon` with `page` or `go`.
- Groups open and close in place (▲); the state is kept in `localStorage.oxNavOpen`. Maintenance is a nested group with a dark header and a tree of dots (active dot filled).
- Collapsed side panel (`body.rc`, 72 px): module icons only; clicking one opens its pages in a fly-out. Phone: the ☰ menu slides in the same panel.
- The entry for the page on screen is highlighted, its group opened, and the top-bar title set to the module name (`sync()`, every 0.7 s and after each click). The Digital Twin top-bar tab "Plant Loop" now reads "Process View".
- Top bar on Asset Performance (Maintenance) pages: "Good morning / afternoon / evening, <first name>" of the signed-in user, left of the language button (`greet()` in `nav-17dec-js`, hidden on phones).
- Logo unchanged; the line under it reads **BY MPM INFOSOFT**. The collapse button next to the logo is a **☰ menu icon** (it no longer turns); its name follows the state ("Collapse / Expand the side panel"). The search box, live clock and footer buttons left the panel: the footer shows the signed-in user and a **⋮ menu** with View as another user, Search (Ctrl+K still works), Full screen, Open ORBIX in a new tab, What's new. **Fix 21 Dec:** the menu's icons had no size rule and filled the whole menu; `.on-menu svg` (16 px, outline icons) now follows `.on-menu hr` in the page's styles.
- The old menu stays in the page, hidden (`.xsc`), because its click handlers do the page switching; the new entries call them. Search (`menu-search-js`) lists the new entries through `window.ORBIX_NAV_ITEMS`.

### 10.2 One place for users and access (`index.html` `<script id="access-js">`, `mnt/legacy.html`, `mnt/index.html`)

| Item | Detail |
|---|---|
| Where | Administration › **Users & roles** / side panel **User Management** and **Role & Access** (the old Master Data tab "Users & alerts", moved; Master Data now has Maintenance teams and Maintenance types) |
| Pages a role can open | Role configuration, grouped: Digital Twin (`twin`) · Asset Performance · Maintenance (`dash`, `eq`, `wos`, `plans`, `stock`) · Data Management (`io`, `masters`) · Administration (`admin`: users, roles, alerts, settings, audit log). A `pa` key (Process Analytics) is already given to managers and engineers for when that module has pages; it is not shown in Role configuration yet |
| Admin | Always every page and action; the boxes are locked and the role cannot be deleted. Admin keeps the manager screens (not the technician "my jobs" view) |
| Defaults for saved roles | Once (`rcApp` = 2): Digital Twin and Process Analytics for Maintenance Manager, Maintenance Engineer, Plant Manager, Production Manager; Master Data for Maintenance Manager; Administration only for Admin |
| Signed-in user | `localStorage['orbix-mnt-v2-who']`; on first use the first active Admin. In a new browser the shell first creates the sample users and roles (Master Data page in a hidden frame, `?seed=1`), so roles apply from the very first visit. Footer shows name and role. **View as** (⋮ menu) is offered **only to an Admin**; it remembers who started it (`orbix-mnt-v2-viewas-from`), and while viewing as someone else the ⋮ menu shows **Return to <admin>**. Other roles do not get View as, and `ORBIX_VIEWAS()` refuses them |
| Enforcement | The side panel shows only what the role can open; `show()` and `ORBIX_MNT_GO()` refuse anything else ("Your role cannot open this page"), and a user lands on the first page they may open. Changes in Role configuration apply at once (storage event) |
| Maintenance module | Takes the role from the shell (`parent.ORBIX_ROLE`) and "me" from the signed-in user (`parent.ORBIX_USER`, matched to technicians by name). The "Test as role" selector was removed |

### 10.3 Administration page

| Group | Cards |
|---|---|
| Teams | Teams & emails · Who gets emails · Sent emails (User Management and Role & Access are only in the side panel, not repeated here) |
| Alerts | Tag alerts · Calculated field / Equipment KPI alerts · **Maintenance email alerts** · **Plant communication** · **Alert email log** (added by script because the Alerts group is rebuilt after load) |

Each alert card, and the side-panel entries User Management and Role & Access, opens **only its own section** of the Users & alerts page, with no tab row: `window.openUsersTab(tab)` sets `html[data-only-tab]` in `mnt/legacy.html` (`users`, `roles`, `events`, `comm`, `log`) and the page shows that section with its own heading (`USR_ONLY`), under a "‹ Administration / …" bar with a matching title. Opened on its own (outside ORBIX), the page still has all five tabs. Inside ORBIX that page hides its own "Viewing as", "‹ Dashboard" and "✕ Close".

**Page names match the menu.** Headings: Equipment, Maintenance Plan, Inventory, Data Integration, Audit Log, System Settings, Plant & Configuration; the small label above Maintenance headings reads "Asset Performance · Maintenance".

**Tested (17 Dec 2026).** As Admin (N. Lakshmi): all five modules and every entry. As Technician (K. Ravi): only Asset Performance; Maintenance shows Command Centre, Equipment, Work Orders; "Good day, K. Ravi" with his three jobs; jumps to Store stock, Administration and Digital Twin refused. As Store Manager (Meena): Maintenance and Data Management pages of that role only. Role change in Role configuration applied straight away. Collapsed panel fly-out and phone menu checked. No script errors.

**Not yet real.** The planned entries above are hidden until their pages exist. "View as" is for administrators and demos; with a real login, the signed-in user comes from the login instead of `orbix-mnt-v2-who`, and roles should be checked on the server too.

---

## 11. Known limits
- The timer only runs while the Maintenance page is open in a browser (see section 4).
- Without `mailApi`, emails are only logged, not sent.
- If the shared inventory (`orbix-mnt-v2`) has not been created yet, `evMail` cannot address anyone. Opening Store stock or Master Data creates it.
- Page headings inside `mnt/` still say "Maintenance" on Data Management pages.
- Work-order numbers are allocated in the browser; the server version must allocate them (section 9).
- The Plant selector is only hidden in the side menu. The Maintenance overview heading still shows "Plant 1 · date".
- Received quantity is typed by the store in this build. In production, read it from the SAP goods receipt.
- The Material shortages tab and its purchase records use the shared inventory (`orbix-mnt-v2`). The tab creates it on first open if it is missing.
- **Login (21 Dec)** is checked in the browser only. Anyone technical can get past it. The server must check the sign-in and every request (section 12.3).
- **Landing-page forms and the updates box (21 Dec)** keep requests in the visitor's browser until `ORBIX_LEAD_SUBMIT` or `ORBIX_LEAD_URL` is set (section 12.4).

---

## 12. MyOrbix: rename, login, landing pages, assistant, Frutiger (21 Dec)

All 21 Dec changes are in `changes/21-dec/` (patch + files). Nothing in the Maintenance logic, roles or data model changed.

### 12.1 Rename to MyOrbix and logo
- Every visible "ORBIX" became **MyOrbix** (369 places in 20 files: page titles, menu labels, messages, emails, the "New in MyOrbix" tour, assistant prompt text). Replaced only as a whole word not joined to `_`, `.`, `-` or letters, so **code names are unchanged**: `window.ORBIX_*` hooks, `orbix-*` files, CSS classes, localStorage keys (`orbix-mnt-v2`, `orbix.kpi.tour.v1` …).
- **Final logo: option 2, "Balanced My"** (chosen 21 Dec): grey "My" (Montserrat SemiBold, as tall as ORBIX), the ORBIX wordmark, and BY MPM INFOSOFT set **under ORBIX only**, so the tail of the "y" never touches the tagline.
- It is used as image files, so it does not depend on fonts being installed:

| File | Use |
|---|---|
| `assets/myorbix-word-light.png` | "My" + ORBIX + tagline, dark letters, for light backgrounds (app side menu, landing header) |
| `assets/myorbix-word-dark.png` | Same, light letters, for dark backgrounds (landing footer, login) |
| `assets/myorbix-lockup-light.png`, `-dark.png` | Full lockup with the green mark, for documents, slides, email signatures |

- Also used in: the Maintenance module header (`mnt/index.html`, dark version), the Master Data header and the printed work-order sheet (`mnt/legacy.html`, `.dlogo`, full lockup), and the hidden top-bar logo `.oxlk` in `index.html`.
- App side menu (`index.html`, script `nav-style-switch`): `<span class="oxw"><img class="oxwl" src="assets/myorbix-word-light.png">`, width 138 px (rule `.oxw img.oxwl`). Landing and login: `<img class="wwi">` after the mark, height 40 px (`<style id="logo-final">`).
- The PNGs are 3× size transparent renders. A designer can redraw them as vector (SVG) later; keep the same layout.

### 12.2 ⋮ menu icon fix (`index.html`)
`.on-menu svg{width:16px;height:16px;fill:none;stroke:currentColor;…}` after `.on-menu hr`. Before this, the menu's outline icons had no size and drew as giant black shapes. `.on-menu button.out` styles the new Log out item in red.

### 12.3 Login and log out
- **`login.html`**: work email, password (Show / Hide), "Keep me signed in", Forgot password, links to Request an invite / demo. Loader as on every page.
- **Hooks (keep the names):**
  - `window.ORBIX_LOGIN_SUBMIT({email, password, remember})` → Promise resolving to `{redirect, user:{email, name}}`, or rejecting with `Error(message)`; the message is shown to the user.
  - `window.ORBIX_FORGOT(email)` → Promise; send the reset email. The page always says "If … is registered, a link … has been sent" (no account probing).
  - Preview default (no hook): accepts only **admin@gmail.com** (local preview only; password not listed). Remove this default when the real sign-in is connected.
- **Session**: `orbix.session` = `{email, name, at}` in `localStorage` (Keep me signed in) or `sessionStorage`. `?next=` returns the user to the page they asked for (only local `*.html` paths are accepted).
- **Sign-in check**: `<script id="session-guard">` at the top of `index.html` sends a visitor with no session to `login.html?next=…`. It also defines `window.ORBIX_LOGOUT()`: clears the session and opens `/home` and shows "You have signed out" (passed in sessionStorage `orbix_out`, so the address stays plain).
- **Log out**: last item of the ⋮ menu (`data-m="out"`), calls `ORBIX_LOGOUT`.
- **Production**: replace the browser check with a server session (HTTP-only cookie) and check it on every page and API call. The signed-in user should then also replace "View as" / `orbix-mnt-v2-who` as the source of the current user (see section 10).

### 12.4 Landing pages for myorbix.ai
**Chosen design: `landing.html`**: white, in the style of mpmindia.com, in green; light rotating globe; MPM Group companies with their logos. Publish it as the home page of https://myorbix.ai/ (the app stays behind `login.html`).

| File | Status |
|---|---|
| `landing.html` | **The landing page.** Use this one |
| `landing-dark.html`, `landing-dark-globe.html` | Earlier dark versions with the same content, kept for reference only (`noindex`). Do not publish |

- **Sections**: hero + key facts, Industries (12, any process industry), Architecture (equipment → MPM Gateway read-only → MyOrbix → your team), Capabilities, Screens (demo plant screenshots), Onboarding (4 steps), **Meet our Chairman** (Deepak Chowdhary, text from mpmindia.com), Company (offices, contact), Request forms, footer in the MPM Group style (Quick Links, Knowledge Hub links to mpmindia.com, contact, Made in India, updates email box, social links, privacy policy).
- **Content rules kept**: no customer names, figures or testimonials; screenshots are of the demo plant with "DISA" and plant size removed; MyOrbix described as generic (any process industry) and human-in-the-loop.
- **Forms**: Request an invite (contact, company, industry, size, plants, process type, current systems, goals, start time, consent) and Request a demo (contact, areas of interest, requirements, format, people, preferred date / time, consent). Validation in the page, reference number `MYO-INV-YYMMDD-XXXX` / `MYO-DEMO-…` on success.
- **Lead hook (keep the names)**: `window.ORBIX_LEAD_SUBMIT(type, data)` → Promise `{reference}`; or set `window.ORBIX_LEAD_URL` to a URL that accepts `POST {type, data}` as JSON. `type` is `invite`, `demo` or `updates` (footer email box). With neither set, requests go to localStorage `orbix.leads` (preview only, nobody receives them).
- **Globe**: plain canvas, no library (script `globe-js`): coarse continent outlines as a dot mask, Chennai and Nagpur offices, arcs to 10 industrial **regions** (illustration, not customer sites). Pauses off screen; still for reduced motion.
- **Industry cards** show a real photo each, filling the card with a dark fade under the text: `assets/landing/ind/*.webp` (800 × 540). All 12 are free Unsplash photos (commercial use allowed, no credit required); sources are listed in `assets/landing/ind/SOURCES.txt`. Each crop was checked for visible logos or brand names.
- **Images**: `assets/landing/` (WebP): screenshots `shot-*.webp`, equipment `eq-*.webp`, `chairman.webp`, `made-in-india.webp`, group logos in `assets/landing/logos/`.
- **Meta**: canonical and Open Graph tags point to `https://myorbix.ai/`. `og:image` expects `assets/landing/shot-command.webp` at that address.

### 12.5 Website assistant "Ask MyOrbix"
- `assets/assistant.js` + `assistant.css`, added to the landing page (and the two reference versions) with `<script src="assets/assistant.js" defer>`.
- Preview: answers by keyword match from the `KB` list at the top of `assistant.js` (website facts only). Unknown questions get "I could not find that here, our team can answer it" + Request a demo / invite buttons. It never quotes prices or promises hosting options.
- **Real AI**: set `window.ORBIX_ASSISTANT_ASK(question, history)` → Promise<string>. Call the AI model **from the server** (never put an API key in the page) and give it the same KB as its only source, with the same rules: website facts only, no prices, human in the loop.
- `window.ORBIX_ASSISTANT_OPEN()` opens the panel from anywhere.

### 12.6 Frutiger for the whole application
- `assets/frutiger.css` is linked from every page: `index.html`, `studio.html`, `plant.html`, `trace.html`, `mnt/index.html`, `mnt/legacy.html` (as `../assets/frutiger.css`), `login.html` and the landing pages.
- One rule inside `@layer ox-font { … !important }`. A layered `!important` wins over all the page-level `!important` font rules, whatever their specificity. Not changed: KaTeX formulas, `code / pre / kbd / samp`, and the logo's grey "My".
- **Frutiger is a licensed font.** Today it shows only where it is installed; others see Segoe UI (Windows) / Helvetica Neue (Mac). To serve it to everyone: put MPM's licensed WOFF2 files in `app/assets/fonts/` and uncomment the `@font-face` lines at the top of `frutiger.css` (file names there are examples).

### 12.7 To do on the server (21 Dec items)
1. Real sign-in and sessions (12.3); remove the demo account.
2. Receive invite / demo / updates requests (12.4) and email the sales team.
3. Optional: AI service behind `ORBIX_ASSISTANT_ASK` (12.5).
4. Frutiger web font files (12.6), if licensed for web use.
5. Publish `landing.html` as the home page of https://myorbix.ai/.

### 12.8 Quality pass and fixes (21 Dec, end of day)
Fixed:
1. **App on phones was 625 px wide** on a 390 px screen (the top bar's "Simulating" tag and language button did not fit), so phones zoomed the whole app out. `index.html` `<style id="phone-header">`: on screens up to 600 px the top bar hides the "Simulating" tag and, on Digital Twin pages, the title (the tabs say where you are).
2. **Phone menu stayed open** after picking a Maintenance, Data or Administration page, covering the page. Script `responsive-shell`: the close-on-pick rule now includes the `.oni` page buttons of the current side panel.
3. **"Ask Sandman" renamed "Ask MyOrbix"** on the landing page (capability card, demo-form interest) and in the website assistant. The assistant still recognises "Sandman" in questions. Other "SandMan" words in the Studio are sample data names (for example "SandMan Gateway (PLC)") and the sandman.co.in email; they were not changed.
4. **Chairman photo**: `assets/landing/chairman.webp` is now the sharp original portrait (657 × 808, cut-out) instead of a small screenshot.
5. **Landing header floats**: a rounded bar 14 px below the top with a soft shadow; it moves up and gets a deeper shadow after scrolling (script `hdr-float`). On phones the menu opens as a rounded card under it.
6. Phone landing menu: "Request an invite" had dark text on green; now white.

Tested after the fixes (Chrome, 1440 px desktop and 390 px phone):
- All 19 side-menu pages open with no script errors, no failed files, no "undefined" or "NaN" text and no sideways scrolling.
- 61 flow checks, all pass: sign-in (empty, wrong password, forgot password, show password, keep me signed in), app blocked when signed out, Ctrl+K search, ⋮ menu, View as, 14 pages by name, log out; phone menu to 4 pages; landing page on desktop and phone: menu links, invite form (errors, submit, reset), demo form (interest required, past date refused, submit), updates box, assistant answers and Esc to close.
- `node server/stock-allocation.test.js`: 9 of 9 pass.
- Not covered by this pass: printing a work order, sending real emails, the Studio's drawing tools in depth, and browsers other than Chrome.


### 12.9 Landing page round 2 (21 Dec, late)
1. **Request forms moved to their own page, `request.html`.** The landing page has no forms now. Every "Request a demo" / "Request an invite" button links to `request.html?type=demo` or `?type=invite`, and the page opens on that form. Old links (`landing.html#request`, `#demo`) redirect there (script `old-links`). Login page and the assistant point to the new page too. The forms, the `ORBIX_LEAD_SUBMIT` / `ORBIX_LEAD_URL` hook and field IDs are unchanged.
2. **Foundry 4.0 menu** in the landing header (hover or click; Esc closes; inside the phone menu as a fold-out): AI/ML — Sandman®, VComp-SP®, OptiCharge™, Energy Analytics, DigiSMART, VisionX; IIOT — MPM Gateway, Smart Hopper. Each links to its page on mpmindia.com (opens a new tab). Script `mega-js`.
3. **Capability cards** have photos (`assets/landing/cap/*.webp`, free Unsplash licence, sources in `cap/SOURCES.txt`).
4. **"From the Sensor to the Decision"** rebuilt: four stages with photos and a one-way data line (read-only gateway), plus an example event log that plays a reading → limit → alert → approval sequence with dummy values. Script `flow-js`; it pauses when off screen and shows a still version for reduced-motion users.
5. **MPM Group orbit**: round company icons with the sharp emblem and short name (`assets/landing/logos/*-mark.webp`); the full logo shows in the side panel.
6. Gradient strip under the hero removed; login page redesigned (light, photo panel, same form IDs and hooks).

Preview-only pages (not linked from the site, `noindex`): `header-options.html` (4 header designs to choose from) and `industries-3d-preview.html` (3D card-deck version of the Industries section). Delete them once a choice is made.

Tested: 66 of 67 flow checks pass, no script errors. The one failure is a test timing issue: in the first 10–25 s after the app opens, the browser is busy loading the large Studio page, so an automated click on "Equipment" waits; a real click works and opens the page. Shrinking `studio.html` (see the speed to-do) removes this delay.

### 12.10 Industries section: photo mosaic (21 Dec, final)
The Industries section is a photo mosaic: all 12 industries visible at once, Cement large. Each tile shows the industry and its main equipment; on hover or keyboard focus it also shows "MyOrbix watches" with three typical signals for that industry (example wording, not customer data). No script; styles under `/* industries: photo mosaic */`. On phones it becomes a two-column grid with names only.
Design previews kept for reference (not linked, `noindex`, safe to delete): `industries-options.html` (options A–E), `industries-3d-preview.html`, `industries-3d-vertical.html`, `header-options.html`.
Tests after this change: 65 of 67 flow checks pass and no script errors. Both failures are test timing, checked by hand: the phone menu's smooth scroll takes about 1.5 s (test now waits 2.2 s), and the first automated "Equipment" click waits while the Studio page loads (see 12.9).

### 12.11 Compact Industries grid, stage icons, local server fix (21 Dec, final)
- Industries mosaic is now a compact 4 × 3 grid of equal photo tiles (3 columns on tablet, 2 on phone, names only). Hover or keyboard focus swaps the equipment line for "MyOrbix watches".
- "From the Sensor to the Decision": the stage photos were replaced by line icons (plant, gateway, MyOrbix mark, engineer).
- `tools/serve.py`: blank images in the preview came from the local server refusing connections when a page asked for many images at once (queue of 5). It now queues 256 connections and listens on IPv6 and IPv4. This is only the local preview server; production hosting is not affected. Checked: three cold loads at desktop and phone size, 38 of 38 images every time, no failed requests.

### 12.12 Landing page review fixes (21 Dec, final)
- Capabilities: three featured capabilities with photos (digital twin, engineered alerts, preventive maintenance) and the other six as a numbered list. Built in `landing.html` under `/* capabilities: 3 featured + 6 listed */`.
- "See MyOrbix on a live plant" band: flat dark green instead of a gradient.
- Chairman section shortened to one line, the quote and the photo, with links to the full profile and to the book and articles on mpmindia.com.
- Company section: the Contact column was removed (the same details are in the footer).
- Ask MyOrbix button: on phones it is a round icon only, so it no longer covers text (`assets/assistant.js`, `assets/assistant.css`).
- Not done, by decision: no product screenshots on the landing page; no results figures until real, approved numbers are available.
Tested: 67 of 67 flow checks pass, no script errors, no sideways scrolling at desktop or phone width.
