"""Builds the pictures for hero slides 2-5 on landing.html (slide 1 is make_hero_laptop.py).

Each slide shows one MyOrbix product in a different industry, in the same look as slide 1:
a light, hazy industry photo fading into the white page, a silver laptop, a MyOrbix screen.

  slide-bg-<industry>.webp   hazy background, edges fade to transparent (1960 x 1260, like hero-scene.webp)
  laptop-base-light.webp     the laptop base from version-2, recoloured to slide 1's silver
  slide-maint-tab.svg        2 Maintenance        - cement plant: tablet, light 4-week plan chart per machine + reminder (used)
  slide-cctv.svg             3 Machine Vision     - food & beverage: 2 x 2 CCTV wall, bottling line 2 (used)
  slide-maint.svg            (laptop version of 2, no longer on the page)
  slide-vision.svg           (laptop version of 3, no longer on the page)
  slide-connect.svg          4 Connected Machines - MPM Gateway device in the middle, eight connections around it, MyOrbix dashboard on top
  slide-dash.svg             5 Dynamic Dashboard  - power & utilities, unit 2

Run: python tools/make_hero_slides.py
"""
from __future__ import annotations

import base64
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "app" / "assets" / "landing"
IND = OUT / "ind"
V2 = ROOT.parents[1] / "New folder" / "version-2" / "assets" / "img"
W, H = 1960, 1260
PAGE = np.array([248, 250, 250], np.float32)          # BGR of the page white

# dark MyOrbix screen palette (matches the Digital Loop screen of slide 1)
BG, PANEL, PANEL2, LINE = "#15181E", "#1C2027", "#222731", "#2C323D"
TXT, MUT, DIM = "#E7EAEE", "#8C94A2", "#5E6672"
LIME, GREEN, AMBER, RED, BLUE = "#A6CE39", "#6E9B23", "#F2A93B", "#E5484D", "#4EA1F3"
FONT = "Segoe UI, Arial, Helvetica, sans-serif"


# ---------------------------------------------------------------- pictures
def lab_remap(img: np.ndarray, l_add: float, l_mul: float, chroma: float) -> np.ndarray:
    lab = cv2.cvtColor(img.astype(np.float32) / 255, cv2.COLOR_BGR2LAB)
    lab[..., 0] = np.clip(l_add + l_mul * lab[..., 0], 0, 100)
    lab[..., 1:] *= chroma
    return np.clip(cv2.cvtColor(lab, cv2.COLOR_LAB2BGR) * 255, 0, 255)


def edge_alpha(w: int, h: int) -> np.ndarray:
    x = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    ramp = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1)
    f = ramp(x, 0, 0.24) * ramp(1 - x, 0, 0.06) * ramp(y, 0, 0.14) * ramp(1 - y, 0, 0.12)
    return f * f * (3 - 2 * f)


SRC = Path(__file__).resolve().parent / "src"


def hazy_background(name: str, photo: str, focus: tuple[float, float] = (.5, .5)) -> None:
    """Interior photo -> slide 1 style plate: neutral grey, soft, edges fading into the page (1960 x 1260)."""
    img = cv2.imread(str(SRC / photo))
    if img is None:
        raise FileNotFoundError(SRC / photo)
    h, w = img.shape[:2]
    scale = max(W / w, H / h)
    img = cv2.resize(img, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA)
    x0 = int((img.shape[1] - W) * focus[0])
    y0 = int((img.shape[0] - H) * focus[1])
    img = cv2.GaussianBlur(img[y0:y0 + H, x0:x0 + W], (0, 0), 1.4)
    hall = lab_remap(img, 30, 0.66, 0.30)
    lab = cv2.cvtColor(hall.astype(np.float32) / 255, cv2.COLOR_BGR2LAB)
    lab[..., 2] -= 3                                   # same cool cast as slide 1
    hall = np.clip(cv2.cvtColor(lab, cv2.COLOR_LAB2BGR) * 255, 0, 255)
    a = edge_alpha(W, H)
    rgb = hall * a[..., None] + PAGE * (1 - a[..., None])
    out = np.dstack([rgb, np.clip(a * 1.15, 0, 1) * 255]).astype(np.uint8)
    cv2.imwrite(str(OUT / f"slide-bg-{name}.webp"), out, [cv2.IMWRITE_WEBP_QUALITY, 84])


def light_base() -> None:
    """version-2's laptop base, recoloured to the cool silver of slide 1's deck."""
    b = cv2.imread(str(V2 / "laptop-base.webp"), cv2.IMREAD_UNCHANGED)
    if b is None:
        raise FileNotFoundError(V2 / "laptop-base.webp")
    rgb = lab_remap(b[..., :3], 40, 0.78, 0.12)
    lab = cv2.cvtColor(rgb.astype(np.float32) / 255, cv2.COLOR_BGR2LAB)
    lab[..., 2] -= 4                                   # cool tint, as make_hero_laptop.py
    rgb = np.clip(cv2.cvtColor(lab, cv2.COLOR_LAB2BGR) * 255, 0, 255)
    cv2.imwrite(str(OUT / "laptop-base-light.webp"), np.dstack([rgb, b[..., 3]]).astype(np.uint8),
                [cv2.IMWRITE_WEBP_QUALITY, 88])


def data_uri(img: np.ndarray, q: int = 70) -> str:
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, q])
    if not ok:
        raise RuntimeError("jpeg encode failed")
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode()


def crop(img: np.ndarray, x: float, y: float, w: float, h: float, size: tuple[int, int]) -> np.ndarray:
    ih, iw = img.shape[:2]
    c = img[int(y * ih):int((y + h) * ih), int(x * iw):int((x + w) * iw)]
    return cv2.resize(c, size, interpolation=cv2.INTER_AREA)


