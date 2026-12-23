"""Light hero scene for the landing page, from the dark preview render (22 Dec 2026).

Source: New folder/version-2/assets/img/hero-l-plate.webp (2720 x 1380, the dark desk render used by
landing-preview.html). Outputs in app/assets/landing/:
  hero-scene.webp   the whole scene (CROP), made light: the factory hall becomes a pale, hazy hall; the
                    laptop body becomes white / silver; the green ribbon keeps its colour and both side
                    loops. Edges fade to transparent so the page's dotted white background shows through.
  hero-ribbon.webp  the part of the ribbon over the laptop display, with a smooth edge and the bright
                    streak of the render removed. landing.html puts the live loop screen (hero-screen.svg)
                    between the scene and this layer.
The three reading cards baked into the render are covered by HTML cards (CARDS, printed as CSS percents).
Run: python tools/make_hero_laptop.py
"""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT.parent.parent / "New folder" / "version-2" / "assets" / "img" / "hero-l-plate.webp"
OUT_DIR = ROOT / "app" / "assets" / "landing"

CROP = (760, 40, 2720, 1300)             # x0, y0, x1, y1 of the scene inside the plate
DISPLAY = (1239, 310, 2326, 998)         # laptop display
LID = (1215, 284, 2350, 1042)            # lid outer box
LID_RADIUS = 34
AXIS = 1782                              # base symmetry axis
_R = [(2345, 1040), (2484, 1166), (2489, 1173), (2488, 1180), (2481, 1188), (2470, 1193)]
BASE_OUTLINE = _R + [(2 * AXIS - x, y) for x, y in reversed(_R)]
CARDS = {"k1": (975, 738, 1193, 896), "k2": (2372, 422, 2592, 582), "k3": (2372, 745, 2592, 904)}
STREAK = (1700, 560, 1860, 668)          # box of the bright streak across the ribbon (render artefact)
SCREEN_BG = np.array([30.0, 24.0, 21.0])  # dark screen colour behind the ribbon glow (B, G, R)
PAGE = np.array([248.0, 250.0, 250.0])    # page white (B, G, R)


def lid_mask(h: int, w: int) -> np.ndarray:
    m = np.zeros((h, w), np.uint8)
    x0, y0, x1, y1 = LID
    r = LID_RADIUS
    cv2.rectangle(m, (x0 + r, y0), (x1 - r, y1), 255, -1)
    cv2.rectangle(m, (x0, y0 + r), (x1, y1), 255, -1)
    for cx, cy in ((x0 + r, y0 + r), (x1 - r, y0 + r)):
        cv2.circle(m, (cx, cy), r, 255, -1, cv2.LINE_AA)
    return m


def base_mask(h: int, w: int) -> np.ndarray:
    m = np.zeros((h, w), np.uint8)
    cv2.fillPoly(m, [np.array(BASE_OUTLINE, np.int32)], 255, cv2.LINE_AA)
    return m


def green_excess(img: np.ndarray) -> np.ndarray:
    b, g, r = (img[..., i].astype(np.float32) for i in range(3))
    return cv2.GaussianBlur(np.clip(g - np.maximum(r, b), 0, 255), (0, 0), 1.2)


# Ribbon centreline in plate pixels, traced by hand on the render and refined on its lime edge lines:
# (x, y, half width, behind the lid?). It starts where the left loop goes behind the lid, runs down round
# the left loop, up the main diagonal (in front of the laptop) and round the right loop back behind the lid.
RIBBON_PATH = [
    (1228, 624, 17, 1), (1193, 647, 18, 1), (1155, 674, 19, 1), (1120, 708, 20, 1), (1093, 752, 21, 1),
    (1076, 805, 22, 1), (1068, 858, 24, 1), (1072, 907, 29, 0), (1096, 949, 34, 0), (1137, 980, 40, 0),
    (1187, 999, 44, 0), (1250, 1007, 45, 0), (1310, 1004, 45, 0), (1380, 988, 45, 0),
    (1449, 950, 41, 0), (1513, 907, 41, 0), (1574, 856, 41, 0), (1632, 798, 40, 0), (1686, 735, 40, 0),
    (1737, 669, 41, 0), (1785, 604, 41, 0), (1831, 541, 40, 0), (1875, 480, 40, 0), (1920, 419, 40, 0),
    (1970, 359, 40, 0), (2027, 299, 41, 0), (2086, 240, 43, 0), (2155, 199, 43, 0), (2228, 180, 40, 0),
    (2300, 179, 38, 0), (2367, 192, 37, 0), (2425, 225, 34, 0), (2471, 279, 31, 0), (2500, 342, 29, 0),
    (2517, 408, 28, 0), (2521, 475, 27, 0), (2512, 542, 26, 1), (2483, 608, 25, 1), (2425, 667, 24, 1),
    (2358, 717, 23, 1), (2320, 740, 22, 1),
]


