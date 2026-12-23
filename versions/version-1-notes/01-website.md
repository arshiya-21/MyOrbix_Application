# 01 · Website pages (version-1 / MyOrbix)

Source folder: `C:\Users\gokul\Desktop\ORBIX\versions\version-1\app`. All paths below are relative to `app/`.
Line numbers are `file:line`. Text in "quotes" or code blocks is copied verbatim from the source, punctuation included.
Developer guide cross-reference: `DEVELOPER.md` §12.3 (login), §12.4 (landing + forms), §12.5 (assistant), §12.6 (Frutiger), §12.8–12.12 (fix rounds).

Pages covered:

| File | Role | Lines |
|---|---|---|
| `landing.html` | The public home page (to be published at https://myorbix.ai/) | 874 |
| `request.html` | "Request an invite" / "Request a demo" forms | 885 |
| `login.html` | Sign-in page in front of the app (`index.html`) | 203 |
| `assets/assistant.js` + `assistant.css` | "Ask MyOrbix" chat widget (landing + request only) | 74 + 44 |
| `assets/frutiger.css` | Forces the Frutiger font stack everywhere | 24 |
| `assets/orbix-logo.css`, `assets/orbix.css` | NOT loaded by any website page (only by `index.html`) | 25 + 47 |
| 6 reference/preview pages | Not linked, `noindex` | see §6 |

---

## 0. Site map and every link target

```
landing.html ──(Sign in)──────────────► login.html ──(success)──► index.html (or ?next= page)
     │  ├─(Request a demo)───────────► request.html?type=demo
     │  ├─(Request an invite)─────────► request.html?type=invite
     │  ├─(Tell us about it)──────────► request.html?type=invite
     │  ├─ #capabilities #industries #architecture #onboarding #chairman #company #top (in-page)
     │  └─ Foundry 4.0 menu, Leadership links, Knowledge Hub, social ──► external (new tab)
     │  old links landing.html#request / #invite → request.html?type=invite ; #demo → ?type=demo
request.html ──(← Back to myorbix.ai / logo / Homepage)──► landing.html ; nav → landing.html#…
login.html ──(logo, myorbix.ai)──► landing.html ; (Request an invite) ► request.html?type=invite ; (Request a demo) ► request.html?type=demo
index.html (app) ──(no session)──► login.html?next=index.html ; (Log out) ► login.html?out=1
```

External URLs used on landing.html and request.html (all `target="_blank" rel="noopener"`):

| Text | URL |
|---|---|
| Sandman® | https://www.mpmindia.com/foundry/sandman/ |
| VComp-SP® | https://www.mpmindia.com/foundry/vcomp-sp/ |
| OptiCharge™ | https://www.mpmindia.com/foundry/opticharge/ |
| Energy Analytics | https://www.mpmindia.com/foundry/energy-analytics/ |
| DigiSMART | https://www.mpmindia.com/foundry/digismart/ |
| VisionX | https://www.mpmindia.com/foundry/visionx/ |
| MPM Gateway | https://www.mpmindia.com/foundry/mpm-gateway/ |
| Smart Hopper | https://www.mpmindia.com/foundry/smart-hopper/ |
| All Foundry 4.0 solutions on mpmindia.com ↗ | https://www.mpmindia.com/foundry-products/ |
| Full profile ↗ (landing only) | https://www.mpmindia.com/about-us/ |
| Book &amp; articles ↗ (landing only) | https://www.mpmindia.com/books-by-deepak-chowdhary/ |
| Blog | https://www.mpmindia.com/blog/ |
| Book &amp; Articles by Deepak Chowdhary | https://www.mpmindia.com/books-by-deepak-chowdhary/ |
| Case Studies | https://www.mpmindia.com/case-studies/ |
| News &amp; Articles | https://www.mpmindia.com/news-articles/ |
| Podcasts | https://www.mpmindia.com/podcasts/ |
| Technical Document Library | https://www.mpmindia.com/technical-document-library/ |
| Webinars &amp; Events | https://www.mpmindia.com/events/ |
| X icon (aria "MPM Infosoft on X") | https://twitter.com/mpmsandman |
| LinkedIn icon (aria "MPM Infosoft on LinkedIn") | https://www.linkedin.com/company/mpm-infosoft-private-limited/ |
| YouTube icon (aria "MPM Group on YouTube") | https://www.youtube.com/@yash_mpmgroup |
| Privacy Policy | https://www.mpminfosoft.com/privacy-policy |
| mpminfosoft.com | https://www.mpminfosoft.com/ |
| info@sandman.co.in | mailto:info@sandman.co.in |
| +91 44 4959 7202 | tel:+914449597202 |

---

## 1. landing.html

### 1.1 Purpose and head
- Public marketing home page for myorbix.ai. Chosen design per DEVELOPER §12.4: "white, in the style of mpmindia.com, in green".
- `<title>` (landing.html:6): `MyOrbix | Operations software for process plants | MPM Infosoft`
- meta description (7): `MyOrbix by MPM Infosoft: live digital twin, maintenance, alerts and plant data in one application, for cement, steel, chemicals, pharma, food, power and other process plants.`
- canonical (8) `https://myorbix.ai/`; og:type `website`, og:site_name `MyOrbix`, og:url `https://myorbix.ai/` (9)
- og:title (10) `MyOrbix | Operations software for process plants`; og:description `Live digital twin, maintenance, alerts and plant data in one application. By MPM Infosoft.`
- theme-color `#FFFFFF` (11); favicon `assets/ox-mark.png` (12).
- Google Fonts: Inter 400/500/600/700 + Libre Caslon Text 400 regular/italic (14). In practice overridden by `assets/frutiger.css` (484), see §5.3.
- No `og:image` tag, although DEVELOPER §12.4 says "`og:image` expects `assets/landing/shot-command.webp`".

### 1.2 Section by section (top to bottom)

**Page loader** (489–490): `#ox-load`, full white overlay, `aria-label="Loading"`, `assets/ox-mark.png` 56×56 spinning (`spin` 1.4 s cubic-bezier(.65,.05,.35,.95)). Removed 100 ms after DOMContentLoaded, and in any case after 1 s (fades .3 s).

**Header** (492–501), class `.hdr`, fixed floating bar:
- Logo link → `#top`, aria-label `MyOrbix by MPM Infosoft, home`; images `assets/ox-mark.png` (34 px) + `assets/myorbix-word-light.png` (1350×327 source, shown 40 px high, 34 px ≤720 px) (494, 486).
- Main nav (495), `aria-label="Main"`, in this order:
  `Capabilities` (#capabilities) · `Industries` (#industries) · `Foundry 4.0` ▾ (button, opens mega menu `#f40`) · `Architecture` (#architecture) · `Onboarding` (#onboarding) · `Leadership` (#chairman) · `Company` (#company)
- Actions (496): `Sign in` (login.html) · `Request a demo` (outlined, request.html?type=demo) · `Request an invite` (filled green, request.html?type=invite).
- Burger (497): `aria-label="Open menu"`, three-line icon, only shown ≤720 px.

**Foundry 4.0 mega menu** (499), `role="region" aria-label="Foundry 4.0 solutions"`, hidden by default. Two columns.
- Column heading `AI/ML` (2-column grid):
  - **Sandman®** — `Predictive and prescriptive AI software designed to optimize green sand control and reduce casting rejections.`
  - **VComp-SP®** — `Specialized software module for compactability control and virtual sand composition analysis.`
  - **OptiCharge™** — `AI-driven raw material charge optimization software designed to minimize melt costs and match chemistry targets.`
  - **Energy Analytics** — `Smart energy monitoring platform utilizing AI to track and optimize power consumption across shop-floor operations.`
  - **DigiSMART** — `Centralized digital data management system for real-time visualization and analytics of sand properties.`
  - **VisionX** — `Computer vision system for real-time monitoring and alert automation for shop-floor safety compliance.`
- Column heading `IIOT`:
  - **MPM Gateway** — `Industrial IoT connectivity device that bridges shop-floor machinery and sensors with cloud analytics platforms.`
  - **Smart Hopper** — `IoT-enabled additive storage hopper featuring real-time level sensing and automated dosing alerts.`
  - Link: `All Foundry 4.0 solutions on mpmindia.com ↗`
- (US spelling "optimize", "Specialized", "Centralized", "utilizing", "visualization" here, vs. British "Centre", "licence", "Fertilisers", "moulding" elsewhere.)

**Phone menu** `#mnav` (500): `Capabilities`, `Industries`, a `<details>` fold-out `Foundry 4.0` (+ / – sign) containing `AI/ML` then the six product names only (no descriptions) and `IIOT` then `MPM Gateway`, `Smart Hopper` (no "All Foundry 4.0 solutions" link), then `Architecture`, `Onboarding`, `Leadership`, `Company`, `Sign in`, button `Request a demo` (outlined), button `Request an invite` (green). Any link tap closes the menu.

**Hero** (504–518), `section.hero.dots`, centred:
- H1 (506): `Operations Software for <em>Process Plants</em>, Engineered in <em>India</em>` → reads "Operations Software for Process Plants, Engineered in India" (no full stop; "Process Plants" and "India" italic dark green).
- Sub (507): `Live digital twin, maintenance, alerts and plant data in one application. MyOrbix reads from your PLCs, SCADA and ERP, and your engineers decide every change.`
- Buttons (508): `Request an invite` (green, ?type=invite) · `Request a demo` (outlined, ?type=demo). Note: order is invite-first here, demo-first in the header.
- Stage: three columns — left facts / globe / right facts (509–516):
  - Left `dl` (510): **MODULES** `Digital Twin, Asset Performance, Data Management, Administration` · **CONNECTION** `MPM Gateway, read-only. Nothing is written to your machines.`
  - Globe `figure` (511–514), aria-label `Globe showing MPM Infosoft offices in Chennai and Nagpur linked to industrial regions around the world`. Canvas `#globe` 600×600. Tick labels: `N` (top) and `13.08°N · 80.27°E` (bottom right, hidden ≤720 px). Caption: `MPM Infosoft offices: Chennai, Nagpur` (green dot) · `Process-industry regions` (black dot) · `Illustration · drag to turn` (grey).
  - Right `dl` (515): **INDUSTRIES** `Cement, steel, chemicals, pharma, food, power, water and more` (no full stop) · **DECISIONS** `MyOrbix alerts and suggests. Your engineers approve every change.`

**Capabilities** `#capabilities` (521–526):
- H2 `Built for Exceptional <em>Plant Performance</em>`
- Lede: `At MPM Infosoft we <b>reimagine</b>, <b>build</b> and <b>refine</b> every capability with plant engineers, for daily use on the shop floor and in the control room.`
- 3 featured cards with photo (16:10, `assets/landing/cap/twin.webp`, `kpi.webp`, `maint.webp`, alt ""):
  - `01` **Live digital twin** — `Draw the plant once from the equipment library, link tags, and see running, stopped and alarm states live.`
  - `02` **Engineered alerts** — `Turn an engineering equation into an Equipment KPI: upload a picture of it or type the formula, then link the inputs to tags.`
  - `03` **Preventive maintenance** — `Plans by days or running hours raise work orders on time and route them for approval and closure.`
- 6 listed (no photo):
  - `04` **Smart Alerts and tickets** — `Limits and repeat faults become alerts and tickets for the team that owns them, on screen and by email.`
  - `05` **Ask MyOrbix** — `Ask questions about the plant in plain language and get answers from your plant's data.`
  - `06` **Spares and inventory** — `Stock linked to ERP material codes. Parts are checked and reserved before a job starts.`
  - `07` **Traceability** — `Follow a component or batch back through the process, equipment and conditions it went through.`
  - `08` **Cameras by process area** — `View plant cameras next to the process they watch.`
  - `09` **Roles and audit log** — `Each role sees only its pages. Every change is recorded with who and when.`
- `assets/landing/cap/` also holds alerts/ask/cameras/roles/spares/trace.webp which are not used. Sources: `cap/SOURCES.txt` (Unsplash).

**Industries** `#industries` (528–534), background `#FAFAF8` + dot grid:
- H2 `One Platform for Every <em>Process Industry</em>`
- Lede: `MyOrbix is not tied to one industry. Your plant is drawn from the equipment library, your own signals are connected, and your own limits and equations are set, whether the process is batch or continuous.`
- 12 tiles (`.bento`, each `tabindex="0"`, image `assets/landing/ind/<name>.webp` 800×540, alt ""). Format: **Name** / equipment line (shown normally) / on hover-focus: label `MYORBIX WATCHES` (rendered uppercase from `MyOrbix watches`) + signals:

| # | Name | Equipment line | "MyOrbix watches" |
|---|---|---|---|
| b0 | Cement | Kiln, raw mill, cement mill, cooler, packing | Kiln shell temperature, mill power, cooler fan vibration |
| b1 | Steel &amp; metals | Furnaces, casting, rolling, reheating | Furnace temperature, cooling water flow, motor current |
| b2 | Chemicals | Reactors, distillation, dosing, utilities | Reactor pressure, column temperatures, dosing rates |
| b3 | Pharmaceuticals | Granulation, coating, HVAC, clean utilities | Room pressure, humidity, granulator load |
| b4 | Food &amp; beverage | Cookers, fillers, CIP, cold storage | Cooker temperature, filler speed, CIP cycles |
| b5 | Power &amp; utilities | Boilers, turbines, compressors, cooling towers | Boiler drum level, turbine vibration, compressor load |
| b6 | Water &amp; wastewater | Pumps, aeration, clarifiers, dosing | Pump flow, blower power, dissolved oxygen |
| b7 | Paper &amp; pulp | Digesters, paper machines, dryers | Dryer steam pressure, machine speed, drive load |
| b8 | Mining &amp; minerals | Crushers, conveyors, screens, mills | Crusher power, belt speed, screen vibration |
| b9 | Oil &amp; gas | Pumps, compressors, tanks, pipelines | Tank levels, pump pressure, compressor temperature |
| b10 | Plastics &amp; rubber | Extruders, moulding, mixers, chillers | Barrel zone temperatures, screw speed, chiller load |
| b11 | Foundry &amp; casting | Sand plant, melting, moulding, finishing | Sand properties, melt temperature, moulding rate |

- Note (532): `Not listed? <b>If your plant runs on PLCs or SCADA, MyOrbix can be set up for it.</b> <a>Tell us about it</a>.` → request.html?type=invite. (Full stop after the link.)

**Architecture** `#architecture` (536–560):
- H2 `From the Sensor to the <em>Decision</em>`
- Lede: `MyOrbix reads from the systems you already run. The MPM Gateway only reads data. It does not control equipment and writes nothing back.`
- Four stages (`ol.fst`, each `li data-s`): line-icon SVG (stage 3 uses `assets/ox-mark.png`), number, title, text, mono footer (`.fk`):
  1. `01` **Plant floor** — `Kilns, furnaces, reactors, mills, pumps, compressors, conveyors and dryers, with their instruments.` — `Signals · 4–20 mA, Modbus, OPC UA`
  2. `02` **MPM Gateway** — `Reads PLC, SCADA, HMI and ERP values on a schedule you set.` — `Read-only · writes nothing back` (this footer in green)
  3. `03` **MyOrbix** — `Checks every reading against its limits and equations on the live plant drawing, and keeps the record.` — `Digital twin · limits · equations`
  4. `04` **Your engineers** — `The right person gets the alert with the readings, raises a ticket and decides what to do.` — `Alerts · tickets · approvals`
- Rail (546): grey line with a green arrowhead at the right, three green dots travelling left→right.
- Text block (548–552): H3 `Engineering decisions across the plant`; `Every reading is checked the moment it arrives. When a limit or an equation is crossed, MyOrbix tells the team that owns the equipment, with the numbers behind it.`; highlighted: `<b>Human in the loop.</b> MyOrbix alerts and suggests. Every process change is approved by your engineers.`
- Event log (553–556), `role="img"` aria-label `Example event log: a reading crosses its limit, an alert and a ticket are raised, and an engineer approves the action`. Header `EVENT LOG` (uppercase via CSS) / `Example · dummy values`. Rows are filled by `flow-js` (see §1.4).

**Onboarding** `#onboarding` (562–567), background `#FAFAF8`:
- H2 `Ready to Transform <em>Your Plant Operations?</em>` (question mark inside the italic).
- Lede: `MyOrbix is available by invitation. Every plant is set up together with MPM engineers.`
- 4 steps (each: number, line icon, title, text):
  `01` envelope **Request an invite** — `Tell us about your company, plants and goals.` ·
  `02` magnifier **Review** — `Our team reviews the request and contacts you.` ·
  `03` gear/sun **Connect and configure** — `We install the MPM Gateway and draw your plant with your team.` ·
  `04` pencil **Go live** — `Users get access by role, with alerts set to your limits.`
- Steps are text only, not links.

**Chairman** `#chairman` (569–583):
- Label `LEADERSHIP` (CSS uppercase of `Leadership`); H2 `Meet our <em>Chairman</em>`
- Name block: **Deepak Chowdhary** then `Chairman-cum-Managing Director, MPM`
- Bio: `With over four decades of experience in the foundry industry, Mr. Deepak Chowdhary is a distinguished authority in green sand technology, foundry operations, and process optimization.` (Oxford comma, "optimization").
- Quote (green box, big faded “ mark): `“Every foundry carries its own set of challenges. I do not believe in one-size-fits-all solutions. My work is to understand a foundry’s process at its root, reimagine what is possible, and deliver something truly personalized, built to create value that lasts.”` (curly quotes and apostrophe).
- Links: `Full profile ↗` · `Book &amp; articles ↗`.
- Photo `assets/landing/chairman.webp` 305×375, alt `Deepak Chowdhary, Chairman-cum-Managing Director, MPM`, green block behind; caption `Deepak Chowdhary`. Sticky (top 110 px) on desktop.

**CTA band** (585–593), dark green `#3E5A0F`:
- H2 `See MyOrbix on a live plant.` (with full stop)
- `A guided session with our engineers, shaped around your process, your equipment and your goals.`
- Buttons: `Request a demo` (black `.btn-k`, ?type=demo) · `Request an invite` (white `.btn-w`, ?type=invite).
- Image `assets/landing/eq-cd-1.webp` (alt "", drop shadow).

**Company** `#company` (595–604), background `#FAFAF8`:
- H2 `Companies in the <em>MPM Group</em>`
- Lede: `MyOrbix is built by MPM Infosoft Private Limited at IIT Madras Research Park, Chennai, part of the MPM Group, supporting industry since 1984.`
- Orbit block (598): left panel (tag, logo, name, description, 4 dash "dots" tabs, `aria-label="Group companies"`), right stage with rings, core and 4 round nodes.
  - Core: `assets/landing/logos/mpm-private.webp` (alt `MPM Private Limited logo`) + `MPM GROUP · SINCE 1984`.
  - Panel footer: **MPM Private Limited** `Metallurgy and foundry solutions since 1984: additives, melt preparation, refractory coatings and technical services.`
  - Nodes (`data-name` / short label / `data-desc` / logo / tag):
    1. `MPM Infosoft Private Limited` / `MPM Infosoft` / `Empowering businesses with intelligent digital solutions that transform ideas into technology-driven success.` / `mpm-infosoft.webp` (+ `-mark`) / tag **`Builds MyOrbix`** (shown uppercase)
    2. `MPM GTP Foundry Technologies` / `MPM GTP` / `Pioneering advanced gating, feeding, and methoding solutions for superior casting quality and productivity.` / `mpm-gtp.webp`
    3. `MPM-Durrans Refracoat` / `MPM-Durrans` / `Advancing industrial growth with high-performance refractory and mineral solutions engineered for reliability and sustainability.` / `mpm-durrans.webp`
    4. `Ambarati Automation` / `Ambarati` / `Revolutionizing industries through smart automation, precision engineering, and next-generation industrial solutions.` / `ambarati.webp`
- Offices (600–601):
  - **Chennai**: `MPM Infosoft Private Limited` / `A6/3, Phase II, 6th Floor, IIT Madras Research Park,` / `Kanagam Road, Taramani, Chennai 600113, India`
  - **Nagpur**: `MPM Infosoft Pvt. Ltd.` / `M-22 MIDC, Hingna Industrial Estate,` / `Nagpur 440016, Maharashtra, India`

**Footer** `.ft2` (609–627), dark `#141416`:
- Logo → `#top`, aria `MyOrbix, back to top`, `assets/myorbix-word-dark.png` (46 px). Social icons X / LinkedIn / YouTube.
- **Quick Links**: `Homepage` (#top), `Industries`, `Architecture`, `Capabilities`, `Onboarding`, `Company`, `Request an invite`, `Request a demo`, `Sign in`. (No "Leadership"; order differs from the header.) Each has a green chevron.
- **Knowledge Hub**: `Blog`, `Book &amp; Articles by Deepak Chowdhary`, `Case Studies`, `News &amp; Articles`, `Podcasts`, `Technical Document Library`, `Webinars &amp; Events`.
- **Contact Information**: `info@sandman.co.in` / `+91 44 4959 7202` / `MPM Infosoft Private Limited, IIT Madras Research Park, Chennai, India`; image `assets/landing/made-in-india.webp` alt `Made in India` (150×68).
- Updates box: heading `Get the latest MyOrbix updates`; hidden label `Your email`; placeholder `Enter your email`; arrow button aria `Subscribe`; status line `#nlm`.
- Bottom: `© 2026 MPM Infosoft Private Limited. All rights reserved.` · `Privacy Policy` · `mpminfosoft.com`.

**Ask MyOrbix button** injected by `assets/assistant.js` (802), bottom right (see §4).

### 1.3 UI design
- **Colour tokens** (16): `--g #8BAB2A`, `--g-hi #A6C93A`, `--gd #56761A` (main dark green: buttons, em text, labels), `--gdd #3F5A0E` (hover), `--g-soft #F2F6E6` (hover backgrounds), `--ink/--tx #141414`, `--mu #606060` (body text), `--ln #E4E4E0` (lines), `--ln-d rgba(255,255,255,.12)`, `--paper2 #F7F7F5`, `--red #D93A3F`, `--amber #D7962F`, `--mu-d #A3A3A9`. Other fixed colours: CTA band `#3E5A0F`, footer `#141416`, footer text `#C9C9CE`/`#E2E2E6`/`#A8A8AD`, section tint `#FAFAF8`, error text `#B42318`, error bg `#FEF3F2`, event-log red `#D92D20`/`#B42318`, amber `#DC8B0B`/`#9A6700`, nav text `#2A2D31`, grey "My" `#8E8E94`.
- **Fonts declared**: `--f` Inter, `--fs` Libre Caslon Text (headings h1/h2, numbers, quotes), `--fm` ui-monospace; event log uses "IBM Plex Mono" (not loaded). All are overridden by Frutiger stack (§5.3), so in practice everything renders in Frutiger, or Segoe UI / Helvetica Neue / Arial.
- **Sizes**: body 16 px/1.6; h1 clamp(40px,5.2vw,68px)/1.12; h2 clamp(28px,3vw,38px); h3 600 18px; labels 600 12.5px uppercase .12em; buttons 46 px high, radius 4 px (header buttons 40 px); `.wrap` max 1180 px, padding 32 px (20 px ≤720); sections 96 px vertical (72 px ≤720).
- **Header**: fixed, 14 px from top, 70 px tall, max 1340 px, white 88 % with 16 px blur, 14 px radius, soft shadow; after scroll >20 px: top 10 px, 95 % white, deeper shadow (`hdr-float`, 804). ≤720 px: 60 px high, 10 px from top.
- **Breakpoints**: 1320 (nav tighter, header "Request a demo" hidden) · 1180 (nav and mega menu hidden; group grid 3 cols) · 980 (Sign in hidden; hero stacks with globe first; grids 2 cols; chairman photo first; forms one column; bento 3 cols; flow 2×2) · 720 (burger + phone menu; header actions hidden; grids 1 col) · 620 (capabilities 1 col) · 560 (bento 2 cols names only; flow 1 col; event log narrow) · 520/400/340 (orbit nodes shrink, labels drop).
- **Reveal**: `.rv` elements fade up 12 px over .6 s when 10 % visible (IntersectionObserver, 638–639).
- **Globe** (`globe-js`, 704–787): canvas, no library. 2° dot grid masked by 19 rough continent polygons; orthographic projection; start rotation −80°, tilt 20°; auto-turn 0.00012 rad/ms (≈52 s a turn); drag 0.006 rad/px with inertia (×0.94 per frame); 30° graticule; sphere gradient `#FFFFFF`→`#EEF0EA`; 10 green great-circle arcs from Chennai (13.08, 80.27) to Dubai, Germany, Singapore, Shanghai, Johannesburg, Houston, São Paulo, Perth, Tokyo, Istanbul (by coordinates; unlabelled) with travelling pulses; hub `#56761A` with pulsing ring every 2.4 s, canvas labels `CHENNAI` and `NAGPUR` (21.15, 79.09); green rim light. Pauses off screen, still image for reduced motion; DPR capped at 2.
- **Flow rail**: 3 dots, `fpulse` 5.6 s linear, staggered 1.85 s.
- **Cards/tiles hover**: capability photos zoom 1.04; industry tiles zoom 1.06, darker overlay, equipment line replaced by "MyOrbix watches" text.
- **Orbit** (`orbit-js`, 805–844): 4 nodes on an ellipse, rotating 0.00009 rad/ms (≈70 s a turn), front nodes larger (scale 0.9→1.04), dashed lines to core, selected line solid green with a pulse every 1.4 s; core ring pulse `oPulse` 3.2 s; auto-selects next company every 4.2 s; hover/click/focus/dot selects and pauses auto-cycling for 12 s; hover stops rotation. Panel swap animation `oIn` .5 s.
- **Mega menu**: white card, 14 px radius, `mIn` .2 s slide-in.
- **Images used**: `assets/ox-mark.png`, `assets/myorbix-word-light.png`, `assets/myorbix-word-dark.png`, `assets/landing/cap/{twin,kpi,maint}.webp`, `assets/landing/ind/{cement,steel,chemicals,pharma,food,power,water,paper,mining,oilgas,plastics,foundry}.webp`, `assets/landing/chairman.webp`, `assets/landing/eq-cd-1.webp`, `assets/landing/logos/{mpm-private,mpm-infosoft,mpm-infosoft-mark,mpm-gtp,mpm-gtp-mark,mpm-durrans,mpm-durrans-mark,ambarati,ambarati-mark}.webp`, `assets/landing/made-in-india.webp`. All exist.

### 1.4 Flows on landing.html
- **Old links** (`old-links`, 803): opening `landing.html#request` or `#invite` → `location.replace('request.html?type=invite')`; `#demo` → `request.html?type=demo`.
- **Burger** (641–643): click toggles `.mnav.on` and `aria-expanded`; tapping any link inside closes it.
- **Foundry 4.0** (`mega-js`, 862–871): click on button toggles; on devices with hover, mouse-enter on button or panel opens; mouse-leave closes after 180 ms; click outside closes; Esc closes and returns focus to the button; clicking a product link closes. Toggles a class `mega-on` on `.hdr` (no CSS uses it).
- **Event log** (`flow-js`, 845–861): starts when 25 % of `#flow` is visible. Every 1.7 s adds one row (time = now + 2 min × row, `HH:MM`; step `01`–`04`; message; value) and highlights the matching stage (`on`, earlier stages `past`). After row 4 waits 4.2 s, clears, plays the next scenario. Leaving the screen stops and resets to row 1 (scenario index kept). Reduced motion: scenario 1 shown complete, stage 4 lit. Rows (message — value — colour):
  - Scenario 1: `Kiln inlet temperature` — `1,182 °C` (red) · `Limit 1,150 °C crossed for 3 min` — `Equipment KPI` (amber) · `Alert to Process team · Ticket T-1042` — `Assigned` (amber) · `Feed rate reduced · approved by shift engineer` — `Closed` (green)
  - Scenario 2: `Cooler fan vibration` — `7.8 mm/s` · `Above 6.5 mm/s, rising for 20 min` — `Limit + trend` · `Alert to Maintenance · Work order WO-2217` — `Planned` · `Bearing check approved by maintenance lead` — `Closed`
  - Scenario 3: `Feed pump discharge pressure` — `2.1 bar` · `Pump efficiency equation below 62 %` — `Equipment KPI` · `Alert to Utilities team · Ticket T-1058` — `Assigned` · `Standby pump started · approved by engineer` — `Closed`
- **Updates box** (`updates-js`, 789–801): submit → trims; must match `/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/`, else red border + `Enter a valid email address.` and focus. Valid → `data={email,page,submittedAt}` sent via `ORBIX_LEAD_SUBMIT('updates',data)`, else POST `{type:'updates',data}` to `ORBIX_LEAD_URL`, else pushed into localStorage `orbix.leads` as `{type:'updates',at,data}` (no reference number). Success: `Thank you. You will receive MyOrbix updates at <email>.` and the field is cleared. Failure: `Could not subscribe. Please try again.` Typing removes the red border.
- The shared form script (629–702) also runs on landing: fills `select[name=industry]` (none here), reveal, burger, then stops at 649 because `#request` is missing.

---

## 2. request.html

### 2.1 Purpose, head, how you reach it
- Separate page for the two lead forms (moved off the landing page in DEVELOPER §12.9).
- Reached from every "Request a demo" / "Request an invite" button (landing header, hero, CTA band, footer, phone menu, "Tell us about it"), login page links, the assistant's action buttons, and old landing anchors.
- `?type=demo` or `#demo` opens the demo form; anything else (incl. `?type=invite` or no parameter) opens the invite form (request.html:666).
- `<title>` (6): `Request an invite or a demo | MyOrbix`. Meta description, canonical (`https://myorbix.ai/`), OG tags are identical copies of landing's (7–10).
- CSS lines 1–483 are byte-identical to landing.html except the title; same header, mega menu, phone menu, footer, updates box and assistant. Header/footer links point to `landing.html#…` instead of `#…`; logo → `landing.html`; footer Homepage → `landing.html`.
- Scripts are the same as landing (globe/orbit/flow scripts are included but exit immediately because their elements are missing); there is no `old-links` script.

### 2.2 Section by section
- Back link (503): `← Back to myorbix.ai` → `landing.html`.
- Head block: label `GET STARTED`; H2 `Request an <em>invite</em> or a <em>demo</em>`; lede `Ready to bring MyOrbix to your plant? Request an invite. Want to see it first? Request a demo.`
- Segmented tab control (`role="tablist"`, `aria-label="Request type"`): `Request an invite` | `Request a demo`.

**Invite panel** `#p-invite`, form `#f-invite` `data-type="invite"`:
- H3 `Request an invite`; sub `For companies ready to onboard MyOrbix. Fields marked * are required.`
- Group `CONTACT`:

| Label | name / id | Type | Required | Placeholder | Error text |
|---|---|---|---|---|---|
| Full name* | name / i-name | text | yes | – | `Enter your full name.` |
| Job title* | jobTitle / i-title | text | yes | `e.g. Plant Head` | `Enter your job title.` |
| Work email* | email / i-email | email | yes | `name@company.com` | `Enter a valid work email.` |
| Phone* | phone / i-phone | tel | yes | `+91 98765 43210` | `Enter a valid phone number.` |

- Group `COMPANY`:

| Label | name / id | Type | Req. | Options / default | Error text |
|---|---|---|---|---|---|
| Company name* | company / i-co | text | yes | – | `Enter your company name.` |
| Company website | website / i-web | url | no | placeholder `https://` | `Enter a full web address, starting with https://` (no full stop) |
| Industry* | industry / i-ind | select | yes | `Select` + 18 industries (below) | `Choose your industry.` |
| Company size | companySize / i-size | select | no | `Select`, `Up to 100 employees`, `101–500 employees`, `501–2,000 employees`, `More than 2,000 employees` | – |
| Country* | country / i-country | text | yes | value `India` | `Enter your country.` |
| City | city / i-city | text | no | – | – |

- Group `BUSINESS`:

| Label | name / id | Type | Options |
|---|---|---|---|
| Number of plants | plants / i-plants | select | `Select`, `1`, `2–5`, `6–20`, `More than 20` |
| Type of process | processType / i-proc | select | `Select`, `Batch`, `Continuous`, `Both` |
| Systems you use today | chips `data-name="currentSystems"` | toggle chips | `PLC / SCADA`, `MES`, `SAP / ERP`, `Historian`, `Spreadsheets`, `None yet` |
| What would you like MyOrbix to help with? | goals / i-goal | textarea | placeholder `For example: fewer unplanned stops, one live view of all lines and utilities, planned maintenance with spares checked` (no full stop) |
| When would you like to start? | timeline / i-when | select | `Select`, `Within 1 month`, `1–3 months`, `3–6 months`, `Just exploring` |

- Consent checkbox (required): `I agree that MPM Infosoft may contact me about this request and store these details for that purpose.*`
- Submit `Submit invite request`; note `Every request is reviewed by our team. We reply by email.`
- Success block: tick icon, H3 `Invite request received`, `Thank you. Our team will review your request and contact you by email to start onboarding.`, box `Reference` + number, button `Send another request`.

**Demo panel** `#p-demo` (hidden by default), form `#f-demo` `data-type="demo"`:
- H3 `Request a demo`; sub `A guided session on a live plant with our engineers. Fields marked * are required.`
- Group `ABOUT YOU`: Full name* (name/d-name, `Enter your full name.`) · Job title (jobTitle/d-title, optional, no placeholder) · Work email* (`name@company.com`, `Enter a valid work email.`) · Phone* (`+91 98765 43210`, `Enter a valid phone number.`) · Company name* (`Enter your company name.`) · Industry* (select, `Choose your industry.`).
- Group `WHAT YOU WANT TO SEE`: `Areas of interest*` chips (`data-name="interests"`, `data-required="1"`): `Digital Twin`, `Maintenance &amp; work orders`, `Equipment KPIs`, `Smart Alerts &amp; tickets`, `Traceability`, `Ask MyOrbix`, `Data integration`, `Cameras`; error `Choose at least one area.` · `Your requirements` textarea (requirements/d-need), placeholder `Your process, the problem you want to solve, and who will join the demo`.
- Group `SCHEDULING`: `Demo format*` (format/d-mode: `Select`, `Online video call`, `At our office`, `At your plant`; `Choose a demo format.`) · `People joining` (attendees/d-people: `Select`, `1–2`, `3–5`, `6 or more`) · `Preferred date` (preferredDate/d-date, date; error `Choose a date from tomorrow onwards.`) · `Preferred time` (preferredTime/d-time: `Select`, `Morning (10:00–13:00)`, `Afternoon (14:00–17:00)`, `Any time`).
- Consent (required): `I agree that MPM Infosoft may contact me to arrange the demo and store these details for that purpose.*`
- Submit `Request demo`; note `We reply by email to confirm a date and time.`
- Success: H3 `Demo request received`, `Thank you. Our team will contact you by email to confirm the date and time of your demo.`, `Reference`, `Send another request`.

**Industry list** (filled by script, request.html:647 / landing.html:635), after `Select`:
`Automotive & components`, `Cement & building materials`, `Chemicals & petrochemicals`, `Fertilisers`, `Food & beverage`, `Foundry & casting`, `Glass & ceramics`, `Mining & minerals`, `Oil & gas`, `Paper & pulp`, `Pharmaceuticals`, `Plastics & rubber`, `Power & utilities`, `Steel & metals`, `Sugar & distilleries`, `Textiles`, `Water & wastewater`, `Other process industry`.

**Side panel** (`aside`, sticky top 100 px):
- Invite version: H4 `What happens next`; `Invites are for companies ready to bring MyOrbix to a plant.`; numbered `01`–`04`: `Our team reviews your request.` / `We contact you to understand your plant.` / `We plan the gateway connection and setup.` / `Your team goes live, role by role.`; link-button `Not ready yet? Request a demo`.
- Demo version: H4 `What a demo covers`; `A guided session on a live plant, shaped around your areas of interest.`; `Digital twin and factory overview.` / `Maintenance, work orders and spares.` / `Alerts, tickets and Equipment KPIs.` / `Your questions, with our engineers.`; `Ready to onboard? Request an invite`.
- Contact (both): **MPM Infosoft Private Limited** / `IIT Madras Research Park, Taramani, Chennai 600113` / `+91 44 4959 7202 · info@sandman.co.in`.

### 2.3 UI design (request-specific)
- `.rqpage` padding-top 112 px (92 px ≤720), background `#F6F6F3`; `.req` section `#F7F7F5`.
- Segmented control: green 1 px border, selected tab filled `#56761A` white text; full width on phones.
- Form panel white, border `#E4E4E0`, 34 px padding; group labels green uppercase 12 px with underline; 2-column field grid (1 column ≤720); inputs 46 px, radius 3 px, border `#CFCFC9`, focus green border + 3 px halo; error border `#D93A3F`, error text `#B42318` 12.5 px.
- Chips: square tick box, selected = green border + `#F2F6E6` + white tick on green.
- Side panel 340 px wide, stacks under the form ≤980 px.
- Disabled submit: opacity .6, wait cursor.

### 2.4 Form flow step by step (request.html:660–712)
1. Page load: industry selects filled; tab chosen from `?type=demo` / `#demo`; demo date `min` = tomorrow (computed with `toISOString`, i.e. UTC date).
2. Tabs: clicking a segment button or the side-panel switch calls `openForm(k)`: shows that panel + aside, hides the other, sets `aria-selected`. URL is not updated.
3. Chips: click toggles `aria-pressed`. Choosing `None yet` clears the others; choosing any other clears `None yet`. Clears the chips error.
4. Live checks: on blur (only if the field has a value) and on input/change (only if the field is already red). Consent change removes its red state.
5. `check()` rules, in this order: required and empty → error; email → `/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/`; tel → at least 7 digits and only `+ digits spaces ( ) -`; url → `/^https?:\/\/[^\s.]+\.[^\s]{2,}$/i` (http allowed although the message says https); date → not before `min`.
6. Submit: hides old error; checks every input/select/textarea in DOM order; then required chips (demo only) → red chips + `Choose at least one area.`; then consent. If anything fails: banner `Please check the highlighted fields.` and focus goes to the first bad field (chips/consent only if no earlier field failed).
7. Data: all named fields trimmed + chip groups as arrays (`currentSystems` or `interests`, button text) + `consent:true`, `page` (URL without hash), `submittedAt` (ISO).
8. Button disabled, text `Sending…`.
9. `submitLead(type,data)`:
   - `window.ORBIX_LEAD_SUBMIT(type,data)` if it is a function → Promise `{reference}`.
   - else if `window.ORBIX_LEAD_URL` → `fetch` POST JSON `{type,data}`; non-OK → error `The server could not save your request (error <status>). Please try again.`; reply JSON optional.
   - else (preview) after 600 ms pushes `{reference,type,at,data}` into localStorage `orbix.leads` (JSON array) and resolves. Nobody receives it.
10. Success: reference = returned `reference` or a new one; form hidden, success block shown, focus on its H3.
11. Failure: banner shows the error message or `Something went wrong. Please try again.`
12. Button re-enabled with original label.
13. `Send another request`: resets form, clears chips and errors, sets Country back to `India`, shows the form.
- **Reference format** (`refNo`): `MYO-INV-YYMMDD-XXXX` or `MYO-DEMO-YYMMDD-XXXX` (local date; XXXX = 4 random base-36 characters, uppercase).

---

## 3. login.html

### 3.1 Purpose, head, links
- Sign-in page in front of the app. `index.html` (lines 5–8, `session-guard`) sends anyone without `orbix.session` to `login.html?next=<page>`.
- `<title>` `Sign in | MyOrbix` (6); `<meta name="robots" content="noindex">` (7); canonical `https://myorbix.ai/login` (8); theme `#FFFFFF`; favicon `assets/ox-mark.png`.
- Links: logo → `landing.html` (aria `MyOrbix by MPM Infosoft, home page`); left footer `myorbix.ai` → landing.html, `Request an invite` → request.html?type=invite; top right `Request an invite` → request.html?type=invite; under the card `Request a demo` → request.html?type=demo.
- Does not load `assistant.js`.

### 3.2 Visible text
- Left panel (118–135): logo in a white pill; kicker `MYORBIX PLATFORM` (CSS uppercase of `MyOrbix platform`); H1 `Operations software for <em>process plants</em>.` (full stop, sentence case — the landing H1 is Title Case without a full stop); paragraph `Live process, maintenance and plant data in one application, for cement, steel, chemicals, pharma, food, power and every process plant in between.`; 2×2 facts: **DIGITAL TWIN** `Factory view and live process view` · **ASSET PERFORMANCE** `Maintenance plans, work orders and spares` · **DATA MANAGEMENT** `Data integration and master data` · **ADMINISTRATION** `Users, roles, plant setup and audit log`; footer `© 2026 MPM Infosoft` · `myorbix.ai` · `Request an invite`.
- Right panel: top `New to MyOrbix? ` + button-link `Request an invite`.
- Card: H2 `Sign in to <em>MyOrbix</em>`; sub `Use the work email your administrator registered.`
- Field `Work email` (id email, type email, autocomplete username, placeholder `name@company.com`, autofocus); error `Enter a valid work email.`
- Field `Password` with inline button `Forgot password?` in the label (id pw, autocomplete current-password); eye button `Show` / `Hide` (aria `Show password` / `Hide password`); error `Enter your password.`
- Checkbox (checked by default) `Keep me signed in on this device`
- Button `Sign in` (while waiting: `Signing in…`)
- Under card: `Want to see MyOrbix first? Request a demo`; lock-icon note `Secure sign-in. Sign out when you use a shared computer.`
- Page bottom: `MyOrbix by MPM Infosoft · myorbix.ai`

### 3.3 Design
- Two columns `1.05fr / minmax(460px,.95fr)`; one column ≤980 px (left panel shrinks to 280 px min, hides paragraph, facts and footer; H1 30 px).
- Left: photo `assets/landing/login-bg.webp`, slow Ken Burns zoom (`kb` 22 s alternate, to scale 1.12), dark green gradient overlay (`rgba(12,18,6,…)`), kicker `#D8E9A0` with green bar, H1 Libre Caslon clamp(34px,3.4vw,50px) with em `#A6C93A`, facts glass tiles (blur 6 px), dt `#C9DC86`.
- Right: `#FAFAF7` with dot grid; card max 440 px, 16 px radius, big soft shadow; inputs 50 px, radius 8 px; button full width 50 px `#56761A` with a light sweep on hover; error box `#FEF3F2`/`#B42318`; success box `#F2F6E6`/`#3F5A0E`.
- Tokens differ slightly from landing: `--mu #5E636B` (landing `#606060`), `--ln #E2E2DC` (landing `#E4E4E0`).
- Same loader as landing.

### 3.4 Flow (login.html:157–201)
- Hooks: `window.ORBIX_LOGIN_SUBMIT({email,password,remember})` → Promise `{redirect,user:{email,name}}` or reject `Error(msg)`; `window.ORBIX_FORGOT(email)` → Promise. If not set by a server script, preview defaults are installed.
- **Preview account**: `admin@gmail.com` (local preview only; password not listed) (email compared lower-case, password exact), 500 ms delay, user name `Admin`. Wrong → `The email or password is not correct. Check them and try again.`
- **On load**: `?out=1` → green box `You have signed out.`; `?next=…` present → green box `Sign in to continue.` (unless already "signed out").
- **Empty / invalid submit**: both fields checked; bad email (regex `/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/`) and/or empty password marked red with their messages; focus goes to email if it is bad, else to password. Once red, fields re-validate as you type.
- **Valid submit**: button disabled, `Signing in…`; on success the session is stored and the browser goes to `r.redirect` or the safe `next` page; on failure the red box shows the message (or `Sign-in failed. Please try again.`), password is cleared and focused, button reset. The green box (if any) is not hidden on submit.
- **Show password**: toggles type text/password, label `Show`/`Hide`, `aria-pressed`, refocuses password.
- **Forgot password?**: needs a valid email in the field, else red email + `Enter your work email first, then choose "Forgot password?".` With a valid email: calls `ORBIX_FORGOT` (preview: 400 ms no-op) then `If <email> is registered, a link to reset the password has been sent to it.`; on error `Could not send the reset email. Please try again.`
- **Keep me signed in**: checked → session in `localStorage`, unchecked → `sessionStorage` (and removed from the other).
- **Session key** `orbix.session` = `{"email","name","at"}` (ISO time).
- **`?next=` safety** (`q()`): accepted only if it matches `/^[\w\-./]*\.html([?#].*)?$/` and has no `//`; otherwise `index.html`.
- **Log out** (in index.html): `window.ORBIX_LOGOUT()` removes `orbix.session` from both storages and opens `login.html?out=1`.
- No auto-redirect if a session already exists.

---

## 4. Assistant "Ask MyOrbix" (assets/assistant.js, assets/assistant.css)

Loaded with `<script src="assets/assistant.js" defer>` on landing.html:802, request.html:814, landing-dark.html:807, landing-dark-globe.html:916. Guard `window.__oxa` prevents double loading. It injects `assistant.css` next to its own URL.

### 4.1 UI and text
- Floating button (bottom right 22 px; 52 px pill, `#56761A`, hover `#3F5A0E`): mark image + `Ask MyOrbix` (aria-label `Ask MyOrbix`). ≤620 px: round 52 px icon only. Hidden while the panel is open.
- Panel (`section.oxa`, `role="dialog"`, aria-label `MyOrbix assistant`): 390×600 px, 12 px radius; full screen ≤520 px; opens with `oxaIn` .2 s.
  - Header (`#141416`): mark, **MyOrbix Assistant**, green dot + `Answers from this website`, close `×` (aria `Close assistant`).
  - Messages area `#F7F7F5` (`role="log"`, aria-live polite): bot bubbles white with border, user bubbles green `#56761A` white text.
  - Quick chips: `What is MyOrbix?` · `Which industries?` · `How does it connect?` · `How do I get started?`
  - Input placeholder `Ask about MyOrbix…` (maxlength 400; hidden label `Your question`), round send button (aria `Send`).
  - Footer note: `For decisions, please confirm details with the MPM Infosoft team.`
- First open greeting: `Hello! I am the MyOrbix assistant. Ask me what MyOrbix does, which industries it suits, how it connects to your plant, or how to get started.` + quick chips.
- Typing indicator: three grey dots (450 ms in preview).
- Action buttons under some answers: `Request a demo` / `Request an invite` (first one filled green). On request.html they switch the tab and smooth-scroll to `#request`; elsewhere they go to `request.html?type=demo|invite`. Panel closes first.
- In answers, `info@sandman.co.in` and `+91 44 4959 7202` become mailto/tel links. Text is HTML-escaped.

### 4.2 Open / close / answer logic
- Open: button click or `window.ORBIX_ASSISTANT_OPEN()`. Focus moves to the input after 50 ms.
- Close: `×`, Esc, or an action button; focus returns to the floating button.
- Ask: empty input ignored; quick chips removed; user bubble added.
  - If `window.ORBIX_ASSISTANT_ASK(question, history)` exists → its string answer (or FALLBACK if empty), no action buttons; error → `Sorry, I could not answer just now. Please try again, or contact our team.` + `Request a demo`.
  - Else keyword match after 450 ms. Text is lower-cased, non `a-z0-9` (and non Indic U+0900–U+0DFF) become spaces. Each KB entry scores +2 per keyword (+1 if keyword ≤3 letters) found at the START of a word (`' '+k`), +0.5 per greeting phrase (`g`, only entry 1). Highest score wins; ties go to the earlier entry.
  - No match → FALLBACK `I can only answer from what this website says, and I could not find that here. Our team can answer it directly.` + `Request a demo` and `Request an invite`.
  - After an answer without action buttons, the four quick chips are shown again.
- `history` = array of `{role:'user'|'assistant', text}`.

### 4.3 Full KB (assistant.js:8–33), verbatim answers (`\n` = new line), keywords and action buttons

1. g: `what is, about, explain, tell me, what does`; k: `myorbix, overview, product`; x: demo — `MyOrbix is operations software for process plants, built by MPM Infosoft. It reads data from your PLCs, SCADA and ERP, shows the plant as a live digital twin, and runs maintenance, alerts and plant records from the same screens.`
2. k: `industry, industries, cement, steel, chemical, pharma, food, power, water, paper, mining, oil, gas, plastic, foundr, sector, suitable, fit, only for, process plant, kind of plant`; x: invite — `MyOrbix is not tied to one industry. It is used for any process plant, batch or continuous, for example:\n• Cement: kiln, raw mill, cement mill, cooler\n• Steel and metals: furnaces, casting, rolling\n• Chemicals: reactors, distillation, dosing\n• Pharmaceuticals, food and beverage, power and utilities, water, paper, mining, oil and gas, plastics, foundry\nIf your plant runs on PLCs or SCADA, MyOrbix can be set up for it.`
3. k: `module, modules, features, feature, what can, functions` — `MyOrbix has four modules in one application:\n• Digital Twin: factory view and live process view\n• Asset Performance: Command Centre, equipment, work orders, maintenance plans, inventory\n• Data Management: data integration and master data\n• Administration: users, roles, plant setup, audit log, system settings`
4. k: `connect, connection, gateway, integrat, plc, scada, hmi, erp, sap, data source, opc, modbus, historian` — `MyOrbix connects through the MPM Gateway. It reads signals from PLCs, SCADA and HMI, and material and stock data from ERP. CSV and Excel import and export are also available.\nThe connection is read-only: MyOrbix does not control equipment and writes nothing back to your machines.`
5. k: `safe, security, secure, control my, write, risk, cyber` — `The MPM Gateway only reads data. MyOrbix does not control equipment and writes nothing back to machines. Inside the application, each role sees only its own pages, and an audit log records every change with who and when.`
6. k: `alert, alarm, ticket, notification, email, notify` — `Limits and repeat faults become alerts and tickets for the team that owns them, on screen and by email. MyOrbix alerts and suggests; your engineers approve every process change.`
7. k: `kpi, equation, formula, engineered, efficiency, calculation` — `Engineered alerts turn an engineering equation into an Equipment KPI. You upload a picture of the equation or type the formula, link its inputs to live tags, and MyOrbix monitors it for every equipment.`
8. k: `maintenance, work order, preventive, pm, plan, breakdown, approval` — `Preventive maintenance plans run by calendar days or running hours. They raise work orders on time, check spare parts first, and route each job for approval and closure.`
9. k: `spare, inventory, stock, store, parts, material` — `Spares and inventory are linked to ERP material codes. Parts are checked and reserved before a planned job starts, and shortages are flagged.`
10. k: `trace, traceability, batch, genealogy` — `Traceability follows a component or batch back through the process, the equipment and the conditions it went through.`
11. k: `camera, cctv, video` — `Plant cameras can be viewed next to the process area they watch.`
12. k: `ask myorbix, ask my, sandman, natural language, plain language, ask the plant` — `Ask MyOrbix lets your team ask questions about the plant in plain language and get answers from your plant's data.`
13. k: `language, languages, chinese, japanese, german, english` — `The application is available in English, Chinese, Japanese and German.`
14. k: `role, user, access, audit, permission, login` — `Each role sees only its pages, users and roles are managed by your administrator, and every change is recorded in the audit log with who and when.`
15. k: `human, ai decide, automatic, autonomous, approve` — `Human in the loop: MyOrbix alerts and suggests. Every process change is approved by your engineers.`
16. k: `onboard, start, get started, setup, set up, implement, install, how long, timeline, invite, join`; x: invite — `MyOrbix is available by invitation:\n1. Request an invite\n2. Our team reviews it and contacts you\n3. We install the MPM Gateway and draw your plant with your team\n4. Your users go live by role, with alerts set to your limits`
17. k: `demo, see it, trial, try, show me, presentation`; x: demo — `You can request a guided demo on a live plant with our engineers: online, at our office or at your plant. It is shaped around your areas of interest.`
18. k: `price, pricing, cost, licence, license, quote, how much, subscription`; x: demo, invite — `Pricing depends on your plant and what you need, so our team shares it after understanding your requirements. Request a demo or an invite and we will contact you.`
19. k: `cloud, on-prem, on premise, premise, hosting, server, offline`; x: invite — `Hosting options are discussed with our team during onboarding. Request an invite and we will go through your plant's IT requirements.`
20. k: `mpm, company, who, infosoft, group, built by` — `MyOrbix is built by MPM Infosoft Private Limited at IIT Madras Research Park, Chennai, part of the MPM Group, which has supported industry since 1984. The same team builds SANDMAN®, VComp-SP® and INODOSE®.`
21. k: `contact, phone, call, email address, address, office, location, chennai, nagpur, reach` — `MPM Infosoft Private Limited\nChennai: A6/3, Phase II, 6th Floor, IIT Madras Research Park, Kanagam Road, Taramani, Chennai 600113\nNagpur: M-22 MIDC, Hingna Industrial Estate, Nagpur 440016\nPhone: +91 44 4959 7202\nEmail: info@sandman.co.in`
22. k: `chairman, deepak, chowdhary, founder, leader, ceo` — `MPM is led by Mr. Deepak Chowdhary, Chairman-cum-Managing Director, with over four decades of experience in the foundry industry. He is a graduate of Mumbai University, completed executive education at Harvard Business School, and authored Green Sand Solutions for Iron Foundries.`
23. k: `hello, hi, hey, good morning, good afternoon, good evening, namaste, vanakkam` — `Hello! I can answer questions about MyOrbix: what it does, which industries it suits, how it connects to your plant, and how to get started.`
24. k: `thank, thanks, great, ok, okay` — `You are welcome. Anything else you would like to know about MyOrbix?`

Notes: "on-prem" can never match (the hyphen is turned into a space before matching). Entry 19 "on premise" also matches "on premises".

---

## 5. Shared CSS files

### 5.1 assets/orbix-logo.css (25 lines)
- Animated PNG-layer logo `.oxl` (`--h:36px`, aspect 1270/345) with layers `.sw` (swoosh: `oxIn` .9 s then `oxSway` 6 s), `.dt` (dot: `oxDrop` .8 s then `oxBeat` 3.6 s), `.rp` ripple ring `#8BAE1C` (`oxRip` 3.6 s), `.wd/.tk` word + tagline fade (`oxFade`); `.oxl.mk` = symbol only crop; `.oxspin` 84 px spinner (`oxSpin` 1.5 s). Reduced motion turns it off.
- **Loaded only by `index.html` (line 102)**, not by any website page.

### 5.2 assets/orbix.css (47 lines)
- Older dark design system: `--ink #070B12`, `--ink-2 #0C121C`, `--panel #111925`, `--panel-2 #16202E`, `--line #1F2A3A`, `--line-2 #2A384C`, `--text #E8EEF6`, `--text-2 #A7B3C4`, `--text-3 #6F7D91`, accent `--signal #22C55E` / `#16A34A`, `--ok #3BBF7A`, `--warn #E6A23C`, `--alarm #E5484D`, paper tokens, radii 8/14/22, fonts Inter Tight / Inter / IBM Plex Mono; `.btn-primary/.btn-ghost`, `.eyebrow`, dark `#ox-load` loader (`#0B0B0C`, spinning SVG).
- Header comment says "shared by the website, the login page and the app theme" but **only `index.html` (line 16) links it**; landing/request/login do not. Its blue-green palette does not match the current olive-green website.

### 5.3 assets/frutiger.css (24 lines)
- `--ox-font: "Frutiger","Frutiger LT Std","Frutiger LT Pro","Frutiger Next Pro","Frutiger Next LT W1G","Segoe UI","Helvetica Neue",Arial,sans-serif`.
- `@layer ox-font { html, body, body *:not(.katex):not(.katex *):not(code):not(pre):not(kbd):not(samp):not(.my):not(.oxmy) { font-family: var(--ox-font) !important } }`.
- `@font-face` rules for Frutiger Light/Roman/Italic/Bold/Black (`fonts/*.woff2`) are commented out; no font files shipped. So visitors without Frutiger installed see Segoe UI (Windows) / Helvetica Neue (Mac) / Arial.
- Effect on the website: the Inter and Libre Caslon Text downloads from Google Fonts are wasted, and the serif headings/italic `em` look designed in the CSS never show; all headings render in the sans stack.

### 5.4 assistant.css — see §4.1 (colours `#56761A`, `#3F5A0E`, `#141416`, `#F7F7F5`, `#E4E4E0`, `#F2F6E6`, `#A6C93A`, `#8E8E94`; breakpoints 620 and 520).

---

## 6. Reference / preview pages (not linked, not for publishing)

**landing-dark.html** (809 lines). `noindex`. Title `MyOrbix | Operations software for process plants | MPM Infosoft (dark version, not used)`. Earlier dark design (tokens `--ink #0B0B0C`, `--ink2 #121214`, `--tx-d #EDEDEF`, `--g #8BAB2A`, `--g-dk #55700F`). Hero `Operations software for process plants. Live process, maintenance and plant data in one application.`; sections For any process industry · How MyOrbix connects to your plant · What your team can do with it · From the product (`#screens`, demo screenshots) · How onboarding works · Meet our Chairman · Built by MPM Infosoft · Request an invite or a demo. Forms are still in-page (`#request`, 8 links to it), not on request.html. Loads assistant.js. DEVELOPER §12.4: "kept for reference only. Do not publish".

**landing-dark-globe.html** (918 lines). `noindex`. Title `… (dark version with globe, not used)`. Same content and sections as landing-dark.html plus a globe in the hero; in-page forms; loads assistant.js.

**header-options.html** (484 lines). `noindex`. Title `Header options · MyOrbix | …`. Heading `MyOrbix header · options`, `Preview only. The live landing page keeps the current header until one is chosen.` Four mock headers: `1 Current header` (`As it is live today, for comparison.`), `2 Current + section marker + compact on scroll` (green underline on current section, shorter bar after scroll), `3 One clear action: “Get started”` (one button to the request page), `4 Utility bar + main bar` (dark strip `MPM Group · since 1984`, `Foundry 4.0`, `+91 44 4959 7202`, `Sign in`). Its buttons link to login.html / request.html.

**industries-options.html** (597 lines). `noindex`. Heading `Industries section · five new options`, `Preview only. Hover or tap to try each one.` Options: `A Expanding photo strips`, `B Industry index with large photo`, `C Photo mosaic` (the one chosen, then made compact 4×3, DEVELOPER §12.10–12.11), `D Cinematic photo band`, `E Next industry peeking in`. Each repeats the H2 `One Platform for Every Process Industry`.

**industries-3d-preview.html** (484 lines). `noindex`. `Industries section · 3D card deck preview` / `Preview only. The live landing page is unchanged until this is approved.` Sentence-case H2 `One platform for every process industry`, lede `The same digital twin, alerts, maintenance and records, configured for the equipment in your plant.`, numbered 01–12 industry cards in a 3D deck.

**industries-3d-vertical.html** (508 lines). `noindex`. `Industries section · 3D vertical deck preview`, same intro text as the 3D preview; an industry-name list beside a vertical 3D card stack.

None of these six contain the word "ORBIX" alone in visible text (count 0). DEVELOPER §12.10 says all except the dark landings are "safe to delete".

---

## 7. JS hooks and storage keys (website)

| Name | Where | Meaning |
|---|---|---|
| `window.ORBIX_LEAD_SUBMIT(type,data)` | landing/request inline script, updates-js | Server hook for leads; `type` = `invite`, `demo`, `updates`; returns Promise `{reference}` |
| `window.ORBIX_LEAD_URL` | same | URL for JSON POST `{type,data}` |
| localStorage `orbix.leads` | same | Preview store: array of `{reference,type,at,data}` (updates: no reference) |
| `window.ORBIX_LOGIN_SUBMIT(creds)` | login.html:159–169 | Sign-in hook; preview default = admin@gmail.com (local preview only) |
| `window.ORBIX_FORGOT(email)` | login.html:160,170 | Reset-email hook; preview = no-op |
| localStorage / sessionStorage `orbix.session` | login.html:164–166, index.html:6 | `{email,name,at}` |
| `window.ORBIX_LOGOUT()` | index.html:8 | Clears session → login.html?out=1 |
| URL `?next=`, `?out=1` | login.html | Return page / signed-out message |
| URL `?type=demo|invite`, `#demo` | request.html | Which form opens |
| URL `#request|#invite|#demo` | landing.html:803 | Redirect to request.html |
| `window.ORBIX_ASSISTANT_ASK(q,history)` | assistant.js:3,62 | Real AI hook, Promise<string> |
| `window.ORBIX_ASSISTANT_OPEN()` | assistant.js:73 | Opens the assistant |
| `window.__oxa` | assistant.js:7 | Load-once guard |
| Script ids | landing.html | `globe-js`, `updates-js`, `old-links`, `hdr-float`, `orbit-js`, `flow-js`, `mega-js`; `<style id="logo-final">` |
| Element ids | request.html | `request`, `tab-invite`, `tab-demo`, `p-invite`, `p-demo`, `f-invite`, `f-demo`, `aside-invite`, `aside-demo`, `d-int-em`, `d-date`, `i-country`, field ids in §2.2; footer `nlf`, `nl-email`, `nlm` |
| Element ids | login.html | `login`, `err`, `ok`, `email`, `pw`, `eye`, `forgot`, `remember`, `go` |

No cookies, no analytics, no external scripts except Google Fonts CSS.

---

## 8. Problems, inconsistencies, leftovers

### 8.1 "Sandman", "ORBIX", "DISA" in visible text
- No standalone "ORBIX" in any visible text of landing/request/login/assistant (all say "MyOrbix"; `ORBIX_*` appear only as code hook names). The "ORBIX" letters are inside the logo images `myorbix-word-*.png` by design.
- No "DISA" anywhere in these files.
- "Sandman" still visible:
  - Contact email `info@sandman.co.in` — landing.html:618 (footer), request.html:630 (footer) and request.html:615 (side panel), assistant.js:29 (contact answer) and :55 (link rule).
  - X/Twitter link `https://twitter.com/mpmsandman` — landing.html:612, request.html:624 (URL only, icon visible).
  - `Sandman®` product in the Foundry 4.0 menu — landing.html:499–500, request.html:499–500 (correct, it is an MPM product).
  - Assistant answer "The same team builds SANDMAN®, VComp-SP® and INODOSE®." — assistant.js:28 (INODOSE® is not mentioned anywhere else on the site; the Foundry 4.0 menu lists different products).
  - Assistant keyword `sandman` — assistant.js:20 (intentional, DEVELOPER §12.8).

### 8.2 Bugs / behaviour problems
1. **No navigation between 721 and 1180 px wide** (tablets, small laptops): `.nav` is hidden ≤1180 (landing.html:451) but the burger only appears ≤720 (466). Between those widths the header shows only logo + buttons; "Sign in" also disappears ≤980 (453). Same on request.html.
2. **Assistant keyword matching gives wrong answers** (tested with the same code):
   - "What is your email?" → alerts answer (keyword `email` in entry 6 beats contact, which only has `email address`).
   - "Can I see my plant live?" → preventive maintenance answer, because `plan` matches the start of "plant" (any question with "plant" gets +2 for maintenance).
   - "Tell me a joke" / any "what is …" question → MyOrbix overview (greeting phrases give 0.5 points, so the fallback is never reached).
   - "Does it support Hindi?" → greeting answer (`hi` matches start of "hindi"); `hi` also matches "high", "history"; `who` matches "whole"; `call` matches "calculation"; `try` matches "trying".
   - `on-prem` keyword can never match (hyphen stripped).
3. Assistant claims it answers "only from what this website says", but KB items are not on the website: languages "English, Chinese, Japanese and German" (assistant.js:21), Chairman's "graduate of Mumbai University", "Harvard Business School", book title (:30), "INODOSE®" (:28), "CSV and Excel import and export" (:12), "Command Centre" (:11).
4. **Foundry 4.0 menu on hover devices**: hovering opens it, so a click on the button then toggles it closed again (landing.html:866–867).
5. `?next=` loses the deep-link hash: index.html:7 appends `location.hash` to the login URL, not inside the encoded `next`, so after sign-in the user lands on `index.html` without the original `#page`.
6. Login: the green info box ("Sign in to continue.") stays visible together with the red error box after a failed attempt; no redirect if already signed in; the "Forgot password?" button sits inside the `<label for="pw">`, so the password field's accessible name includes "Forgot password?".
7. Demo date minimum uses UTC (`toISOString`, request.html:673): in India between 00:00 and 05:30, "tomorrow" is computed as today.
8. URL rule accepts `http://` while the error text says "starting with https://" (request.html:680 vs field text).
9. Random reference suffix `Math.random().toString(36).slice(2,6)` can occasionally be shorter than 4 characters.
10. Updates-box submission in preview is stored without a reference number and no user is told it is not really sent (by design for preview, DEVELOPER §12.4).
11. Preview login (`admin@gmail.com` (local preview only; password not listed)) is visible in page source (login.html:164); DEVELOPER §12.3 says to remove it when the real sign-in is connected.

### 8.3 Content / wording inconsistencies
- Heading case: landing uses Title Case ("Built for Exceptional Plant Performance", "One Platform for Every Process Industry", "From the Sensor to the Decision", "Ready to Transform Your Plant Operations?", "Companies in the MPM Group") but "Meet our Chairman", "See MyOrbix on a live plant." and request/login headings are sentence case. Landing H1 "Operations Software for Process Plants, Engineered in India" (no full stop) vs login H1 "Operations software for process plants." (full stop).
- Full stops: hero fact "Cement, steel, chemicals, pharma, food, power, water and more" has none while the other three facts end with full stops; demo aside list items end with full stops, invite aside items too, but onboarding steps on landing also do; website error text "Enter a full web address, starting with https://" has no full stop while all others do; textarea placeholders have none.
- Spelling mix: US "optimize/optimization/Specialized/Centralized/utilizing/visualization/personalized/Revolutionizing" vs British "Centre/licence/Fertilisers/moulding".
- Button order differs: header = demo then invite; hero and footer = invite then demo; CTA band = demo (black) then invite (white).
- Footer Quick Links omit "Leadership"; label "Homepage" vs nav has no Home item.
- "Book &amp; articles ↗" (chairman, landing.html:578) vs "Book &amp; Articles by Deepak Chowdhary" (footer).
- Nagpur address uses "MPM Infosoft Pvt. Ltd." while Chennai uses "MPM Infosoft Private Limited".
- request.html shares landing's meta description, canonical `https://myorbix.ai/` and OG tags (request.html:7–10), so search engines would treat it as a duplicate of the home page; it has no own canonical.
- login canonical `https://myorbix.ai/login` while the file is `login.html`.
- No `og:image` on landing, though DEVELOPER §12.4 says one is expected.
- DEVELOPER §12.4 still lists sections "Screens (demo plant screenshots)", "Request forms" and a Contact column on the landing page; these were removed later (§12.9, §12.12). §12.9 says the flow stages have photos; §12.11 replaced them with icons.
- `assets/orbix.css` header comment says it is shared by website and login; it is not linked by them.
- request.html aside contact links carry inline `style="color:#E2E2E6"` (near-white on white), only hidden by the `!important` rule `.aside .contact a{color:var(--gd)!important}` (landing.html:413 / request.html:413).

### 8.4 Dead code / unused assets (safe to remove, no visible effect)
- CSS for removed sections in landing.html/request.html: `.band` (96), `.archp`/`.node` (131–145), `.grid.g3 .cap`/`.cap` (101–111), `.ind` cards (112–127), `.grp5`/`.gco`/`.glogo` (176–184), `.hdr.mega-on` toggled with no CSS (865).
- JS for removed "Screens" tabs: `.mtab`, `.mview .shots img`, `capL`, `CAPS` (landing.html:645–647, request.html:657–659).
- `request.html` includes globe/orbit/flow scripts that do nothing there; `landing.html` includes the whole form script although it has no forms.
- Unused images: `assets/landing/cap/{alerts,ask,cameras,roles,spares,trace}.webp`, `assets/landing/shot-*.webp` (7), `assets/landing/eq-be-1.webp`, `eq-dc-1.webp`, `eq-ps-1.webp`.
- Google Fonts Inter + Libre Caslon Text are downloaded but overridden by frutiger.css everywhere; "IBM Plex Mono" is referenced but never loaded.
