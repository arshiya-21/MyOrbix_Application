"""One continuous process line per industry: every stage machine on one shared floor, joined by belts, chutes and pipes
with the material moving between them, rendered as one wide looping strip for the landing page.

Run (from ORBIX):
  tools/blender/blender-4.5.18-windows-x64/blender.exe -b -P versions/version-1/tools/blender/machines.py -- line=cement [frames=12] [samples=32]
Writes tools/render-line/<slug>/0001.png ... ; pack.py turns it into app/assets/landing/m3d/line-<slug>.webp.

Stage i is centred at (i + 0.5) * PITCH along X and the frame is exactly n * PITCH wide, so the page can line the strip up
with its equal-width stage columns (names above, readings below).
"""
import math
import os

import bpy
import mathutils

import machines as MC
import stages as ST

LINES = {
    # stage keys in the order the page shows them, and how material leaves each stage for the next
    'cement': {
        'keys': ['crusher', 'vrm', 'blendSilo', 'cyclone', 'kiln', 'cooler', 'mill', 'cementLab', 'packer'],
        'links': ['belt:rock', 'belt:meal', 'pipe', 'chute', 'hot', 'belt:clinker', 'pipe-high', 'pipe-high'],
    },
}
TURN = math.radians(-26)          # each machine keeps the 3/4 view the single renders have
GAP = 0.7                         # clear floor between neighbouring machines
PITCH = 9.5                      # floor length per stage; each machine is scaled to fill it (big ones shrink, small ones grow up to MAX_UP)
MAX_UP = 1.5
WIDTH_PX = 2700


def _meshes(objs):
    out = []
    for o in objs:
        if o.type in ('MESH', 'CURVE') and not getattr(o, 'is_shadow_catcher', False):
            out.append(o)
        out.extend(_meshes(o.children))
    return out