def lime_edges(img: np.ndarray) -> np.ndarray:
    """The ribbon's thin bright lime edge lines (and its lettering)."""
    f = img.astype(np.float32)
    b, g, r = f[..., 0], f[..., 1], f[..., 2]
    return ((b + g + r) / 3 > 100) & (g - b > 35) & (g > r + 5)


def ribbon_band(img: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Front and behind-the-lid parts of the ribbon as 0/255 masks, edges on the lime lines."""
    from scipy.interpolate import splprep, splev
    from scipy.ndimage import gaussian_filter1d

    pts = np.array(RIBBON_PATH, np.float64)
    tck, _ = splprep(pts[:, :2].T, s=len(pts) * 8)
    u = np.linspace(0, 1, 1600)
    x, y = splev(u, tck)
    dx, dy = splev(u, tck, der=1)
    ln = np.hypot(dx, dy)
    nx, ny = -dy / ln, dx / ln
    knots = np.linspace(0, 1, len(pts))
    half = np.interp(u, knots, pts[:, 2])
    behind = np.interp(u, knots, pts[:, 3]) > 0.5

    # refine each side on the lime edge line when it is found close to the expected width
    edge = lime_edges(img)
    h, w = edge.shape
    lo, hi = half.copy(), half.copy()
    t = np.arange(0, 60)
    for i in np.where((x > 1300) & (x < 2300))[0]:        # main diagonal only: loops use the traced width
        for sign, side in ((-1, lo), (1, hi)):
            xs = np.clip((x[i] + sign * nx[i] * t).astype(int), 0, w - 1)
            ys = np.clip((y[i] + sign * ny[i] * t).astype(int), 0, h - 1)
            hit = np.where(edge[ys, xs])[0]
            near = hit[np.abs(hit - half[i]) < 7]
            if len(near):
                side[i] = near.max() + 3
    lo, hi = gaussian_filter1d(lo, 6), gaussian_filter1d(hi, 6)

    front = np.zeros((h, w), np.uint8)
    back = np.zeros((h, w), np.uint8)
    left = np.stack([x - nx * lo, y - ny * lo], 1)
    right = np.stack([x + nx * hi, y + ny * hi], 1)
    for i in range(len(u) - 1):
        quad = np.array([left[i], left[i + 1], right[i + 1], right[i]]) * 4
        cv2.fillConvexPoly(back if behind[i] else front, quad.astype(np.int32), 255, cv2.LINE_AA, 2)
    return front, back


def ribbon_masks(img: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Solid ribbon (0..1, behind-the-lid parts cut by the lid) and its glow (0..1)."""
    front, back = ribbon_band(img)
    h, w = front.shape
    back = cv2.bitwise_and(back, cv2.bitwise_not(lid_mask(h, w)))
    band = cv2.max(front, back)
    solid = cv2.GaussianBlur(band, (0, 0), 0.9).astype(np.float32) / 255
    gx = green_excess(img)
    near = cv2.dilate(band, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (71, 71))).astype(np.float32) / 255
    glow = np.clip((gx - 4) / 40, 0, 1) * cv2.GaussianBlur(near, (0, 0), 10) * (1 - solid)
    return solid, glow


def remove_streak(img: np.ndarray, solid: np.ndarray) -> np.ndarray:
    """Paint out the thin bright streak inside the ribbon at STREAK (keep the ribbon's own edges)."""
    x0, y0, x1, y1 = STREAK
    out = img.copy()
    roi = img[y0:y1, x0:x1]
    lum = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY).astype(np.float32)
    inner = cv2.erode((solid[y0:y1, x0:x1] > 0.5).astype(np.uint8), np.ones((25, 25), np.uint8))
    local = cv2.medianBlur(lum.astype(np.uint8), 15).astype(np.float32)
    streak = ((lum - local) > 18) & (inner > 0)
    streak = cv2.dilate(streak.astype(np.uint8) * 255, np.ones((5, 5), np.uint8))
    out[y0:y1, x0:x1] = cv2.inpaint(roi, streak, 6, cv2.INPAINT_TELEA)
    return out