def gateway_cutout() -> np.ndarray:
    """The MPM Gateway drawing the user supplied (tools/src/mpm-gateway-clean.png), cut off its white background, BGRA."""
    from scipy import ndimage as ndi
    src = cv2.imread(str(Path(__file__).resolve().parent / "src" / "mpm-gateway-clean.png"))
    if src is None:
        raise FileNotFoundError("tools/src/mpm-gateway-clean.png")
    c = src.astype(np.float32)
    m = (np.linalg.norm(255 - c, axis=2) > 18).astype(np.uint8)
    lab, n = ndi.label(m)
    k = 1 + int(np.argmax(ndi.sum(m, lab, range(1, n + 1))))
    m = ndi.binary_fill_holes(lab == k).astype(np.float32)
    a = np.clip((cv2.GaussianBlur(m, (0, 0), .7) - .5) * 1.8 + .5, 0, 1)
    out = np.dstack([c, a * 255]).astype(np.uint8)
    ys, xs = np.where(a > .05)
    return out[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def png_uri(img: np.ndarray) -> str:
    ok, buf = cv2.imencode(".webp", img, [cv2.IMWRITE_WEBP_QUALITY, 90])
    if not ok:
        raise RuntimeError("webp encode failed")
    return "data:image/webp;base64," + base64.b64encode(buf.tobytes()).decode()


# ---------------------------------------------------------------- svg helpers
def t(x, y, s, size=14, fill=TXT, weight=400, anchor="start", extra=""):
    return (f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" font-weight="{weight}" '
            f'text-anchor="{anchor}" {extra}>{s}</text>')


def rect(x, y, w, h, fill=PANEL, r=8, stroke=LINE, extra=""):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}" {extra}/>'


def pill(x, y, label, color):
    w = 14 + len(label) * 7.2
    return (f'<rect x="{x}" y="{y - 15}" width="{w:.0f}" height="22" rx="11" fill="{color}" fill-opacity=".16"/>'
            + t(x + w / 2, y, label, 12, color, 600, "middle"))


def chrome(section: str, site: str) -> str:
    """MyOrbix top bar + left menu, as in the real application."""
    menu = ["Digital Twin", "Maintenance", "Machine Vision", "Data", "Dashboards", "Alerts", "Administration"]
    out = [f'<rect width="1600" height="900" fill="{BG}"/>',
           f'<rect width="1600" height="58" fill="#111419"/>', f'<line x1="0" y1="58" x2="1600" y2="58" stroke="{LINE}"/>',
           f'<ellipse cx="34" cy="29" rx="13" ry="8" fill="none" stroke="{LIME}" stroke-width="3" transform="rotate(-30 34 29)"/>',
           t(56, 35, '<tspan fill="#9AA1AC">My</tspan><tspan font-weight="700">ORBIX</tspan>', 19),
           t(170, 35, section, 15, MUT), t(1300, 35, site, 14, MUT, 400, "end"),
           f'<circle cx="1530" cy="29" r="5" fill="{LIME}"/>', t(1545, 34, "Live", 13, LIME, 600),
           f'<rect x="0" y="58" width="196" height="842" fill="#12151A"/>',
           f'<line x1="196" y1="58" x2="196" y2="900" stroke="{LINE}"/>']
    for i, m in enumerate(menu):
        y = 104 + i * 46
        on = m == section
        if on:
            out.append(f'<rect x="12" y="{y - 24}" width="172" height="36" rx="8" fill="{GREEN}" fill-opacity=".28"/>')
        out.append(t(30, y, m, 15, LIME if on else MUT, 600 if on else 400))
    return "".join(out)


def svg(body: str, w: int = 1600, h: int = 900) -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
            f'font-family="{FONT}">{body}</svg>')


# ---------------------------------------------------------------- 2 maintenance: cement
def maintenance_svg() -> str:
    b = [chrome("Maintenance", "Cement plant · Kiln line 2")]
    b.append(t(226, 100, "Maintenance plan", 24, TXT, 600))
    b.append(t(226, 126, "Plans by running hours and days raise work orders on time", 14, MUT))
    tiles = [("Open work orders", "12", TXT), ("Due this week", "5", AMBER), ("Overdue", "1", RED), ("Plan compliance", "96 %", LIME)]
    for i, (k, v, c) in enumerate(tiles):
        x = 226 + i * 232
        b += [rect(x, 146, 216, 92), t(x + 18, 178, k, 14, MUT), t(x + 18, 220, v, 32, c, 600)]
    rows = [("Kiln ID fan", "Vibration check", "1,980 / 2,000 h", "Due today", AMBER),
            ("Raw mill gearbox", "Oil change", "1,940 / 2,000 h", "In 3 days", BLUE),
            ("Clinker cooler grate", "Plate inspection", "Every 30 days", "Done", LIME),
            ("Cement mill separator", "Bearing greasing", "Every 7 days", "Overdue", RED),
            ("Coal mill bag filter", "Filter bag change", "6,120 / 8,000 h", "Planned", MUT),
            ("Preheater cyclone 4", "Blockage check", "Every shift", "Done", LIME)]
    b.append(rect(226, 258, 900, 400))
    b += [t(250, 292, "Equipment", 13, DIM, 600), t(520, 292, "Task", 13, DIM, 600),
          t(760, 292, "Running hours", 13, DIM, 600), t(960, 292, "Status", 13, DIM, 600)]
    for i, (e, task, hrs, st, c) in enumerate(rows):
        y = 340 + i * 52
        b.append(f'<line x1="242" y1="{y - 30}" x2="1110" y2="{y - 30}" stroke="{LINE}"/>')
        b += [t(250, y, e, 15, TXT, 600), t(520, y, task, 15, MUT), t(760, y, hrs, 15, MUT), pill(960, y, st, c)]
    # vibration trend crossing the limit
    b.append(rect(1146, 146, 430, 512))
    b += [t(1168, 180, "Kiln ID fan · vibration", 16, TXT, 600), t(1168, 204, "mm/s, last 14 days", 13, MUT)]
    pts = [3.1, 3.3, 3.2, 3.6, 3.9, 4.1, 4.6, 4.9, 5.4, 5.9, 6.4, 6.9, 7.4, 7.8]
    xs = [1172 + i * 28.5 for i in range(len(pts))]
    ys = [600 - (p - 2) * 52 for p in pts]
    lim = 600 - (7.1 - 2) * 52
    b.append(f'<line x1="1168" y1="{lim:.0f}" x2="1556" y2="{lim:.0f}" stroke="{RED}" stroke-dasharray="6 6"/>')
    b.append(t(1556, lim - 8, "limit 7.1", 12, RED, 600, "end"))
    path = " ".join(f"{x:.0f},{y:.0f}" for x, y in zip(xs, ys))
    b.append(f'<polyline points="{path}" fill="none" stroke="{AMBER}" stroke-width="3.5" stroke-linejoin="round"/>')
    b.append(f'<circle cx="{xs[-1]:.0f}" cy="{ys[-1]:.0f}" r="7" fill="{RED}"/>')
    b.append(rect(1168, 524 + 0, 386, 0, fill="none"))
    # work order box
    b.append(rect(226, 676, 1350, 200, fill=PANEL2))
    b += [t(250, 712, "Work order WO-1042", 18, TXT, 600), pill(470, 712, "Raised by MyOrbix", LIME),
          t(250, 744, "Kiln ID fan vibration 7.8 mm/s, above the 7.1 mm/s limit. Check bearing and coupling alignment.", 15, MUT),
          t(250, 784, "Assigned", 13, DIM, 600), t(250, 808, "Mechanical team, shift B", 15, TXT),
          t(560, 784, "Spares reserved", 13, DIM, 600), t(560, 808, "Bearing 22328 · Coupling pads", 15, TXT),
          t(900, 784, "Approval", 13, DIM, 600), t(900, 808, "Maintenance engineer", 15, TXT),
          pill(900, 846, "Waiting for approval", AMBER)]
    return svg("".join(b))