def _extent(objs, axis=0):
    """min and max world coordinate of the parts on one axis, over the first and middle frame"""
    sc = bpy.context.scene; lo, hi = 1e9, -1e9
    for f in (1, MC.FRAMES // 2 + 1):
        sc.frame_set(f); dg = bpy.context.evaluated_depsgraph_get()
        for o in _meshes(objs):
            ev = o.evaluated_get(dg)
            for c in ev.bound_box:
                v = (ev.matrix_world @ mathutils.Vector(c))[axis]; lo = min(lo, v); hi = max(hi, v)
    sc.frame_set(1)
    return lo, hi


def _build_machine(key):
    """build one stage machine (without its own floor pad), detail it and return its root empty, turned for the 3/4 view"""
    before = set(bpy.context.scene.objects)
    MC.M[key]()
    MC.detail_pass()
    new = [o for o in bpy.context.scene.objects if o not in before and o.parent is None]
    x0, x1 = _extent(new, 0); y0, y1 = _extent(new, 1)
    root = MC.group(*new, pivot=((x0 + x1) / 2, (y0 + y1) / 2, 0))
    root.rotation_euler[2] = TURN
    return root


def _camera_level():
    """look straight along -Y at the same 32 degree downward angle, so the line runs level across the frame"""
    sc = bpy.context.scene; co = sc.camera; el = math.radians(58); d = 60
    co.location = (0, -d * math.sin(el), d * math.cos(el) + 2.6); co.rotation_euler = (el, 0, 0)


def _link(kind, a, b):
    """join stage edges a (right side of one machine) and b (left side of the next) along X"""
    rawmeal = MC.mat('rawmeal', MC.srgb('#B9AE98'), 0.0, 0.9)
    if kind.startswith('belt'):
        load = {'rock': MC.ROCK(), 'meal': rawmeal, 'clinker': MC.CLINK()}[kind.split(':')[1]]
        ST.incline(a - 0.6, 0.9, b + 0.6, 1.5, y=-0.4, w=0.8, load=load)
    elif kind == 'chute':                                     # preheater bottom cyclone down into the kiln inlet
        MC.rod((a - 0.8, 0, 2.6), (b + 0.8, 0, 1.9), 0.35, MC.STEEL())
    elif kind == 'hot':                                       # kiln discharge: glowing clinker falls into the cooler
        MC.rod((a - 0.6, 0, 1.6), (b + 0.6, 0, 1.2), 0.42, MC.mat('refractory', MC.srgb('#8A4B32'), 0.2, 0.8))
        for i in range(4):
            s = MC.sphere(a - 0.4 + (b - a + 0.8) * i / 4, -0.1, 1.5 - 0.1 * i, 0.16, MC.HOT())
            MC.wave(s, 'location', 2, 1.5 - 0.1 * i, 1.2 - 0.1 * i, i * 0.25)
    else:                                                     # pneumatic transport pipe on a rack (raw meal, cement)
        h = 4.6 if kind == 'pipe-high' else 3.4
        m = MC.mat('pipegrey', MC.srgb('#9AA2A8'), 0.8, 0.35)
        pts = [(a - 0.6, 0.9, 1.2), (a - 0.6, 0.9, h), (b + 0.6, 0.9, h), (b + 0.6, 0.9, 1.6)]
        for p, q in zip(pts, pts[1:]):
            MC.rod(p, q, 0.16, m)
        for x in (a - 0.6, b + 0.6):
            MC.cyl(x, 1.3, 0.15, 0.06, h, MC.DARK(), verts=8, bevel=0)


def _frame(n, pitch):
    """camera exactly n*pitch wide; height fits everything; returns the pixel height for WIDTH_PX"""
    sc = bpy.context.scene; cam = sc.camera; inv = cam.matrix_world.inverted(); ys = []
    for f in (1, MC.FRAMES // 2 + 1):
        sc.frame_set(f); dg = bpy.context.evaluated_depsgraph_get()
        for o in sc.objects:
            if o.type not in ('MESH', 'CURVE') or getattr(o, 'is_shadow_catcher', False):
                continue
            ev = o.evaluated_get(dg)
            for c in ev.bound_box:
                ys.append((inv @ (ev.matrix_world @ mathutils.Vector(c))).y)
    sc.frame_set(1)
    w = n * pitch; h = (max(ys) - min(ys)) * 1.06
    cam.data.sensor_fit = 'HORIZONTAL'; cam.data.ortho_scale = w
    cam.data.shift_x = (w / 2) / w; cam.data.shift_y = (max(ys) + min(ys)) / 2 / w
    px = int(round(WIDTH_PX * h / w / 2)) * 2
    sc.render.resolution_x, sc.render.resolution_y = WIDTH_PX, px
    return px


def render_line(slug):
    spec = LINES[slug]; keys = spec['keys']; n = len(keys)
    MC.reset(); _camera_level()
    floor = MC.pad; MC.pad = ST.pad = lambda *a, **k: None     # one shared floor instead of a pad per machine
    try:
        roots = [_build_machine(k) for k in keys]
    finally:
        MC.pad = ST.pad = floor
    pitch = PITCH
    for r in roots:
        lo, hi = _extent([r], 0); k = min(MAX_UP, (pitch - GAP) / (hi - lo)); r.scale = (k, k, k)
    bpy.context.view_layer.update()
    widths = [(_extent([r], 0)) for r in roots]
    edges = []
    for i, (r, (lo, hi)) in enumerate(zip(roots, widths)):
        dx = (i + 0.5) * pitch - (lo + hi) / 2; r.location.x += dx; edges.append((lo + dx, hi + dx))
    floor(n * pitch + 1.0, 8.5, x=n * pitch / 2)
    for kind, (_, a), (b, _) in zip(spec['links'], edges, edges[1:]):
        _link(kind, a, b)
    for o in bpy.context.scene.objects:
        if getattr(o, 'is_shadow_catcher', False):
            o.scale = (4, 1, 1); o.location.x = n * pitch / 2
    px = _frame(n, pitch)
    base = MC.ARGS.get('out') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '..', 'tools', 'render-line')
    d = os.path.join(base, slug)
    os.makedirs(d, exist_ok=True)
    bpy.context.scene.render.filepath = os.path.join(d, '')
    print(f'LINE {slug}: pitch {pitch:.2f}, {WIDTH_PX}x{px}')
    bpy.ops.render.render(animation=True)