def lab_remap(img: np.ndarray, l_add: float, l_mul: float, chroma: np.ndarray | float,
              cool: float = 0.0) -> np.ndarray:
    """Remap lightness, scale colour, and optionally push towards a cool blue-grey (cool = Lab b shift)."""
    lab = cv2.cvtColor(img.astype(np.float32) / 255, cv2.COLOR_BGR2LAB)
    lab[..., 0] = np.clip(l_add + l_mul * lab[..., 0], 0, 100)
    lab[..., 1] *= chroma
    lab[..., 2] = lab[..., 2] * chroma - cool
    return np.clip(cv2.cvtColor(lab, cv2.COLOR_LAB2BGR) * 255, 0, 255)


def edge_alpha(w: int, h: int) -> np.ndarray:
    """Fade the scene into the page: left, top, right and bottom edges."""
    x = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    ramp = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1)
    f = ramp(x, 0.0, 0.24) * ramp(1 - x, 0.0, 0.06) * ramp(y, 0.0, 0.14) * ramp(1 - y, 0.0, 0.12)
    return f * f * (3 - 2 * f)


def build_scene(img: np.ndarray, solid: np.ndarray, glow: np.ndarray) -> np.ndarray:
    h, w = img.shape[:2]
    lid = lid_mask(h, w).astype(np.float32) / 255
    base = base_mask(h, w).astype(np.float32) / 255
    disp = np.zeros((h, w), np.float32)
    x0, y0, x1, y1 = DISPLAY
    disp[y0:y1, x0:x1] = 1

    # hall: pale and hazy, ribbon glow keeps some green
    hall = lab_remap(cv2.GaussianBlur(img, (0, 0), 0.8), 42, 1.05, 0.5 + 0.5 * glow)
    # laptop: cool aluminium (mid-tone so it stands off the white page), darker keys for contrast
    frame = lab_remap(img, 62, 0.42, 0.1, cool=4)
    deck = lab_remap(img, 40, 0.78, 0.12, cool=4)

    out = hall
    for layer, m in ((deck, base), (frame, lid * (1 - disp))):
        out = out * (1 - m[..., None]) + layer * m[..., None]
    out = out * (1 - solid[..., None]) + img.astype(np.float32) * solid[..., None]

    cx0, cy0, cx1, cy1 = CROP
    rgb = out[cy0:cy1, cx0:cx1]
    a = edge_alpha(cx1 - cx0, cy1 - cy0)
    rgb = rgb * a[..., None] + PAGE * (1 - a[..., None])     # fade colour too, so edges never look grey
    return np.dstack([rgb, np.clip(a * 1.15, 0, 1) * 255]).astype(np.uint8)


def build_ribbon_layer(img: np.ndarray, solid: np.ndarray, glow: np.ndarray) -> np.ndarray:
    x0, y0, x1, y1 = DISPLAY
    col = img[y0:y1, x0:x1].astype(np.float32)
    s = solid[y0:y1, x0:x1]
    close = cv2.GaussianBlur(cv2.dilate((s > 0.5).astype(np.uint8), np.ones((31, 31), np.uint8)).astype(np.float32), (0, 0), 6)
    g = glow[y0:y1, x0:x1] * 0.6 * close
    a = np.maximum(s, g)
    soft = (s < 0.99) & (a > 0.02)
    unbl = np.clip((col - (1 - a[..., None]) * SCREEN_BG) / np.maximum(a, 0.02)[..., None], 0, 255)
    col[soft] = unbl[soft]
    return np.dstack([col, a * 255]).astype(np.uint8)


def main() -> None:
    img = cv2.imread(str(SRC), cv2.IMREAD_COLOR)
    if img is None:
        raise SystemExit(f"cannot read {SRC}")
    solid, glow = ribbon_masks(img)
    img = remove_streak(img, solid)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(OUT_DIR / "hero-scene.webp"), build_scene(img, solid, glow), [cv2.IMWRITE_WEBP_QUALITY, 88])
    cv2.imwrite(str(OUT_DIR / "hero-ribbon.webp"), build_ribbon_layer(img, solid, glow), [cv2.IMWRITE_WEBP_QUALITY, 92])

    x0, y0, x1, y1 = CROP
    cw, ch = x1 - x0, y1 - y0
    pct = lambda b: tuple(round(v, 3) for v in ((b[0] - x0) / cw * 100, (b[1] - y0) / ch * 100,
                                                (b[2] - b[0]) / cw * 100, (b[3] - b[1]) / ch * 100))
    print("scene", cw, ch)
    print("display left/top/width/height %", pct(DISPLAY))
    for k, b in CARDS.items():
        l, t, wd, ht = pct(b)
        print(k, "centre %", round(l + wd / 2, 2), round(t + ht / 2, 2), "size %", wd, ht)


if __name__ == "__main__":
    main()