def maint_tablet_svg() -> str:
    """Tablet (4:3), light theme, large type: the next two weeks of maintenance plans for kiln line 2.
    Each plan runs on running hours or days; the next due job has already sent a reminder."""
    tw, th = 1200, 900
    bg, card, ln, ink, mute, faint = "#F4F5F1", "#FFFFFF", "#E2E5DC", "#1E2329", "#5F6672", "#8E959E"
    gd, amb, red, blu = "#56761A", "#D98E1F", "#D24A3C", "#3D7FD0"
    b = [f'<rect width="{tw}" height="{th}" fill="{bg}"/>',
         f'<rect width="{tw}" height="76" fill="{card}"/><line x1="0" y1="76" x2="{tw}" y2="76" stroke="{ln}"/>',
         f'<ellipse cx="44" cy="38" rx="17" ry="10" fill="none" stroke="#8BAB2A" stroke-width="4" transform="rotate(-30 44 38)"/>',
         t(70, 47, '<tspan fill="#7A8088">My</tspan><tspan font-weight="700">ORBIX</tspan>', 26, ink),
         t(240, 46, "Maintenance  ›  Plans", 22, mute), t(1164, 46, "Tue 22 Dec", 22, mute, 400, "end")]
    b += [t(40, 140, "Maintenance plans", 42, ink, 700), t(40, 178, "Cement plant · Kiln line 2", 24, mute)]
    # reminder
    b.append(f'<rect x="40" y="204" width="1120" height="128" rx="14" fill="{card}" stroke="{ln}"/>'
             f'<rect x="40" y="204" width="8" height="128" rx="3" fill="{amb}"/>')
    b += [t(72, 242, "Reminder sent to maintenance · 08:00", 22, amb, 700),
          t(72, 284, "Gearbox oil change due Fri 25 Dec", 32, ink, 700),
          t(72, 318, "Raw mill · Bay 2 · 1,940 of 2,000 h", 22, mute),
          f'<rect x="930" y="238" width="206" height="62" rx="12" fill="{gd}"/>' + t(1033, 279, "Book slot", 25, "#fff", 700, "middle")]
    # two-week plan
    x0, x1, y0 = 420, 1140, 356
    day = (x1 - x0) / 14                                   # Mon 21 Dec .. Sun 3 Jan
    b.append(f'<rect x="40" y="{y0}" width="1120" height="516" rx="14" fill="{card}" stroke="{ln}"/>')
    b.append(t(64, y0 + 44, "Next two weeks", 24, ink, 700))
    for w, lab in enumerate(("21 Dec", "28 Dec")):
        x = x0 + w * 7 * day
        b.append(t(x + 8, y0 + 44, lab, 21, faint, 600))
        b.append(f'<line x1="{x:.0f}" y1="{y0 + 62}" x2="{x:.0f}" y2="{y0 + 500}" stroke="{ln}"/>')
    rows = [("Separator bearing", "Every 7 days", [(1, red), (8, gd)]),
            ("Raw mill gearbox", "Every 2,000 h", [(4, amb)]),
            ("Kiln ID fan", "Every 30 days", [(5, blu)]),
            ("Kiln main drive", "Every 15 days", [(9, gd)]),
            ("Clinker cooler", "Every 30 days", [(12, gd)])]
    for r, (eq, basis, marks) in enumerate(rows):
        y = y0 + 66 + r * 86
        b.append(f'<line x1="56" y1="{y}" x2="1144" y2="{y}" stroke="{ln}"/>')
        b += [t(64, y + 40, eq, 27, ink, 700), t(64, y + 70, basis, 21, mute)]
        for d, col in marks:
            b.append(f'<rect x="{x0 + d * day + 3:.0f}" y="{y + 26}" width="{day * 1.6:.0f}" height="34" rx="9" fill="{col}"/>')
    tx = x0 + 1.5 * day
    b.append(f'<line x1="{tx:.0f}" y1="{y0 + 60}" x2="{tx:.0f}" y2="{y0 + 504}" stroke="{gd}" stroke-width="3"/>'
             f'<rect x="{tx - 44:.0f}" y="{y0 + 58}" width="88" height="30" rx="15" fill="{gd}"/>' + t(tx, y0 + 80, "Today", 18, "#fff", 700, "middle"))
    return svg("".join(b), tw, th)


# ---------------------------------------------------------------- 3 machine vision: bottling
def feed(photo: str, fx: float, fy: float, zoom: float, size: tuple[int, int]) -> np.ndarray:
    """A camera-feed frame cut from a photo: centre (fx, fy) as fractions, zoom >= 1, slightly cool and flat like CCTV."""
    img = cv2.imread(str(SRC / photo))
    if img is None:
        raise FileNotFoundError(SRC / photo)
    h, w = img.shape[:2]
    ar = size[0] / size[1]
    cw = min(w, h * ar) / zoom
    ch = cw / ar
    x0 = int(np.clip(fx * w - cw / 2, 0, w - cw))
    y0 = int(np.clip(fy * h - ch / 2, 0, h - ch))
    c = cv2.resize(img[y0:y0 + int(ch), x0:x0 + int(cw)], size, interpolation=cv2.INTER_AREA)
    return lab_remap(c, 6, .9, .75).astype(np.uint8)


def cctv_wall_svg() -> str:
    """Control-room CCTV wall, 2 x 2: what video analytics does on the line -
    fault identification, tracking, traceability and monitoring."""
    ww, wh = 1600, 1040
    mw, mh, gap, top = 760, 450, 24, 70
    sw, sh = mw - 28, mh - 28
    feeds = [  # photo, focus x, y, zoom, camera, job, colour, overlay
        ("photo-bottles.jpg", .5, .62, 1.0, "CAM 1 · FILLER", "FAULT IDENTIFICATION", AMBER, "fault"),
        ("photo-boxes.jpg", .5, .62, 1.25, "CAM 2 · CONVEYOR", "TRACKING", BLUE, "track"),
        ("photo-forklift.jpg", .5, .72, 1.0, "CAM 3 · DISPATCH", "TRACEABILITY", LIME, "trace"),
        ("photo-workers.jpg", .5, .45, 1.0, "CAM 4 · SHOP FLOOR", "MONITORING", LIME, "watch"),
    ]
    b = ['<defs><filter id="ms" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="18" stdDeviation="18" '
         'flood-color="#141A0A" flood-opacity=".30"/></filter></defs>',
         f'<rect x="60" y="40" width="{ww - 120}" height="18" rx="9" fill="#6B717B"/>']
    for i, (ph, fx, fy, z, cam, job, col, kind) in enumerate(feeds):
        x = 28 + (i % 2) * (mw + gap)
        y = top + (i // 2) * (mh + gap)
        sx, sy = x + 14, y + 14
        im = feed(ph, fx, fy, z, (sw, sh))
        b.append(f'<g filter="url(#ms)"><rect x="{x}" y="{y}" width="{mw}" height="{mh}" rx="14" fill="#16191E"/></g>')
        b.append(f'<clipPath id="f{i}"><rect x="{sx}" y="{sy}" width="{sw}" height="{sh}" rx="4"/></clipPath>')
        b.append(f'<image href="{data_uri(im, 78)}" x="{sx}" y="{sy}" width="{sw}" height="{sh}" clip-path="url(#f{i})"/>')
        b += [f'<rect x="{sx}" y="{sy}" width="{sw}" height="44" fill="#000" fill-opacity=".55" clip-path="url(#f{i})"/>',
              t(sx + 16, sy + 30, cam, 19, "#fff", 700, extra='letter-spacing="1.5"'),
              f'<circle cx="{sx + sw - 74}" cy="{sy + 22}" r="7" fill="{RED}"><animate attributeName="opacity" values="1;.2;1" dur="1.6s" repeatCount="indefinite"/></circle>',
              t(sx + sw - 16, sy + 29, "REC", 16, "#fff", 700, "end")]
        jw = 30 + len(job) * 12.2
        b.append(f'<rect x="{sx + 14}" y="{sy + sh - 54}" width="{jw:.0f}" height="38" rx="8" fill="{col}"/>'
                 + t(sx + 29, sy + sh - 28, job, 18, "#15181E", 800, extra='letter-spacing="1"'))
        if kind == "fault":
            bx, by = sx + 300, sy + 150
            b += [f'<rect x="{bx}" y="{by}" width="150" height="150" fill="none" stroke="{AMBER}" stroke-width="4"/>',
                  f'<rect x="{bx}" y="{by - 34}" width="196" height="34" fill="{AMBER}"/>' + t(bx + 10, by - 10, "Fill level low", 19, "#15181E", 800)]
        elif kind == "track":
            bx, by = sx + 400, sy + 170
            b += [f'<path d="M{sx + 120} {sy + 330} C {sx + 220} {sy + 300}, {sx + 320} {sy + 260}, {bx + 50} {by + 50}" fill="none" stroke="{BLUE}" stroke-width="4" stroke-dasharray="3 9" stroke-linecap="round"/>',
                  f'<rect x="{bx}" y="{by}" width="110" height="90" fill="none" stroke="{BLUE}" stroke-width="4"/>',
                  f'<rect x="{bx}" y="{by - 34}" width="210" height="34" fill="{BLUE}"/>' + t(bx + 10, by - 10, "Case #4471-118", 19, "#fff", 800)]
        elif kind == "trace":
            bx, by = sx + 250, sy + 120
            b += [f'<rect x="{bx}" y="{by}" width="190" height="230" fill="none" stroke="{LIME}" stroke-width="4"/>',
                  f'<rect x="{bx + 200}" y="{by}" width="250" height="100" rx="8" fill="#000" fill-opacity=".72"/>',
                  t(bx + 216, by + 32, "Pallet P-2207", 19, "#fff", 800), t(bx + 216, by + 60, "Batch 4471 · Line 2", 17, "#D5D9E0", 600),
                  t(bx + 216, by + 86, "→ Truck 3, 11:05", 17, LIME, 700)]
        else:
            bx, by = sx + 270, sy + 70
            b += [f'<rect x="{bx}" y="{by}" width="200" height="270" fill="none" stroke="{LIME}" stroke-width="4"/>',
                  f'<rect x="{bx + 210}" y="{by}" width="200" height="74" rx="8" fill="#000" fill-opacity=".72"/>',
                  t(bx + 226, by + 30, "Helmet  ✓", 18, LIME, 700), t(bx + 226, by + 58, "Hi-vis vest  ✓", 18, LIME, 700)]
    return svg("".join(b), ww, wh)


def vision_svg() -> str:
    food = cv2.imread(str(IND / "food.webp"))
    if food is None:
        raise FileNotFoundError(IND / "food.webp")
    tiles = [crop(food, 0.00, 0.05, 0.62, 0.70, (640, 360)), crop(food, 0.30, 0.25, 0.60, 0.68, (640, 360)),
             crop(food, 0.05, 0.38, 0.55, 0.62, (640, 360)), crop(cv2.flip(food, 1), 0.10, 0.10, 0.60, 0.68, (640, 360))]
    b = [chrome("Machine Vision", "Beverage plant · Bottling line 2")]
    b.append(t(226, 100, "Cameras · bottling line 2", 24, TXT, 600))
    b.append(t(226, 126, "Each camera checks every bottle for fill level, cap and label", 14, MUT))
    names = ["Line 2 · Camera 1 · Filler", "Line 2 · Camera 2 · Capper", "Line 2 · Camera 3 · Labeller", "Line 2 · Camera 4 · Packing"]
    for i, im in enumerate(tiles):
        x, y = 226 + (i % 2) * 556, 146 + (i // 2) * 330
        b.append(f'<clipPath id="c{i}"><rect x="{x}" y="{y}" width="540" height="314" rx="8"/></clipPath>')
        b.append(f'<image href="{data_uri(im)}" x="{x}" y="{y}" width="540" height="314" preserveAspectRatio="xMidYMid slice" clip-path="url(#c{i})"/>')
        b.append(f'<rect x="{x}" y="{y}" width="540" height="314" rx="8" fill="none" stroke="{LINE}"/>')
        b.append(f'<rect x="{x}" y="{y + 276}" width="540" height="38" fill="#000" fill-opacity=".55" clip-path="url(#c{i})"/>')
        b += [t(x + 14, y + 301, names[i], 14, "#fff", 600), f'<circle cx="{x + 518}" cy="{y + 21}" r="6" fill="{RED}"/>',
              t(x + 504, y + 26, "REC", 12, "#fff", 700, "end")]
    # detections
    b.append(f'<rect x="420" y="196" width="150" height="160" fill="none" stroke="{LIME}" stroke-width="4"/>')
    b.append(f'<rect x="420" y="170" width="150" height="26" fill="{LIME}"/>' + t(495, 189, "Check this one", 14, "#15181E", 700, "middle"))
    b.append(f'<rect x="900" y="230" width="120" height="120" fill="none" stroke="{AMBER}" stroke-width="4"/>')
    b.append(f'<rect x="900" y="204" width="120" height="26" fill="{AMBER}"/>' + t(960, 223, "Cap missing", 14, "#15181E", 700, "middle"))
    b.append(f'<rect x="330" y="540" width="130" height="120" fill="none" stroke="{LIME}" stroke-width="3" stroke-opacity=".8"/>')
    # events panel
    b.append(rect(1340, 146, 236, 644))
    b.append(t(1358, 180, "Events today", 16, TXT, 600))
    ev = [("10:42", "Fill level low", "Camera 1", AMBER), ("10:37", "Cap missing", "Camera 2", RED),
          ("10:21", "Label skewed", "Camera 3", AMBER), ("09:58", "Fill level low", "Camera 1", AMBER),
          ("09:12", "Line clear", "All cameras", LIME)]
    for i, (tm, what, cam, c) in enumerate(ev):
        y = 222 + i * 78
        b += [f'<circle cx="1366" cy="{y - 5}" r="5" fill="{c}"/>', t(1380, y, what, 15, TXT, 600),
              t(1380, y + 22, f"{tm} · {cam}", 13, MUT)]
    b += [rect(1358, 640, 200, 130, fill=PANEL2), t(1376, 670, "Checked today", 13, MUT),
          t(1376, 708, "18,420", 30, TXT, 600), t(1376, 740, "bottles · 7 rejected", 13, LIME, 600)]
    b.append(f'<rect x="226" y="806" width="1350" height="70" rx="8" fill="{PANEL2}" stroke="{LINE}"/>')
    b += [t(250, 848, "Rejected bottles go to the bin automatically. The shift lead sees each one with its picture.", 15, MUT)]
    return svg("".join(b))


# ---------------------------------------------------------------- 4 connected machines: MPM Gateway hub (full scene)
def connect_svg() -> str:
    """Whole-scene picture (1960 x 1260): the MPM Gateway device in the middle, everything it connects around it,
    and the MyOrbix dashboard on top (after the MPM Gateway product picture)."""
    ink, mute, ln, gd, lime = "#1E2329", "#5F6672", "#D9DED3", "#56761A", "#8BAB2A"
    b = ['<defs>'
         '<filter id="sh" x="-20%" y="-20%" width="140%" height="170%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#1E2A0A" flood-opacity=".18"/></filter>'
         '<filter id="gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>'
         '<linearGradient id="gtop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#EEF0F2"/><stop offset=".55" stop-color="#C9CDD3"/><stop offset="1" stop-color="#A9AEB6"/></linearGradient>'
         '<linearGradient id="gl1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B8BCC3"/><stop offset="1" stop-color="#8C9199"/></linearGradient>'
         '<linearGradient id="gr1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9DA2AA"/><stop offset="1" stop-color="#737881"/></linearGradient>'
         '</defs>']
    # ---- device (isometric box)
    cx, cy, a, c, d = 980, 700, 270, 128, 92            # centre of top face, half-width, half-height, depth
    T, R, B, L = (cx, cy - c), (cx + a, cy), (cx, cy + c), (cx - a, cy)
    pt = lambda *ps: " ".join(f"{x},{y}" for x, y in ps)
    # data lines first (under the device)
    nodes = [  # x, y (card centre), title, sub, icon, anchor on device
        (245, 330, "Sensors", "Data acquisition · 4–20 mA", "sensor", (cx - 150, cy - 70)),
        (245, 600, "Touch panel", "Visualization · HMI", "touch", (cx - 230, cy + 10)),
        (245, 870, "Control system", "Interlocks · drives", "ctrl", (cx - 170, cy + 120)),
        (700, 1120, "Cameras", "Video analytics", "cam", (cx - 60, cy + 175)),
        (1260, 1120, "Energy meters", "Energy analytics · RS485", "bolt", (cx + 80, cy + 170)),
        (1715, 870, "Edge AI", "Edge computing at the plant", "ai", (cx + 180, cy + 110)),
        (1715, 600, "PLC / SCADA / DCS", "OPC UA · Modbus · S7", "plc", (cx + 240, cy + 10)),
        (1715, 330, "Storage", "MicroSD · eMMC · SSD", "disk", (cx + 150, cy - 70)),
    ]
    cw, ch = 410, 118
    for k, (x, y, *_r, (ax, ay)) in enumerate(nodes):
        ex = x + (cw / 2 if x < cx else -cw / 2) if abs(x - cx) > 200 else x
        ey = y if abs(x - cx) > 200 else y - ch / 2
        mx, my = (ex + ax) / 2, (ey + ay) / 2
        dpath = f"M{ex:.0f} {ey:.0f} Q {ax if abs(x - cx) > 200 else ex:.0f} {ey if abs(x - cx) > 200 else ay:.0f} {ax:.0f} {ay:.0f}"
        b.append(f'<path d="{dpath}" fill="none" stroke="#fff" stroke-width="13" stroke-opacity=".9" stroke-linecap="round"/>')
        b.append(f'<path id="p{k}" d="{dpath}" fill="none" stroke="{gd}" stroke-width="5" stroke-linecap="round"/>')
        b.append(f'<circle cx="{ax:.0f}" cy="{ay:.0f}" r="8" fill="{gd}" stroke="#fff" stroke-width="4"/>')
        b.append(f'<circle cx="{ex:.0f}" cy="{ey:.0f}" r="9" fill="#fff" stroke="{gd}" stroke-width="5"/>')
        for m in range(2):
            b.append(f'<circle r="9" fill="{lime}" stroke="#fff" stroke-width="3"><animateMotion dur="{2.4 + k * .17:.2f}s" begin="-{m * 1.2 + .05:.2f}s" repeatCount="indefinite"><mpath href="#p{k}"/></animateMotion></circle>')
    # up-link: gateway -> MyOrbix dashboard (data flows up)
    b.append(f'<path d="M{cx} {cy - 120} L{cx} 418" fill="none" stroke="#fff" stroke-width="15" stroke-opacity=".9" stroke-linecap="round"/>')
    b.append(f'<path id="pu" d="M{cx} {cy - 120} L{cx} 418" fill="none" stroke="{gd}" stroke-width="6" stroke-linecap="round"/>')
    b.append(f'<path d="M{cx - 16} 430 L{cx} 410 L{cx + 16} 430" fill="none" stroke="{gd}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>')
    for m in range(3):
        b.append(f'<circle r="10" fill="{lime}" stroke="#fff" stroke-width="3"><animateMotion dur="1.6s" begin="-{m * .53:.2f}s" repeatCount="indefinite"><mpath href="#pu"/></animateMotion></circle>')
    b.append(f'<g transform="translate({cx + 26},432)"><rect width="236" height="54" rx="27" fill="#fff" stroke="{ln}"/>'
             + t(22, 35, "Sent to Dashboard", 23, gd, 700) + '</g>')
    # the real MPM Gateway (from the product picture)
    gw = gateway_cutout()
    gwW = 560
    gwH = gwW * gw.shape[0] / gw.shape[1]
    b.append(f'<ellipse cx="{cx}" cy="{cy + 150}" rx="330" ry="60" fill="#1E2A0A" opacity=".20" filter="url(#gl)"/>')
    b.append(f'<image href="{png_uri(gw)}" x="{cx - gwW / 2:.0f}" y="{cy - gwH / 2 + 30:.0f}" width="{gwW}" height="{gwH:.0f}"/>')
    # ---- monitor on top: bezel + stand only; landing.html lays the real MyOrbix screen over it (.pmini)
    mx0, my0, mw, mh = 700, 30, 560, 326               # screen inside: x 712..1248, y 42..344
    b.append(f'<g filter="url(#sh)"><rect x="{mx0}" y="{my0}" width="{mw}" height="{mh}" rx="14" fill="#14171B"/></g>')
    b.append(f'<rect x="{mx0 + mw / 2 - 22}" y="{my0 + mh}" width="44" height="40" fill="#8C9199"/>'
             f'<rect x="{mx0 + mw / 2 - 100}" y="{my0 + mh + 36}" width="200" height="14" rx="7" fill="#A3A8B0"/>')
    # ---- connection cards
    ic = {"sensor": '<circle cx="12" cy="13" r="9"/><path d="M12 13l5-4"/><path d="M6 19h12"/>',
          "touch": '<rect x="2" y="2" width="20" height="15" rx="2"/><path d="M11 21v-6a1.5 1.5 0 0 1 3 0v3h3a2 2 0 0 1 2 2v1"/>',
          "ctrl": '<path d="M5 3v18M12 3v18M19 3v18"/><rect x="2.5" y="6" width="5" height="4" rx="1"/><rect x="9.5" y="13" width="5" height="4" rx="1"/><rect x="16.5" y="8" width="5" height="4" rx="1"/>',
          "cam": '<path d="M3 7l13-4 2 6-13 4z"/><path d="M8 12l1 4H4M18 7l4-1"/>',
          "bolt": '<rect x="3" y="2" width="18" height="20" rx="2"/><path d="M13 6l-4 6h5l-3 6"/>',
          "ai": '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/><path d="M10 12h4"/>',
          "plc": '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 8v8M10 8v8M14 10h4M14 14h4"/>',
          "disk": '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/>'}
    for x, y, title, sub, k, _a in nodes:
        x0, y0 = x - cw / 2, y - ch / 2
        b.append(f'<g filter="url(#sh)"><rect x="{x0:.0f}" y="{y0:.0f}" width="{cw}" height="{ch}" rx="18" fill="#fff" stroke="{ln}"/></g>')
        b.append(f'<rect x="{x0 + 20:.0f}" y="{y0 + 28:.0f}" width="62" height="62" rx="16" fill="{gd}" fill-opacity=".12"/>')
        b.append(f'<g transform="translate({x0 + 33:.0f},{y0 + 41:.0f}) scale(1.5)" fill="none" stroke="{gd}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{ic[k]}</g>')
        b += [t(x0 + 100, y0 + 54, title, 31, ink, 700), t(x0 + 100, y0 + 88, sub, 21, mute)]
    b.append(t(60, 84, "MPM GATEWAY", 28, gd, 800, extra='letter-spacing="3"'))
    b.append(t(60, 122, "Every signal, one read-only gateway", 23, mute, 600))
    return svg("".join(b), W, H)


# ---------------------------------------------------------------- 5 dynamic dashboard: the real Command Centre
def dash_svg() -> str:
    """The MyOrbix Asset Performance > Command Centre screen, as in the live application (light theme).
    Drawn at 1400x800 with type a little larger than the app, because the slide shows it about 500 px wide."""
    W, H = 1400, 800
    bg, card, ln, ink, mute, faint = "#F4F6F8", "#FFFFFF", "#E4E7EC", "#101828", "#475467", "#98A2B3"
    link, red, lime, navy = "#1D4ED8", "#D92D20", "#7FA626", "#1F2633"
    b = ['<style>.pu{animation:pu 1.6s ease-in-out infinite}@keyframes pu{50%{opacity:.3}}'
         '@media (prefers-reduced-motion:reduce){.pu{animation:none}}</style>',
         f'<rect width="{W}" height="{H}" fill="{bg}"/>']
    # side menu
    sw = 262
    b += [f'<rect width="{sw}" height="{H}" fill="{card}"/><line x1="{sw}" y1="0" x2="{sw}" y2="{H}" stroke="{ln}" stroke-width="1.5"/>',
          f'<path d="M22 50 C 18 30, 44 14, 58 22" fill="none" stroke="{lime}" stroke-width="5" stroke-linecap="round"/>'
          f'<ellipse cx="40" cy="36" rx="20" ry="11" fill="none" stroke="{lime}" stroke-width="4" transform="rotate(-38 40 36)"/>',
          t(70, 45, '<tspan fill="#8A9099">My</tspan><tspan font-weight="800" fill="#2B3139">ORBIX</tspan>', 32, ink),
          t(232, 64, "BY MPM INFOSOFT", 10, mute, 700, "end", 'letter-spacing="2"'),
          f'<line x1="0" y1="82" x2="{sw}" y2="82" stroke="{ln}" stroke-width="1.5"/>']

    def grp(y, label):
        return [f'<rect x="20" y="{y - 17}" width="18" height="18" rx="4" fill="none" stroke="{ink}" stroke-width="2"/>',
                t(52, y, label, 19, ink, 600), f'<path d="M226 {y - 4} l6 -6 l6 6" fill="none" stroke="{mute}" stroke-width="2"/>']
    b += grp(122, "Digital Twin") + [t(58, 162, "Factory View", 17, mute), t(58, 196, "Process View", 17, mute)]
    b.append(f'<line x1="0" y1="220" x2="{sw}" y2="220" stroke="{ln}" stroke-width="1.5"/>')
    b += grp(256, "Asset Performance")
    b += [f'<rect x="16" y="274" width="{sw - 32}" height="42" rx="8" fill="{navy}"/>',
          t(52, 302, "Maintenance", 18, "#fff", 700), f'<path d="M226 292 l6 6 l6 -6" fill="none" stroke="#fff" stroke-width="2"/>',
          f'<rect x="34" y="326" width="{sw - 50}" height="34" rx="6" fill="#F2F4F7"/>',
          f'<circle cx="46" cy="343" r="5" fill="{ink}"/>', t(62, 349, "Command Centre", 17, ink, 600)]
    for i, s in enumerate(("Equipment", "Work Orders", "Maintenance Plan", "Inventory")):
        y = 386 + i * 34
        b += [f'<circle cx="46" cy="{y - 6}" r="4.5" fill="#fff" stroke="{faint}" stroke-width="1.5"/>', t(62, y, s, 17, mute)]
    b.append(f'<line x1="0" y1="510" x2="{sw}" y2="510" stroke="{ln}" stroke-width="1.5"/>')
    b += grp(546, "Data Management") + [t(58, 586, "Data Integration", 17, mute), t(58, 620, "Master Data", 17, mute)]
    b.append(f'<line x1="0" y1="644" x2="{sw}" y2="644" stroke="{ln}" stroke-width="1.5"/>')
    b += grp(680, "Administration")
    b += [f'<line x1="0" y1="718" x2="{sw}" y2="718" stroke="{ln}" stroke-width="1.5"/>',
          f'<circle cx="44" cy="759" r="22" fill="{navy}"/>', t(44, 766, "RS", 16, "#fff", 700, "middle"),
          t(78, 755, "R. Senthil", 17, ink, 600), t(78, 777, "Maint. Manager", 15, mute)]
    # header bars
    x0 = sw
    b += [f'<rect x="{x0}" y="0" width="{W - x0}" height="64" fill="{card}"/>',
          f'<line x1="{x0}" y1="64" x2="{W}" y2="64" stroke="{ln}" stroke-width="1.5"/>',
          t(x0 + 26, 40, "Asset Performance", 21, ink, 600), t(W - 28, 40, "Good afternoon, R. Senthil", 19, ink, 400, "end"),
          f'<rect x="{x0}" y="64" width="{W - x0}" height="58" fill="{card}"/>',
          f'<line x1="{x0}" y1="122" x2="{W}" y2="122" stroke="{ln}" stroke-width="1.5"/>',
          f'<rect x="{x0 + 26}" y="74" width="420" height="38" rx="4" fill="#fff" stroke="#D0D5DD" stroke-width="1.5"/>',
          f'<circle cx="{x0 + 48}" cy="91" r="7" fill="none" stroke="{faint}" stroke-width="2"/>',
          t(x0 + 66, 99, "Search equipment, work orders, PM plans", 16, faint)]
    cx = 836
    b += [f'<rect x="{cx}" y="77" width="178" height="32" rx="3" fill="#FFF8EB" stroke="#F7C46C" stroke-width="1.5"/>',
          f'<rect x="{cx + 12}" y="89" width="8" height="8" fill="#DC6803"/>', t(cx + 28, 99, "6 on material hold", 16, "#B54708", 600),
          f'<rect x="{cx + 190}" y="77" width="112" height="32" rx="3" fill="#FEF3F2" stroke="#FDA29B" stroke-width="1.5"/>',
          f'<rect x="{cx + 202}" y="89" width="8" height="8" fill="{red}"/>', t(cx + 218, 99, "3 overdue", 16, red, 600),
          t(W - 28, 99, "Tue, 22 Dec, 2026", 16, mute, 400, "end")]
    # title
    L, R = x0 + 26, W - 28
    b += [t(L, 168, "Command Centre", 32, ink, 800), t(L, 196, "Plant 1 · 22-Dec-2026 · R. Senthil, Maint. Manager", 17, mute),
          f'<rect x="{R - 126}" y="140" width="126" height="44" rx="3" fill="#fff" stroke="#D0D5DD" stroke-width="1.5"/>',
          t(R - 63, 168, "Equipment ›", 17, ink, 600, "middle")]
    # five stage tiles
    tiles = (("PLANNED MAINTENANCE", "18", "21 due in 7 days", "", "#5A55E8"),
             ("MATERIAL CHECK", "6", "waiting for parts · ", "6 short", "#E2541C"),
             ("WORK ORDERS", "8", "pending approval", "", "#8B47F0"),
             ("ASSIGNED WORK", "6", "3 in progress · ", "3 late", "#0A77BC"),
             ("CLOSURE", "4", "to review", "", "#079160"))
    gap, ty, th = 12, 214, 122
    tw = (R - L - gap * 4) / 5
    for i, (lab, n, sub, tag, col) in enumerate(tiles):
        x = L + i * (tw + gap)
        b += [f'<rect x="{x:.0f}" y="{ty}" width="{tw:.0f}" height="{th}" fill="{col}"/>',
              f'<rect x="{x + tw - 34:.0f}" y="{ty + 10}" width="24" height="24" fill="#fff" fill-opacity=".22"/>',
              t(f"{x + 14:.0f}", ty + 50, lab, 12, "#fff", 700, "start", 'letter-spacing=".6"'),
              t(f"{x + 14:.0f}", ty + 92, n, 38, "#fff", 800)]
        sub_t = f'{sub}<tspan font-weight="700">{tag}</tspan>' if tag else sub
        if tag:
            tx = x + 14 + len(sub) * 6.05
            b.append(f'<rect x="{tx - 4:.0f}" y="{ty + 97}" width="{len(tag) * 7.9 + 8:.0f}" height="21" fill="#000" fill-opacity=".22"/>')
        b.append(t(f"{x + 14:.0f}", ty + 112, sub_t, 15, "#fff"))
    # today's maintenance plan
    px, pw, py = L, 744, 354
    b += [f'<rect x="{px}" y="{py}" width="{pw}" height="{H - py}" fill="{card}"/>',
          t(px + 20, py + 40, "Today's maintenance plan", 20, ink, 600)]
    cx = px + pw - 20
    for lab in ("5 h downtime", "13 h work", "3 technicians", "4 jobs")[::1]:
        w = len(lab) * 8.4 + 22
        cx -= w
        b += [f'<rect x="{cx:.0f}" y="{py + 16}" width="{w:.0f}" height="34" fill="#fff" stroke="{ln}" stroke-width="1.5"/>',
              t(f"{cx + w / 2:.0f}", py + 39, lab, 15, mute, 400, "middle")]
        cx -= 8
    cols = (px + 20, px + 290, px + 540, px + 640)
    b += [f'<rect x="{px}" y="{py + 62}" width="{pw}" height="46" fill="#F2F4F7"/>']
    for c, h in zip(cols, ("Equipment", "Work", "Technician", "Status")):
        b.append(t(c, py + 91, h, 16, ink, 700))
    rows = (("Polygon sieve", "PS-1", "Mesh inspection", "WO-2026-0107", "Inspection", "K. Ravi", "Overdue 4 d"),
            ("Cooler drum", "CD-1", "Lifter and seal inspection", "WO-2026-0106", "Inspection", "M. Suresh", "Overdue 2 d"),
            ("Shakeout 1", "SO-1", "Spring and bearing check", "WO-2026-0105", "Preventive", "S. Prakash", "Overdue 1 d"),
            ("Pouring unit 1", "POUR-1", "Tilting cylinder seal check", "WO-2026-0116", "Corrective", "S. Prakash", ""))
    for i, (eq, tag, work, wo, kind, tech, od) in enumerate(rows):
        y = py + 108 + i * 82
        b += [f'<line x1="{px}" y1="{y + 82}" x2="{px + pw}" y2="{y + 82}" stroke="{ln}" stroke-width="1.5"/>',
              f'<rect x="{cols[0]}" y="{y + 17}" width="48" height="48" rx="3" fill="#fff" stroke="{ln}" stroke-width="1.5"/>',
              f'<rect x="{cols[0] + 9}" y="{y + 35}" width="30" height="12" rx="2" fill="#7B8494"/>'
              f'<circle cx="{cols[0] + 15}" cy="{y + 51}" r="3.5" fill="#4B5361"/><circle cx="{cols[0] + 33}" cy="{y + 51}" r="3.5" fill="#4B5361"/>'
              f'<rect x="{cols[0] + 13}" y="{y + 28}" width="12" height="7" fill="#A4ACB9"/>',
              t(cols[0] + 62, y + 42, eq, 18, ink, 600), t(cols[0] + 62, y + 66, tag, 15, mute),
              t(cols[1], y + 42, work, 18, ink, 600),
              t(cols[1], y + 66, f'<tspan fill="{link}" font-weight="600">{wo}</tspan> · {kind}', 15, mute),
              t(cols[2], y + 52, tech, 17, mute),
              t(cols[3], y + 42 if od else y + 52, "In progress" if od else "Assigned", 17, link, 600), t(cols[3], y + 66, od, 16, red)]
    # decisions needed today
    dx, dw = px + pw + 18, R - (px + pw + 18)
    b += [f'<rect x="{dx}" y="{py}" width="{dw}" height="{H - py}" fill="{card}"/>',
          t(dx + 20, py + 40, "Decisions needed today", 20, ink, 600),
          f'<rect x="{dx + 252}" y="{py + 20}" width="34" height="26" fill="#4F46E5"/>', t(dx + 269, py + 39, "20", 15, "#fff", 700, "middle"),
          f'<line x1="{dx}" y1="{py + 62}" x2="{dx + dw}" y2="{py + 62}" stroke="{ln}" stroke-width="1.5"/>']
    dec = (("8 work orders", "to approve and assign", "Approve ›", "#FDEAD7", "#E2541C"),
           ("4 finished jobs", "to review and close", "Close ›", "#DCFAE6", "#079160"),
           ("7 parts short", "for 6 work orders", "Follow up ›", "#E0EAFF", "#4F46E5"))
    for i, (h, s, a, tint, ic) in enumerate(dec):
        y = py + 62 + i * 124
        b += [f'<rect x="{dx + 20}" y="{y + 30}" width="36" height="36" rx="4" fill="{tint}"/>',
              f'<rect x="{dx + 30}" y="{y + 39}" width="16" height="19" rx="2" fill="none" stroke="{ic}" stroke-width="2.4"/>',
              t(dx + 72, y + 44, h, 18, ink, 600), t(dx + 72, y + 70, s, 16, mute), t(dx + 72, y + 94, "Maint. Manager", 14, mute),
              t(dx + dw - 18, y + 94, a, 17, link, 600, "end")]
        if i < 2:
            b.append(f'<line x1="{dx + 18}" y1="{y + 124}" x2="{dx + dw - 18}" y2="{y + 124}" stroke="{ln}" stroke-width="1.5"/>')
    return svg("".join(b), W, H)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, photo, focus in (("cement", "photo-hall.jpg", (.5, .4)), ("food", "photo-boxes.jpg", (.5, .5)),
                               ("chemicals", "photo-pipes.jpg", (.5, .5)), ("power", "photo-engine.jpg", (.5, .55))):
        hazy_background(name, photo, focus)
    light_base()
    for fname, fn in (("slide-maint-tab.svg", maint_tablet_svg), ("slide-cctv.svg", cctv_wall_svg),
                      ("slide-maint.svg", maintenance_svg), ("slide-vision.svg", vision_svg),
                      ("slide-connect.svg", connect_svg), ("slide-dash.svg", dash_svg)):
        (OUT / fname).write_text(fn(), encoding="utf-8")
        print(fname, (OUT / fname).stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
