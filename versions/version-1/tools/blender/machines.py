"""Build and render the industry-line machines as short looping animations.

Run (from ORBIX):
  tools/blender/<blender>/blender.exe -b -P versions/version-1/tools/blender/machines.py -- [keys=truck,mixer] [out=DIR] [samples=24]

Each machine is modelled from simple parts with real materials, animated over FRAMES frames as a seamless loop,
and rendered with a transparent background and a floor shadow (Cycles shadow catcher) to OUT/<key>/0001.png ...
pack.py then turns each folder into one animated WebP for the page.
Scene units: 1 unit = 10 px of the 120 x 80 tile. X runs left to right, Y is depth (back is +Y), Z is up, floor at Z 0.
"""
import math
import os
import sys

import bpy
import mathutils

ARGS = dict(a.split('=', 1) for a in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []) if '=' in a)
OUT = ARGS.get('out', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'frames'))
SAMPLES = int(ARGS.get('samples', 24))
FRAMES = int(ARGS.get('frames', 16))
RES = tuple(int(v) for v in ARGS.get('res', '480x320').split('x'))
TAU = math.tau


# ------------------------------------------------------------------ scene
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _M.clear()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA'):
            try:
                pr.compute_device_type = kind; pr.get_devices()
                if any(d.type == kind for d in pr.devices):
                    break
            except TypeError:
                continue
        for d in pr.devices:
            d.use = d.type != 'CPU'
        sc.cycles.device = 'GPU'
    except Exception:
        sc.cycles.device = 'CPU'
    sc.cycles.max_bounces = 6; sc.cycles.use_adaptive_sampling = True
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = RES
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.frame_start, sc.frame_end = 1, FRAMES
    sc.render.fps = 12
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Punchy'; sc.view_settings.exposure = -0.75
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes['Background']; sky = nt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'NISHITA'; sky.sun_disc = False; sky.sun_elevation = math.radians(35); sky.sun_rotation = math.radians(200); sky.air_density = 1.4
    nt.links.new(sky.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 0.2
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = 15.5
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    el, az = math.radians(58), math.radians(26)                      # looking down 32 deg, from front-right
    d = 40; co.location = (d * math.sin(az) * math.sin(el), -d * math.cos(az) * math.sin(el), d * math.cos(el) + 2.6)
    co.rotation_euler = (el, 0, az)
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.6; sun.angle = math.radians(6); sun.color = (1.0, 0.95, 0.88)
    so = bpy.data.objects.new('sun', sun); so.rotation_euler = (math.radians(42), math.radians(-18), math.radians(-30)); sc.collection.objects.link(so)
    fill = bpy.data.lights.new('fill', 'AREA'); fill.energy = 300; fill.size = 12; fill.color = (0.86, 0.92, 1.0)
    fo = bpy.data.objects.new('fill', fill); fo.location = (-10, -12, 10); fo.rotation_euler = (math.radians(55), 0, math.radians(-40)); sc.collection.objects.link(fo)
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0)); bpy.context.object.is_shadow_catcher = True


# ------------------------------------------------------------------ materials
_M = {}


def mat(name, color=(0.8, 0.8, 0.8), metal=0.0, rough=0.5, emit=None, glass=False, alpha=1.0):
    key = (name, color, metal, rough, emit, glass)
    if key in _M:
        return _M[key]
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N = nt.nodes; L = nt.links
    b = N['Principled BSDF']
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if not emit and not glass:
        tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); L.new(tc.outputs['Object'], mp.inputs[0])
        brushed = metal > 0.5
        mp.inputs['Scale'].default_value = (60, 2, 2) if brushed else (9, 9, 9)
        nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.0 if brushed else 2.0; nz.inputs['Detail'].default_value = 8; L.new(mp.outputs[0], nz.inputs[0])
        rr = N.new('ShaderNodeMapRange'); rr.inputs[3].default_value = max(0.02, rough - 0.12); rr.inputs[4].default_value = min(1, rough + 0.14)
        L.new(nz.outputs['Fac'], rr.inputs[0]); L.new(rr.outputs[0], b.inputs['Roughness'])
        ao = N.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 0.35; ao.samples = 8
        dirt = N.new('ShaderNodeMix'); dirt.data_type = 'RGBA'; dirt.blend_type = 'MULTIPLY'
        dirt.inputs['A'].default_value = (*color, 1); dirt.inputs['B'].default_value = (0.22, 0.2, 0.17, 1)
        inv = N.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0; L.new(ao.outputs['AO'], inv.inputs[1])
        k = N.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = 1.0; L.new(inv.outputs[0], k.inputs[0])
        L.new(k.outputs[0], dirt.inputs['Factor'])
        spot = N.new('ShaderNodeMix'); spot.data_type = 'RGBA'; spot.inputs['B'].default_value = tuple(c * 0.86 for c in color) + (1,)
        L.new(dirt.outputs['Result'], spot.inputs['A']); spot.inputs['Factor'].default_value = 0
        nz2 = N.new('ShaderNodeTexNoise'); nz2.inputs['Scale'].default_value = 6; L.new(tc.outputs['Object'], nz2.inputs[0])
        sm = N.new('ShaderNodeMath'); sm.operation = 'MULTIPLY'; sm.inputs[1].default_value = 0.6; L.new(nz2.outputs['Fac'], sm.inputs[0]); L.new(sm.outputs[0], spot.inputs['Factor'])
        bv = N.new('ShaderNodeBevel'); bv.inputs['Radius'].default_value = 0.025; bv.samples = 6
        col = spot.outputs['Result']
        if WEAR and name not in _CLEAN:
            col = _wear(N, L, tc, bv, b, col, painted=metal < 0.5 and rough < 0.7, rusty=name in _RUSTY)
        L.new(col, b.inputs['Base Color'])
        bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.08 if brushed else 0.12; bp.inputs['Distance'].default_value = 0.02
        L.new(nz.outputs['Fac'], bp.inputs['Height']); L.new(bv.outputs['Normal'], bp.inputs['Normal']); L.new(bp.outputs['Normal'], b.inputs['Normal'])
        if 0.15 < metal < 0.5 or name in ('red', 'yellow', 'orange', 'green', 'blue', 'frame', 'white'):
            b.inputs['Coat Weight'].default_value = 0.15; b.inputs['Coat Roughness'].default_value = 0.35
    else:
        b.inputs['Base Color'].default_value = (*color, 1)
    if glass:
        b.inputs['Transmission Weight'].default_value = 1.0; b.inputs['Roughness'].default_value = 0.05
    if emit:
        b.inputs['Emission Color'].default_value = (*emit[0], 1); b.inputs['Emission Strength'].default_value = emit[1]
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
    _M[key] = m
    return m


WEAR = True
_CLEAN = {'stainless', 'glass', 'screen', 'flask', 'milk', 'skin', 'cap', 'labcoat', 'cleanroom', 'chromeroll', 'water'}
_RUSTY = {'dark', 'frame', 'steel', 'yellow', 'red', 'orange', 'green', 'blue', 'casting', 'refractory', 'roof', 'panels', 'trafo', 'arm', 'calframe'}


def _wear(N, L, tc, bv, b, col, painted, rusty):
    """edge wear (paint chipped to bare metal on edges), rust patches, vertical grime streaks"""
    def node(t, **kw):
        n = N.new(t)
        for k, v in kw.items():
            setattr(n, k, v)
        return n
    geo = node('ShaderNodeNewGeometry')
    dot = node('ShaderNodeVectorMath', operation='DOT_PRODUCT'); L.new(bv.outputs['Normal'], dot.inputs[0]); L.new(geo.outputs['Normal'], dot.inputs[1])
    edge = node('ShaderNodeMapRange'); edge.inputs[1].default_value = 0.995; edge.inputs[2].default_value = 0.94; L.new(dot.outputs['Value'], edge.inputs[0])
    brk = node('ShaderNodeTexNoise'); brk.inputs['Scale'].default_value = 18; brk.inputs['Detail'].default_value = 6; L.new(tc.outputs['Object'], brk.inputs[0])
    bm = node('ShaderNodeMapRange'); bm.inputs[1].default_value = 0.42; bm.inputs[2].default_value = 0.6; L.new(brk.outputs['Fac'], bm.inputs[0])
    em = node('ShaderNodeMath', operation='MULTIPLY', use_clamp=True); L.new(edge.outputs[0], em.inputs[0]); L.new(bm.outputs[0], em.inputs[1])
    out = col
    if painted:
        m1 = node('ShaderNodeMix', data_type='RGBA'); m1.inputs['B'].default_value = (0.36, 0.36, 0.35, 1)
        L.new(em.outputs[0], m1.inputs['Factor']); L.new(out, m1.inputs['A']); out = m1.outputs['Result']
        L.new(em.outputs[0], b.inputs['Metallic'])
    if rusty:
        rn = node('ShaderNodeTexNoise'); rn.inputs['Scale'].default_value = 2.2; rn.inputs['Detail'].default_value = 12; rn.inputs['Roughness'].default_value = 0.7
        L.new(tc.outputs['Object'], rn.inputs[0])
        rm = node('ShaderNodeMapRange'); rm.inputs[1].default_value = 0.6; rm.inputs[2].default_value = 0.72; rm.inputs[4].default_value = 0.85; L.new(rn.outputs['Fac'], rm.inputs[0])
        m2 = node('ShaderNodeMix', data_type='RGBA'); m2.inputs['B'].default_value = (0.2, 0.075, 0.03, 1)
        L.new(rm.outputs[0], m2.inputs['Factor']); L.new(out, m2.inputs['A']); out = m2.outputs['Result']
    mp = node('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.6, 1.6, 0.3); L.new(tc.outputs['Object'], mp.inputs[0])
    sn = node('ShaderNodeTexNoise'); sn.inputs['Scale'].default_value = 3; sn.inputs['Detail'].default_value = 4; L.new(mp.outputs[0], sn.inputs[0])
    sr = node('ShaderNodeMapRange'); sr.inputs[1].default_value = 0.45; sr.inputs[2].default_value = 0.75; sr.inputs[4].default_value = 0.3; L.new(sn.outputs['Fac'], sr.inputs[0])
    m3 = node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); m3.inputs['B'].default_value = (0.42, 0.38, 0.33, 1)
    L.new(sr.outputs[0], m3.inputs['Factor']); L.new(out, m3.inputs['A'])
    return m3.outputs['Result']


def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


STEEL = lambda: mat('steel', srgb('#A7AFB5'), 1.0, 0.36)
SS = lambda: mat('stainless', srgb('#CDD3D8'), 1.0, 0.2)
DARK = lambda: mat('dark', srgb('#3A3E42'), 0.55, 0.5)
FRAME = lambda: mat('frame', srgb('#4D6B86'), 0.25, 0.48)
GREEN = lambda: mat('green', srgb('#56703A'), 0.2, 0.5)
YEL = lambda: mat('yellow', srgb('#D6A01E'), 0.2, 0.5)
ORG = lambda: mat('orange', srgb('#C9651E'), 0.2, 0.5)
RED = lambda: mat('red', srgb('#A52A1E'), 0.3, 0.4)
WHITE = lambda: mat('white', srgb('#D3D6D6'), 0.1, 0.45)
RUBBER = lambda: mat('rubber', srgb('#1D2125'), 0.0, 0.75)
GLASS = lambda: mat('glass', srgb('#9FB4C6'), 0.0, 0.05, glass=True)
SCREEN = lambda: mat('screen', srgb('#10161C'), 0.0, 0.2, emit=(srgb('#7BC043'), 1.5))
MELT = lambda: mat('melt', srgb('#FF7A12'), 0.0, 0.4, emit=(srgb('#FF5A00'), 9))
HOT = lambda: mat('hot', srgb('#FF5A12'), 0.0, 0.5, emit=(srgb('#FF4A0A'), 6))
CONC = lambda: mat('concrete', srgb('#8F918C'), 0.0, 0.92)
CARD = lambda: mat('carton', srgb('#C9985C'), 0.0, 0.8)
SAND = lambda: mat('sand', srgb('#CDB07A'), 0.0, 0.95)
ROCK = lambda: mat('rock', srgb('#8E8A82'), 0.0, 0.9)
CLINK = lambda: mat('clinker', srgb('#6E6962'), 0.0, 0.9)
ORE = lambda: mat('ore', srgb('#8D4436'), 0.0, 0.9)
VEG = lambda: mat('veg', srgb('#5FA236'), 0.0, 0.7)
BELT = lambda: mat('belt', srgb('#2A2F35'), 0.0, 0.8)
BLUE = lambda: mat('blue', srgb('#2B5786'), 0.25, 0.45)
LIGHT = lambda: mat('lamp', srgb('#FFF3C8'), 0.0, 0.3, emit=(srgb('#FFF1C0'), 6))
LIME = lambda: mat('limeled', srgb('#7BC043'), 0.0, 0.3, emit=(srgb('#7BC043'), 8))
REDLED = lambda: mat('redled', srgb('#E0352B'), 0.0, 0.3, emit=(srgb('#E0352B'), 4))


# ------------------------------------------------------------------ parts
def _done(o, m, bevel):
    if m is not None:
        o.data.materials.append(m)
    if bevel:
        bv = o.modifiers.new('b', 'BEVEL'); bv.width = bevel * 0.45; bv.segments = 2; bv.limit_method = 'ANGLE'
    bpy.ops.object.shade_smooth() if bevel is None else None
    return o


def box(x, y, z, sx, sy, sz, m=None, bevel=0.04):
    """axis-aligned box: (x, y, z) is the centre of the bottom face; sizes sx, sy, sz"""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + sz / 2)); o = bpy.context.object; o.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(scale=True)
    o['kind'] = 'box'; o['dims'] = (x, y, z, sx, sy, sz)
    return _done(o, m, bevel)


def cyl(x, y, z, r, h, m=None, axis='Z', verts=48, bevel=0.03):
    """cylinder; for axis Z (x, y, z) is the bottom centre, for X or Y it is the middle of the axis line"""
    rot = {'Z': (0, 0, 0), 'X': (0, math.pi / 2, 0), 'Y': (math.pi / 2, 0, 0)}[axis]
    loc = (x, y, z + h / 2) if axis == 'Z' else (x, y, z)
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot); o = bpy.context.object
    o['kind'] = 'cyl' + axis; o['dims'] = (x, y, z, r, h)
    o = _done(o, m, bevel); bpy.ops.object.shade_smooth(); return o


def cone(x, y, z, r1, r2, h, m=None, verts=48):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=h, location=(x, y, z + h / 2), rotation=(0, 0, math.pi / 4 if verts == 4 else 0)); o = bpy.context.object
    o = _done(o, m, 0)
    if verts > 4:
        bpy.ops.object.shade_smooth()
    return o


def sphere(x, y, z, r, m=None, sz=1.0):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z), segments=32, ring_count=16); o = bpy.context.object
    o.scale.z = sz; bpy.ops.object.transform_apply(scale=True)
    o = _done(o, m, 0); bpy.ops.object.shade_smooth(); return o


def torus(x, y, z, R, r, m=None, axis='Z'):
    rot = {'Z': (0, 0, 0), 'X': (0, math.pi / 2, 0), 'Y': (math.pi / 2, 0, 0)}[axis]
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=(x, y, z), rotation=rot, major_segments=48, minor_segments=12)
    o = bpy.context.object; o = _done(o, m, 0); bpy.ops.object.shade_smooth(); return o


def rod(p1, p2, r, m=None):
    """cylinder between two points"""
    import mathutils
    a, b = mathutils.Vector(p1), mathutils.Vector(p2); d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=r, depth=d.length, location=(a + b) / 2)
    o = bpy.context.object; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = d.to_track_quat('Z', 'Y')
    o = _done(o, m, 0); bpy.ops.object.shade_smooth(); return o


def group(*objs, pivot=(0, 0, 0)):
    """parent objects to an empty at pivot so they animate together"""
    e = bpy.data.objects.new('g', None); e.location = pivot; bpy.context.scene.collection.objects.link(e)
    bpy.context.view_layer.update()
    for o in objs:
        if isinstance(o, (list, tuple)):
            for p in o:
                group_add(e, p)
        else:
            group_add(e, o)
    return e


def group_add(e, o):
    bpy.context.view_layer.update()
    mw = o.matrix_world.copy(); o.parent = e; o.matrix_parent_inverse = e.matrix_world.inverted(); o.matrix_world = mw


def rail(x1, x2, y, z, m=None):
    """handrail along X at height z (top rail, knee rail, posts)"""
    m = m or YEL(); L = x2 - x1
    rod((x1, y, z + 0.5), (x2, y, z + 0.5), 0.025, m); rod((x1, y, z + 0.25), (x2, y, z + 0.25), 0.018, m)
    k = max(1, round(L / 0.8))
    for i in range(k + 1):
        xx = x1 + L * i / k; rod((xx, y, z), (xx, y, z + 0.5), 0.02, m)


def stair(x, y, z0, run, rise, w=0.6):
    k = max(4, round(rise / 0.25))
    for i in range(k):
        box(x + run * i / k, y, z0 + rise * i / k, run / k + 0.05, w, 0.04, DARK(), 0)
    rod((x, y - w / 2, z0 + 0.5), (x + run, y - w / 2, z0 + rise + 0.5), 0.025, YEL())


def legs(x1, x2, y1, y2, z, r=0.08, m=None):
    for xx in (x1, x2):
        for yy in (y1, y2):
            cyl(xx, yy, 0, r, z, m or DARK(), verts=12, bevel=0)


def pad(w, d, x=0, y=0):
    box(x, y, 0, w, d, 0.15, CONC(), 0.02)
    ln = mat('safetyline', srgb('#D9A51C'), 0.0, 0.7); i = 0.3
    for yy in (y - d / 2 + i, y + d / 2 - i):
        box(x, yy, 0.15, w - 2 * i, 0.1, 0.005, ln, 0)
    for xx in (x - w / 2 + i, x + w / 2 - i):
        box(xx, y, 0.15, 0.1, d - 2 * i, 0.005, ln, 0)


def cabinet(x, y, h=2.6, w=1.0):
    box(x, y, 0, w, 0.6, h, WHITE())
    box(x, y - 0.31, h * 0.6, w * 0.7, 0.02, h * 0.25, SCREEN(), 0)
    for i, m in enumerate((REDLED(), YEL(), LIME())):
        cyl(x, y, h + 0.15 + i * 0.16, 0.08, 0.14, m, verts=12, bevel=0)


def pile(x, y, r, h, m):
    o = cone(x, y, 0, r, r * 0.15, h, m, verts=24)
    d = o.modifiers.new('d', 'DISPLACE'); t = bpy.data.textures.new('n', 'CLOUDS'); t.noise_scale = 0.25; d.texture = t; d.strength = 0.18
    return o


def worker(x, y, coat=None, hat=None):
    box(x - 0.09, y, 0, 0.12, 0.14, 0.75, DARK(), 0.03); box(x + 0.09, y, 0, 0.12, 0.14, 0.75, DARK(), 0.03)
    box(x, y, 0.72, 0.42, 0.24, 0.7, coat or WHITE(), 0.08)
    sphere(x, y, 1.6, 0.15, mat('skin', srgb('#D9A47E'), 0, 0.6))
    sphere(x, y, 1.68, 0.17, hat or YEL(), 0.6)


# ------------------------------------------------------------------ animation
def _cyclic(obj, path, idx):
    fc = obj.animation_data.action.fcurves.find(path, index=idx)
    for k in fc.keyframe_points:
        k.interpolation = 'LINEAR'
    fc.modifiers.new('CYCLES')


def spin(obj, axis=2, turns=1.0):
    """full turns per loop; seamless because frame FRAMES+1 equals frame 1"""
    obj.rotation_euler[axis] = 0; obj.keyframe_insert('rotation_euler', index=axis, frame=1)
    obj.rotation_euler[axis] = TAU * turns; obj.keyframe_insert('rotation_euler', index=axis, frame=FRAMES + 1)
    _cyclic(obj, 'rotation_euler', axis)


def slide(obj, axis, dist):
    """move by dist over the loop and jump back: use for things spaced dist apart on a belt"""
    v = obj.location[axis]
    obj.keyframe_insert('location', index=axis, frame=1)
    obj.location[axis] = v + dist; obj.keyframe_insert('location', index=axis, frame=FRAMES + 1)
    _cyclic(obj, 'location', axis)


def wave(obj, path, axis, a, b, phase=0.0):
    """smooth back-and-forth between a and b over one loop"""
    steps = 8
    for i in range(steps + 1):
        t = i / steps; v = a + (b - a) * (0.5 - 0.5 * math.cos(TAU * (t + phase)))
        getattr(obj, path)[axis] = v; obj.keyframe_insert(path, index=axis, frame=1 + t * FRAMES)
    fc = obj.animation_data.action.fcurves.find(path, index=axis); fc.modifiers.new('CYCLES')


def stamp(obj, depth):
    """press stroke: rest, fast down, hold, up"""
    z = obj.location.z
    for f, v in ((1, 0), (FRAMES * 0.35, 0), (FRAMES * 0.55, -depth), (FRAMES * 0.7, -depth), (FRAMES * 0.95, 0), (FRAMES + 1, 0)):
        obj.location.z = z + v; obj.keyframe_insert('location', index=2, frame=f)
    obj.animation_data.action.fcurves.find('location', index=2).modifiers.new('CYCLES')


def pulse(m, lo, hi):
    """emission strength breathing on a material"""
    s = m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength']
    for i, v in enumerate((lo, hi, lo)):
        s.default_value = v; s.keyframe_insert('default_value', frame=1 + i * FRAMES / 2)
    m.node_tree.animation_data.action.fcurves[0].modifiers.new('CYCLES')


def flow(x1, x2, y, z, spacing, maker):
    """items made by maker(x) spaced along a belt, sliding one spacing per loop"""
    items = []
    xx = x1
    while xx < x2 - spacing * 0.3:
        items.append(maker(xx)); xx += spacing
    g = group(*items); slide(g, 0, spacing)
    return g


def conveyor(x1, x2, y, z, w=1.2, m=None, with_legs=True):
    box((x1 + x2) / 2, y, z - 0.18, x2 - x1, w + 0.12, 0.18, m or DARK(), 0.03)
    box((x1 + x2) / 2, y, z - 0.02, x2 - x1 - 0.1, w, 0.04, BELT(), 0)
    cyl(x1 + 0.05, y, z - 0.1, 0.12, w + 0.1, STEEL(), axis='Y'); cyl(x2 - 0.05, y, z - 0.1, 0.12, w + 0.1, STEEL(), axis='Y')
    if with_legs:
        k = max(2, round((x2 - x1) / 3))
        for i in range(k + 1):
            xx = x1 + 0.2 + (x2 - x1 - 0.4) * i / k
            for yy in (y - w / 2, y + w / 2):
                cyl(xx, yy, 0, 0.05, z - 0.18, DARK(), verts=10, bevel=0)


def nuggets(x, y, z, m, n=5, spread=0.4, size=0.12):
    """a few lumps of material at a spot"""
    out = []
    for i in range(n):
        a = i * 2.39; r = spread * ((i * 0.37) % 1)
        out.append(sphere(x + math.cos(a) * r, y + math.sin(a) * r * 0.8, z + size * 0.6, size * (0.8 + (i % 3) * 0.2), m, 0.7))
    return out


# ------------------------------------------------------------------ machines
M = {}


def machine(fn):
    M[fn.__name__] = fn
    return fn


@machine
def truck():
    box(-1.8, 0, 0.75, 6.6, 2.3, 3.4, WHITE(), 0.05)
    box(-1.8, -1.16, 3.2, 2.4, 0.02, 0.28, GREEN(), 0)
    box(0.4, 0, 0.55, 8.6, 1.9, 0.3, DARK(), 0.03)
    box(3.0, 0, 0.75, 1.8, 2.2, 2.2, FRAME(), 0.18)                     # cab
    box(3.4, 0, 2.95, 1.0, 2.1, 0.55, FRAME(), 0.2)
    box(3.92, 0, 1.75, 0.02, 1.9, 1.0, GLASS(), 0)                      # windscreen
    box(3.0, -1.11, 1.95, 1.2, 0.02, 0.75, GLASS(), 0)
    box(4.0, 0, 0.55, 0.25, 2.2, 0.45, STEEL(), 0.04)                   # bumper
    for yy in (-0.7, 0.7):
        box(4.0, yy, 1.2, 0.04, 0.35, 0.22, LIGHT(), 0)
    cyl(1.4, -1.0, 0.65, 0.32, 1.2, STEEL(), axis='X')                  # fuel tank
    ws = []
    for xx in (-4.0, -2.9, 3.0):
        for yy in (-0.95, 0.95):
            w = cyl(xx, yy, 0.62, 0.62, 0.38, RUBBER(), axis='Y'); h = cyl(xx, yy - 0.0, 0.62, 0.3, 0.42, STEEL(), axis='Y', verts=32)
            g = group(w, h, pivot=(xx, yy, 0.62)); spin(g, 1, -0.5); ws.append(g)


@machine
def mixer():
    pad(10, 3.2)
    for xx in (-3.2, 3.2):
        for yy in (-0.7, 0.7):
            box(xx, yy, 0, 0.22, 0.22, 2.4, DARK(), 0.02)
    cyl(0, 0, 3.4, 1.25, 7.6, SS(), axis='X')                         # trough
    for xx in (-3.8, -1.3, 1.3, 3.8):
        cyl(xx, 0, 3.4, 1.32, 0.12, STEEL(), axis='X')
    box(0, 0, 4.55, 7.8, 2.1, 0.12, STEEL(), 0.03)
    cone(-0.4, 0, 4.67, 0.6, 1.1, 1.5, SS(), verts=4)                   # feed hopper
    box(0, 0, 1.6, 0.8, 0.8, 0.6, DARK(), 0.04)                         # discharge gate
    shaft = cyl(0, 0, 3.4, 0.08, 8.6, STEEL(), axis='X')
    paddles = [box(-3 + i * 1.0, 0, 3.4, 0.1, 1.6, 0.25, STEEL(), 0) for i in range(7)]
    g = group(shaft, *paddles, pivot=(0, 0, 3.4)); spin(g, 0, 1)
    box(4.6, 0, 2.4, 0.9, 1.0, 1.0, DARK(), 0.04)                       # gearbox
    box(4.6, 0, 3.0, 0.5, 1.1, 0.9, YEL(), 0.04)                        # coupling guard
    m = cyl(5.6, 0, 3.0, 0.5, 1.4, GREEN(), axis='X'); fan = box(6.32, 0, 2.7, 0.03, 0.7, 0.08, DARK(), 0)
    cabinet(-5.3, -0.2, 2.6)


@machine
def assembly():
    pad(11.4, 3.6)
    conveyor(-5.4, 5.4, -0.4, 0.8, 1.6, BLUE())
    car = car_body(0, -0.4, 0.82)
    for side, xx in ((-1, -3.6), (1, 3.6)):
        robot(xx, 1.1, side)


def car_body(x, y, z):
    parts = [box(x, y, z + 0.25, 4.6, 1.8, 0.7, RED(), 0.25), box(x - 0.2, y, z + 0.9, 2.4, 1.6, 0.7, RED(), 0.3),
             box(x + 0.95, y, z + 0.95, 0.04, 1.4, 0.55, GLASS(), 0), box(x - 0.2, y - 0.81, z + 1.0, 2.0, 0.02, 0.45, GLASS(), 0)]
    for xx in (x - 1.5, x + 1.5):
        for yy in (y - 0.85, y + 0.85):
            parts.append(cyl(xx, yy, z + 0.3, 0.42, 0.28, RUBBER(), axis='Y'))
    for yy in (y - 0.6, y + 0.6):
        parts.append(box(x + 2.3, yy, z + 0.5, 0.04, 0.3, 0.12, LIGHT(), 0))
    return parts


def robot(x, y, side, reach=2.2):
    cyl(x, y, 0, 0.6, 0.3, DARK()); base = cyl(x, y, 0.3, 0.42, 0.5, ORG())
    a1 = box(x, y, 0.8, 0.32, 0.32, 1.9, ORG(), 0.1)
    j = sphere(x, y, 2.7, 0.24, DARK())
    a2 = rod((x, y, 2.7), (x - side * reach, y - 1.2, 2.0), 0.15, ORG())
    gun = rod((x - side * reach, y - 1.2, 2.0), (x - side * reach, y - 1.2, 1.5), 0.08, DARK())
    spark = sphere(x - side * reach, y - 1.2, 1.45, 0.1, MELT())
    upper = group(a2, gun, spark, pivot=(x, y, 2.7)); wave(upper, 'rotation_euler', 2, -0.18, 0.18, 0.25 if side < 0 else 0.0)
    arm = group(a1, j, upper, pivot=(x, y, 0.8)); wave(arm, 'rotation_euler', 1, -0.08 * side, 0.06 * side)


@machine
def press():
    pad(9.6, 3.6)
    box(-0.6, 0, 0.15, 6.4, 2.6, 0.9, DARK())
    for xx in (-3.3, 2.1):
        box(xx, 0, 1.05, 0.8, 2.0, 4.6, FRAME())
    box(-0.6, 0, 5.6, 6.6, 2.6, 1.3, FRAME())
    for xx in (-2.0, 0.8):
        cyl(xx, 0, 6.9, 0.32, 0.9, DARK())
    ram = box(-0.6, 0, 3.9, 4.2, 1.8, 0.9, STEEL()); rods = [cyl(xx, 0, 4.8, 0.12, 1.0, STEEL()) for xx in (-2.0, 0.8)]
    g = group(ram, *rods); stamp(g, 1.4)
    box(-0.6, 0, 1.05, 3.6, 1.6, 0.4, DARK()); part = box(-0.6, 0, 1.45, 2.0, 1.0, 0.12, STEEL(), 0.02)
    cabinet(3.9, 0, 2.8)


@machine
def cnc():
    pad(10, 3.6)
    box(-0.8, 0, 0.15, 6.6, 2.8, 4.4, WHITE(), 0.12)
    box(-1.4, -1.41, 1.4, 3.6, 0.02, 2.6, GLASS(), 0)
    box(-0.8, 0, 4.55, 6.6, 2.8, 0.12, GREEN(), 0.02)
    spindle = group(box(-1.4, 0, 2.6, 0.6, 0.6, 1.4, STEEL()), cyl(-1.4, 0, 2.2, 0.08, 0.4, STEEL()), sphere(-1.4, 0, 2.18, 0.1, MELT()), pivot=(-1.4, 0, 2.6))
    wave(spindle, 'location', 0, -2.4, -0.4)
    box(-1.4, 0, 1.4, 2.6, 1.4, 0.4, DARK())
    box(1.5, -1.4, 2.4, 1.1, 0.04, 1.0, SCREEN(), 0)
    mag = cyl(3.2, 0, 2.8, 0.9, 0.4, DARK(), axis='Y'); spin(mag, 1, 0.25)
    box(4.4, 0, 0.15, 1.4, 1.0, 1.2, DARK())
    for i, m in enumerate((REDLED(), YEL(), LIME())):
        cyl(1.8, 0.8, 4.7 + i * 0.18, 0.09, 0.16, m, verts=12, bevel=0)


@machine
def robot_cell():
    pass


@machine
def oven():
    pad(11.6, 3.4)
    conveyor(-5.6, 5.6, 0, 1.1, 1.4)
    box(0, 0, 1.1, 6.8, 2.6, 2.8, STEEL(), 0.05)
    for xx in (-3.45, 3.45):
        box(xx, -1.31, 1.1, 0.6, 0.02, 1.0, HOT(), 0)
    for xx in (-2.0, 1.0):
        box(xx, 0, 3.9, 1.4, 1.0, 0.6, DARK())
    cyl(2.8, 0.5, 3.9, 0.3, 2.4, STEEL())
    flow(-5.4, 5.4, 0, 1.12, 2.7, lambda xx: box(xx, 0, 1.12, 0.9, 0.9, 0.5, RED(), 0.06))
    pulse(HOT(), 3, 9)


@machine
def lab():
    pad(11.4, 3.6)
    box(-1, 0, 0.15, 8.4, 2.6, 0.4, DARK())
    for xx in (-2.5, 0.5):
        r = cyl(xx, 0, 0.62, 0.2, 2.4, STEEL(), axis='Y'); spin(r, 1, 1)
    car_body(-1, 0, 0.6)
    box(4.4, 0, 0.15, 1.6, 1.0, 1.0, WHITE()); box(4.4, 0.3, 1.15, 1.4, 0.1, 0.9, DARK()); box(4.4, 0.24, 1.25, 1.2, 0.02, 0.7, SCREEN(), 0)
    worker(3.6, -0.6)


@machine
def rack():
    box(0, 0, 0, 11.6, 3.4, 0.02, mat('floorline', srgb('#F2C230'), 0, 0.6), 0)
    for xx in (-4.8, -1.0, 2.8):
        for yy in (-0.6, 0.6):
            box(xx, yy, 0, 0.14, 0.14, 5.6, FRAME(), 0.01)
    for zz in (1.8, 3.6, 5.4):
        for yy in (-0.6, 0.6):
            box(-1.0, yy, zz, 7.8, 0.12, 0.18, ORG(), 0.01)
    for i, (xx, zz) in enumerate(((-4, 0), (-2, 0), (0.2, 0), (2, 0), (-4, 1.98), (-2.2, 1.98), (0, 1.98), (1.9, 1.98), (-3.8, 3.78), (-1.6, 3.78), (0.6, 3.78), (2.0, 3.78))):
        box(xx, 0, zz, 1.4, 1.1, 0.12, CARD(), 0.01)
        box(xx, 0, zz + 0.12, 1.2 + (i % 3) * 0.1, 0.95, 1.0 + (i % 2) * 0.3, CARD() if i % 3 else WHITE(), 0.04)
    fl = group(box(4.6, -0.2, 0.3, 1.4, 1.1, 0.8, YEL(), 0.1), box(4.8, -0.2, 1.1, 0.9, 1.0, 1.3, YEL(), 0.08),
               box(3.8, -0.2, 0.05, 0.12, 0.8, 3.0, DARK(), 0), box(3.4, -0.2, 0.05, 0.9, 0.7, 0.06, DARK(), 0),
               cyl(4.2, -0.75, 0.3, 0.3, 0.2, RUBBER(), axis='Y'), cyl(5.1, -0.75, 0.3, 0.3, 0.2, RUBBER(), axis='Y'))
    wave(fl, 'location', 0, 0, -0.8)


@machine
def silo():
    pad(10, 3.4)
    for xx in (-3, 0, 3):
        legs(xx - 0.8, xx + 0.8, -0.6, 0.6, 2.2)
        cone(xx, 0, 2.2, 0.15, 1.15, 1.3, SS())
        cyl(xx, 0, 3.5, 1.2, 3.6, SS(), verts=64)
        cone(xx, 0, 7.1, 1.2, 0.1, 0.6, SS())
        for zz in (4.3, 5.3, 6.3):
            torus(xx, 0, zz, 1.21, 0.03, STEEL())
    box(0, 0, 7.75, 9.2, 0.9, 0.1, DARK(), 0.01); rail(-4.6, 4.6, -0.45, 7.85)
    for zz in range(1, 15):
        box(4.6, -0.6, zz * 0.5, 0.5, 0.05, 0.04, DARK(), 0)
    conveyor(-4.2, 4.2, 0, 0.8, 0.9)
    flow(-4, 4, 0, 0.82, 1.0, lambda xx: nuggets(xx, 0, 0.82, SAND(), 3, 0.2, 0.12)[0])


@machine
def coreShooter():
    pad(10, 3.6)
    box(-1, 0, 0.15, 6.2, 2.6, 1.0, DARK())
    for xx in (-3.7, 1.7):
        box(xx, 0, 1.15, 0.7, 1.8, 4.6, FRAME())
    box(-1, 0, 5.75, 6.4, 2.6, 1.0, FRAME())
    cone(-1, 0, 6.75, 0.5, 1.2, 1.2, SS()); cyl(-1, 0, 7.95, 1.2, 0.3, SS())
    head = box(-1, 0, 4.4, 3.2, 1.6, 0.8, STEEL()); stamp(head, 0.6)
    box(-1, 0, 1.15, 3.4, 1.8, 1.6, DARK())
    conveyor(2.6, 5.6, 0, 1.0, 1.0)
    flow(2.8, 5.4, 0, 1.02, 1.3, lambda xx: box(xx, 0, 1.02, 0.7, 0.6, 0.35, SAND(), 0.08))
    cabinet(-5, 0, 2.6)


@machine
def mould():
    pad(11.6, 3.4)
    for xx in (-3.6, -0.2):
        box(xx, 0.2, 0.15, 0.6, 1.8, 5.8, FRAME())
    box(-1.9, 0.2, 5.9, 4.6, 2.2, 0.9, FRAME())
    ram = box(-1.9, 0, 3.8, 2.8, 1.4, 0.8, STEEL()); stamp(ram, 1.0)
    conveyor(-5.6, 5.6, 0, 1.6, 1.6)
    flow(-5.4, 5.4, 0, 1.62, 2.2, lambda xx: group(box(xx, 0, 1.62, 1.6, 1.3, 0.8, DARK(), 0.03), box(xx, 0, 2.42, 1.4, 1.1, 0.04, SAND(), 0)))
    cabinet(4.8, 1.0, 2.2, 0.9)


@machine
def furnace():
    pad(11, 3.8)
    box(-0.6, 0, 0.15, 8.4, 3, 1.6, DARK()); rail(-4.8, 3.6, -1.5, 1.75)
    for xx, hot in ((-2.6, True), (1.4, False)):
        cyl(xx, 0, 1.75, 1.3, 2.2, DARK(), verts=64)
        for zz in (2.2, 2.7, 3.2):
            torus(xx, 0, zz, 1.32, 0.06, mat('coil', srgb('#C26E16'), 1, 0.3))
        top = cyl(xx, 0, 3.92, 1.05, 0.06, MELT() if hot else DARK(), bevel=0)
    pulse(MELT(), 8, 20)
    box(1.4, 0, 5.4, 2.8, 1.4, 0.4, STEEL()); cyl(1.4, 0, 5.8, 0.25, 1.4, STEEL())
    cabinet(4.6, 0, 3.4, 1.2)


@machine
def ladle():
    pad(8.6, 3.2, 1.4)
    box(0, 0.4, 6.6, 11.6, 0.6, 0.5, YEL())
    trolley = box(-1.2, 0.4, 6.1, 1.6, 1.0, 0.5, DARK())
    body = cone(-1.2, 0, 3.0, 1.0, 1.35, 2.4, DARK()); melt = cyl(-1.2, 0, 5.32, 1.2, 0.06, MELT(), bevel=0)
    hooks = [rod((-2.4, 0, 5.4), (-1.6, 0.4, 6.1), 0.05, DARK()), rod((0, 0, 5.4), (-0.8, 0.4, 6.1), 0.05, DARK())]
    lad = group(body, melt, *hooks, pivot=(-1.2, 0, 4.6)); wave(lad, 'rotation_euler', 1, 0.15, 0.4)
    stream = cyl(0.4, 0, 1.3, 0.12, 3.4, MELT(), bevel=0)
    pulse(MELT(), 10, 22)
    box(0.6, 0, 0.15, 2.4, 1.6, 1.0, DARK()); cyl(0.6, 0, 1.16, 0.5, 0.02, MELT(), bevel=0)
    box(3.4, 0, 0.15, 2.4, 1.6, 1.0, DARK())
    worker(-4.4, -0.6, mat('leather', srgb('#C9A46A'), 0, 0.7))


@machine
def magnet():
    for xx in (-5.2, 5.2):
        box(xx, 0, 0, 0.4, 1.2, 6.4, YEL())
    box(0, 0, 6.4, 10.8, 1.2, 0.6, YEL())
    import random; random.seed(4)
    for i in range(26):
        o = box(random.uniform(-3.6, 3.6), random.uniform(-1, 1), random.uniform(0, 0.9 - abs(i % 5 - 2) * 0.15), random.uniform(0.5, 1.6), random.uniform(0.2, 0.7), random.uniform(0.08, 0.35),
                random.choice([DARK(), STEEL(), mat('rust', srgb('#8D4A2B'), 0.5, 0.8), FRAME()]), 0.01)
        o.rotation_euler = (random.uniform(-0.3, 0.3), random.uniform(-0.3, 0.3), random.uniform(0, 3))
    mg = group(cyl(0, 0, 3.6, 1.1, 0.5, DARK()), cyl(0, 0, 4.1, 0.05, 2.3, STEEL()), box(0, 0, 6.0, 1.4, 0.9, 0.4, DARK()))
    wave(mg, 'location', 2, 0, -1.6)


@machine
def caster():
    pad(11.6, 3.2)
    cone(-3.8, 0, 6.0, 0.8, 1.1, 1.8, DARK()); cyl(-3.8, 0, 7.82, 1.0, 0.05, MELT(), bevel=0)
    box(-3.4, 0, 4.6, 2.4, 1.0, 0.8, DARK()); cyl(-3.4, 0, 5.4, 0.08, 0.7, MELT(), bevel=0)
    box(-3.4, 0, 3.0, 0.9, 0.9, 1.6, FRAME())
    import bmesh
    # glowing strand: quarter bend from the mould down and out along the roller table
    pts = [(-3.4 + 2.2 * (1 - math.cos(a)), 0, 3.0 - 2.2 * math.sin(a)) for a in [i * math.pi / 2 / 10 for i in range(11)]] + [(x, 0, 0.8) for x in (0.0, 2.0, 4.0, 5.8)]
    cu = bpy.data.curves.new('s', 'CURVE'); cu.dimensions = '3D'; sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts):
        p.co = (*c, 1)
    cu.bevel_depth = 0.28; cu.bevel_resolution = 2; ob = bpy.data.objects.new('strand', cu); bpy.context.scene.collection.objects.link(ob); ob.data.materials.append(HOT())
    ob.scale = (1, 2.4, 0.9)
    for i in range(7):
        r = cyl(-1.0 + i * 1.0, 0, 0.42, 0.14, 1.4, STEEL(), axis='Y'); spin(r, 1, 0.5); box(-1.0 + i * 1.0, 0, 0.15, 0.2, 1.6, 0.25, DARK(), 0)
    pulse(HOT(), 4, 9)


@machine
def rolling():
    pad(11.6, 3.6)
    for xx in (-1.6, 1.6):
        box(xx, 0, 0.15, 0.8, 2.6, 6.0, FRAME())
    box(0, 0, 6.15, 4.4, 2.6, 0.8, FRAME())
    for zz, r in ((3.6, 0.9), (2.45, 0.42), (1.2, 0.42), (0.05 + 0.9, 0.0)):
        if r:
            c = cyl(0, 0, zz, r, 2.0, STEEL(), axis='Y'); spin(c, 1, 0.5 if zz > 2 else -0.5)
    cyl(0, 0, 0.3, 0.9, 2.0, STEEL(), axis='Y')
    strip = box(0, 0, 1.78, 11.4, 1.4, 0.1, HOT(), 0)
    for i in range(14):
        c = cyl(-5.4 + i * 0.8, 0, 1.6, 0.14, 1.5, STEEL(), axis='Y'); spin(c, 1, 0.5)
    box(0, 0, 0.15, 11.4, 1.6, 1.3, DARK(), 0.02)
    pulse(HOT(), 4, 9)


@machine
def coil():
    pad(11.4, 3.4)
    box(-2, 0, 0.15, 6, 2.4, 0.8, DARK())
    c = cyl(-2, 0, 3.2, 2.2, 1.6, mat('coilsteel', srgb('#BFC7CE'), 1, 0.22), axis='Y', verts=72); spin(c, 1, -0.25)
    cyl(-2, -0.81, 3.2, 0.6, 0.02, DARK(), axis='Y', bevel=0)
    for rr in (0.9, 1.3, 1.7, 2.1):
        torus(-2, -0.81, 3.2, rr, 0.015, DARK(), axis='Y')
    box(2.4, 0, 3.2, 5.6, 1.4, 0.05, STEEL(), 0)
    for zz in (3.0, 3.45):
        cyl(1.4, 0, zz, 0.2, 1.6, STEEL(), axis='Y')
    box(4.2, 0, 0.15, 2.2, 1.6, 0.4, DARK()); cyl(4.2, 0, 1.6, 1.1, 1.4, mat('coilsteel', srgb('#BFC7CE'), 1, 0.22), axis='Y', verts=72)


@machine
def extruder():
    pad(11.6, 3.4)
    box(-1.4, 0, 0.15, 7.8, 1.8, 1.4, DARK())
    cyl(-5.0, 0, 2.6, 0.7, 1.4, GREEN(), axis='X'); box(-3.6, 0, 1.55, 1.4, 1.4, 1.8, FRAME())
    cyl(-0.2, 0, 2.6, 0.7, 5.6, STEEL(), axis='X')
    bands = []
    for i in range(6):
        bands.append(cyl(-2.2 + i * 0.85, 0, 2.6, 0.76, 0.4, HOT(), axis='X'))
    cone(-2.4, 0, 3.3, 0.25, 0.9, 1.4, SS(), verts=4)
    box(2.9, 0, 1.6, 0.6, 1.0, 2.0, DARK())
    conveyor(3.2, 5.8, 0, 1.4, 1.0)
    flow(3.3, 5.7, 0, 1.42, 0.9, lambda xx: box(xx, 0, 1.42, 0.85, 0.5, 0.18, RUBBER(), 0.04))
    pulse(HOT(), 2, 6)


@machine
def tyre():   # tyre building machine: green tyres stacked, headstock, building drum turning with the carcass, ply servicer, operator
    pad(11, 4.2)
    gt = mat('greentyre', srgb('#3B3F44'), 0.0, 0.55)
    for zz in (0.15, 0.8, 1.45):
        torus(-4.0, 0.2, zz + 0.32, 1.0, 0.32, gt)
    box(-1.7, 0, 0.15, 1.3, 1.6, 2.7, FRAME()); box(-1.7, -0.81, 1.6, 0.8, 0.02, 0.5, SCREEN(), 0)
    cyl(0.6, 0, 1.95, 0.14, 4.4, DARK(), axis='X', verts=16)
    drum = group(cyl(0.6, 0, 1.95, 0.8, 2.2, STEEL(), axis='X', verts=48), torus(0.6, 0, 1.95, 0.92, 0.3, gt, axis='X'))
    spin(drum, 0, 0.25)
    box(2.9, 0, 0.15, 0.6, 1.0, 2.3, FRAME())
    box(0.6, 1.8, 0.15, 3.6, 0.9, 0.3, DARK())
    for xx in (-0.6, 0.6, 1.8):
        cyl(xx, 1.8, 1.05, 0.42, 0.7, mat('plyroll', srgb('#2E3236'), 0, 0.6), axis='X', verts=32)
        box(xx, 1.8, 0.45, 0.15, 0.6, 0.4, DARK(), 0)
    tray = box(0.6, 1.1, 2.5, 2.0, 1.2, 0.05, STEEL(), 0); tray.rotation_euler[0] = 0.45
    worker(0.6, -1.5)
    cabinet(4.4, -0.8, 2.2, 0.9)

@machine
def camera():
    pad(11.6, 3.2)
    conveyor(-5.6, 5.6, 0, 1.2, 1.4)
    flow(-5.4, 5.4, 0, 1.22, 2.2, lambda xx: box(xx, 0, 1.22, 1.0, 0.9, 0.6, FRAME(), 0.05))
    for xx in (-2.2, 2.2):
        box(xx, 0, 0.15, 0.3, 0.3, 4.4, DARK())
    box(0, 0, 4.4, 4.7, 0.5, 0.35, DARK())
    cam = group(box(0, 0, 3.6, 0.6, 0.6, 0.8, STEEL()), cyl(0, -0.31, 3.9, 0.18, 0.08, mat('lens', srgb('#10161C'), 0, 0.05), axis='Y'))
    wave(cam, 'location', 0, -1.4, 1.4)
    for xx in (-1.3, 1.3):
        box(xx, 0, 4.25, 0.9, 0.4, 0.1, LIGHT(), 0)
    box(4.6, -0.2, 0.15, 1.4, 1.0, 1.0, WHITE()); box(4.6, 0.1, 1.15, 1.2, 0.1, 0.8, DARK()); box(4.6, 0.04, 1.25, 1.0, 0.02, 0.6, SCREEN(), 0)
    worker(3.8, -0.8)


@machine
def crusher():
    pad(8, 3.6, -1.8)
    pile(4.6, 0.2, 1.4, 1.5, ROCK())
    box(-1.6, 0, 0.15, 5.6, 2.6, 0.9, DARK())
    body = box(-1.6, 0, 1.05, 4.2, 2.2, 2.6, YEL(), 0.08)
    cone(-1.6, 0, 3.65, 1.0, 1.9, 1.5, STEEL(), verts=4)
    rocks = nuggets(-1.6, 0, 4.6, ROCK(), 9, 0.9, 0.28)
    g = group(body, *rocks); wave(g, 'location', 0, 0, 0.04)
    for yy in (-1.25, 1.25):
        fw = cyl(0.9, yy, 2.4, 1.0, 0.25, RED(), axis='Y', verts=48); hub = box(0.9, yy, 2.2, 1.9, 0.3, 0.4, mat('spoke', srgb('#8C1F17'), 0.3, 0.4), 0)
        spin(group(fw, hub, pivot=(0.9, yy, 2.4)), 1, 1)
    belt_in = conveyor(1.0, 4.4, 0, 0.6, 1.0, with_legs=False)
    stair(-5.2, -1.4, 0.15, 1.2, 1.0)


@machine
def mill():
    pad(11.6, 3.6)
    box(0, 0, 0.15, 11, 2.6, 0.5, CONC())
    for xx in (-4.2, 2.8):
        box(xx, 0, 0.65, 1.0, 1.8, 1.6, DARK())
    d = cyl(-0.7, 0, 3.4, 1.7, 7.0, mat('millshell', srgb('#D7DDE2'), 1, 0.3), axis='X', verts=64)
    ends = [cyl(xx, 0, 3.4, 1.72, 0.3, RED(), axis='X', verts=64) for xx in (-4.2, 2.8)]
    gear = cyl(0.2, 0, 3.4, 1.85, 0.35, DARK(), axis='X', verts=64)
    bolts = [cyl(-0.7 + k * 0.9, 0, 3.4 + 1.71 * math.cos(a), 0.06, 0.1, STEEL(), verts=8) for k in range(-3, 4) for a in (0.5, 1.2)]
    g = group(d, *ends, gear, pivot=(-0.7, 0, 3.4)); spin(g, 0, 0.25)
    box(4.0, 0, 0.65, 1.0, 1.2, 1.4, DARK()); cyl(5.0, 0, 2.6, 0.6, 1.2, GREEN(), axis='X')
    rail(-4.2, 2.8, -1.6, 5.2)


@machine
def cyclone():
    for xx in (-3.4, 3.4):
        for yy in (-0.9, 0.9):
            box(xx, yy, 0, 0.25, 0.25, 7.6, DARK(), 0.01)
    for zz in (2.6, 5.0, 7.4):
        box(0, 0, zz, 7.2, 2.0, 0.12, DARK(), 0.01); rail(-3.4, 3.4, -1.0, zz + 0.12)
    for xx, zz, r in ((-1.2, 5.2, 1.0), (1.4, 2.8, 0.85), (-1.2, 0.4, 0.75)):
        cone(xx, 0, zz, 0.15, r, 1.3, SS()); cyl(xx, 0, zz + 1.3, r, 0.9, SS())
        cyl(xx, 0, zz + 2.2, 0.25, 0.4, STEEL())
    for a, b in (((-0.2, 0, 6.8), (1.4, 0, 3.9)), ((1.6, 0, 4.2), (-0.2, 0, 1.9))):
        rod(a, b, 0.22, STEEL())
    stair(3.6, -0.4, 0, 1.6, 2.6)


@machine
def kiln():
    for xx, h in ((-3.6, 1.6), (0, 1.25), (3.6, 0.9)):
        box(xx, 0, 0, 1.0, 1.8, h, CONC())
        for yy in (-0.6, 0.6):
            cyl(xx, yy, h + 0.2, 0.22, 0.4, STEEL(), axis='X')
    shell = cyl(0, 0, 2.6, 1.25, 11.4, mat('kilnshell', srgb('#C9652A'), 0.5, 0.5), axis='X', verts=64)
    tyres = [cyl(xx, 0, 2.6, 1.35, 0.35, DARK(), axis='X', verts=64) for xx in (-3.6, 0, 3.6)]
    gear = cyl(-1.8, 0, 2.6, 1.45, 0.25, DARK(), axis='X', verts=64)
    k = group(shell, *tyres, gear, pivot=(0, 0, 2.6)); spin(k, 0, 0.25); k.rotation_euler[1] = math.radians(5)
    for fc in k.animation_data.action.fcurves:
        pass
    flame = sphere(5.9, 0, 2.2, 0.7, MELT(), 0.7); pulse(MELT(), 8, 20)
    box(-6.0, 0, 2.4, 1.0, 1.4, 2.6, STEEL()); cyl(-6.0, 0, 5.0, 0.3, 1.6, STEEL())


@machine
def cooler():
    pad(11.6, 3.6)
    pile(5.0, 0.2, 0.9, 0.9, CLINK())
    box(-0.6, 0, 1.0, 8.6, 2.6, 2.8, STEEL())
    box(-1.0, -1.31, 1.9, 5.6, 0.02, 1.0, HOT(), 0)
    for xx in (-3.4, -0.6, 2.2):
        cyl(xx, -0.4, 0.15, 0.55, 0.85, GREEN())
        f = box(xx, -0.4, 0.95, 0.9, 0.12, 0.05, DARK(), 0); spin(group(f, pivot=(xx, -0.4, 1.0)), 2, 2)
    cyl(2.6, 0.4, 3.8, 0.35, 2.0, STEEL()); rail(-4.9, 3.7, -1.3, 3.8)
    pulse(HOT(), 3, 9)


@machine
def carton():
    pad(11.6, 3.4)
    conveyor(-5.6, 2.8, 0, 1.0, 1.4)
    flow(-5.4, 2.6, 0, 1.02, 2.0, lambda xx: box(xx, 0, 1.02, 1.1, 1.0, 0.9, CARD(), 0.03))
    for xx in (-2.0, 0.8):
        box(xx, 0, 0.15, 0.3, 1.8, 3.6, FRAME())
    box(-0.6, 0, 3.75, 3.1, 1.8, 0.6, FRAME())
    head = box(-0.6, 0, 3.0, 1.2, 1.0, 0.6, DARK()); stamp(head, 0.7)
    box(4.4, 0, 0.15, 2.4, 2.0, 0.2, CARD())
    for (xx, yy, zz) in ((3.8, -0.45, 0.35), (5.0, -0.45, 0.35), (3.8, 0.5, 0.35), (5.0, 0.5, 0.35), (4.4, 0, 1.3)):
        box(xx, yy, zz, 1.1, 0.95, 0.95, CARD(), 0.03)
    worker(2.9, -1.1, BLUE())


@machine
def tank():
    pad(10.6, 3.6)
    for xx, r, h in ((-2.4, 1.8, 4.2), (2.2, 1.4, 3.6)):
        cyl(xx, 0, 0.15, r, h, SS(), verts=64); sphere(xx, 0, 0.15 + h, r, SS(), 0.35)
        for zz in (1.4, 2.6, 3.6):
            if zz < h:
                torus(xx, 0, zz, r + 0.01, 0.025, STEEL())
    lvl = box(-4.2, -0.6, 0.8, 0.12, 0.12, 3.0, mat('gaugeglass', srgb('#9FB4C6'), 0, 0.1, glass=True), 0)
    liquid = box(-4.2, -0.6, 0.8, 0.08, 0.08, 1.8, LIME(), 0); wave(liquid, 'scale', 2, 0.8, 1.15)
    rod((-0.6, 0, 4.4), (2.2, 0, 4.4), 0.1, STEEL()); rod((2.2, 0, 4.4), (2.2, 0, 4.0), 0.1, STEEL())
    rod((-2.4, -1.2, 0.4), (2.2, -1.2, 0.4), 0.1, STEEL()); cyl(-0.1, -1.2, 0.4, 0.18, 0.2, RED(), axis='X')
    for zz in range(1, 9):
        box(3.8, -0.4, zz * 0.45, 0.5, 0.05, 0.04, DARK(), 0)


@machine
def reactor():
    pad(10.6, 3.6)
    legs(-1.4, 1.4, -1.0, 1.0, 1.4, 0.1)
    cyl(0, 0, 1.4, 2.2, 3.0, SS(), verts=64); sphere(0, 0, 1.4, 2.2, SS(), 0.3); sphere(0, 0, 4.4, 2.2, SS(), 0.3)
    torus(0, 0, 3.0, 2.21, 0.05, STEEL())
    cyl(-0.9, -2.0, 2.6, 0.32, 0.05, mat('sight', srgb('#2E3A46'), 0, 0.05), axis='Y')
    box(0, 0, 5.0, 1.0, 0.8, 0.8, GREEN()); shaft = cyl(0, 0, 5.8, 0.12, 0.8, STEEL())
    agit = group(shaft, box(0, 0, 6.4, 1.2, 0.1, 0.1, STEEL(), 0)); spin(agit, 2, 1)
    box(0, 0, 4.6, 9.6, 2.0, 0.12, DARK(), 0.01); rail(-4.8, -2.3, -1.0, 4.72); rail(2.3, 4.8, -1.0, 4.72)
    for xx in (-4.6, 4.6):
        cyl(xx, -0.9, 0, 0.06, 4.6, DARK(), verts=10, bevel=0)
    rod((2.1, 0, 2.6), (3.8, 0, 2.6), 0.12, STEEL()); rod((3.8, 0, 2.6), (3.8, 0, 0.2), 0.12, STEEL())
    cabinet(-4.4, 0.4, 2.4)


@machine
def column():
    pad(10.6, 3.4)
    cyl(-1.6, 0, 0.15, 1.0, 6.4, SS(), verts=48); sphere(-1.6, 0, 6.55, 1.0, SS(), 0.4)
    for zz in (2.4, 4.6):
        box(-1.6, 0, zz, 2.8, 2.4, 0.1, DARK(), 0.01); rail(-3.0, -0.2, -1.2, zz + 0.1)
    for zz in range(1, 14):
        box(-0.5, -0.9, zz * 0.5, 0.45, 0.05, 0.04, DARK(), 0)
    rod((-1.6, 0, 7.0), (2.0, 0, 7.0), 0.14, STEEL()); rod((2.0, 0, 7.0), (2.0, 0, 5.8), 0.14, STEEL())
    cyl(2.0, 0, 5.2, 0.55, 2.6, SS(), axis='X')
    cyl(2.4, 0, 1.2, 0.7, 2.4, SS(), axis='X'); rod((1.2, 0, 1.2), (-0.6, 0, 1.2), 0.12, mat('hotpipe', srgb('#C26E16'), 1, 0.3))
    cabinet(4.6, 0, 2.4)


@machine
def filler():
    pad(11.6, 3.2)
    conveyor(-5.6, 5.6, 0, 1.2, 1.2)
    def bottle(xx):
        b = cyl(xx, 0, 1.22, 0.22, 0.9, mat('pet', srgb('#D8E8F2'), 0, 0.05, glass=True), verts=20)
        cyl(xx, 0, 1.24, 0.19, 0.5, mat('juice', srgb('#F2B23A'), 0, 0.3), verts=20, bevel=0)
        cyl(xx, 0, 2.12, 0.1, 0.14, GREEN(), verts=16, bevel=0)
        return b
    items = []
    xx = -5.4
    while xx < 5.4:
        items.append(xx); xx += 0.9
    flow(-5.4, 5.4, 0, 1.22, 0.9, lambda xx: group(*[o for o in [bottle(xx)]]))
    box(0, 0.2, 2.6, 4.8, 2.2, 2.4, SS(), 0.08)
    box(0, -0.92, 2.9, 4.0, 0.02, 1.8, GLASS(), 0)
    sphere(0, 0.2, 5.0, 1.0, SS(), 0.5)
    heads = group(*[cyl(-1.5 + i, 0, 2.6, 0.12, 0.5, STEEL(), verts=12) for i in range(4)]); stamp(heads, 0.25)
    for xx in (-2.3, 2.3):
        box(xx, 0.2, 0.15, 0.2, 2.0, 2.45, DARK(), 0)


@machine
def gauge():
    pad(10.6, 3.8)
    box(-0.6, 0, 0.15, 7.6, 3.0, 1.0, DARK()); box(-0.6, 0, 1.15, 7.0, 2.6, 0.4, mat('granite', srgb('#4C5157'), 0, 0.3))
    br = group(box(-3.6, 0.2, 1.55, 0.35, 0.5, 3.4, FRAME()), box(2.4, 0.2, 1.55, 0.35, 0.5, 3.4, FRAME()), box(-0.6, 0.2, 4.95, 6.4, 0.6, 0.4, FRAME()))
    wave(br, 'location', 1, -0.6, 0.6)
    probe = group(box(-1.6, 0.2, 3.6, 0.6, 0.6, 1.4, STEEL()), cyl(-1.6, 0.2, 2.4, 0.06, 1.2, STEEL(), verts=10), sphere(-1.6, 0.2, 2.38, 0.1, RED()))
    wave(probe, 'location', 0, 0, 2.2)
    box(-0.6, 0, 1.55, 2.0, 1.2, 0.8, ORG())
    cabinet(4.4, 0, 2.6)


@machine
def exchanger():
    pad(10, 3.2)
    for xx in (-2.4, 2.4):
        box(xx, 0, 0.15, 0.8, 1.6, 1.4, DARK())
    cyl(0, 0, 2.6, 1.15, 7.6, SS(), axis='X', verts=64)
    for xx in (-3.8, 3.8):
        cyl(xx, 0, 2.6, 1.3, 0.25, STEEL(), axis='X', verts=64)
    rod((-2.0, 0, 3.6), (-2.0, 0, 5.0), 0.2, mat('hotpipe', srgb('#C26E16'), 1, 0.3)); rod((-2.0, 0, 5.0), (-5.6, 0, 5.0), 0.2, mat('hotpipe', srgb('#C26E16'), 1, 0.3))
    rod((2.0, 0, 1.6), (2.0, 0, 0.6), 0.2, BLUE()); rod((2.0, 0, 0.6), (5.6, 0, 0.6), 0.2, BLUE())


@machine
def conveyor_():
    pass


def build(key):
    reset()
    if key == 'robot':
        pad(11, 3.6)
        fence = mat('fence', srgb('#E2B12C'), 0.3, 0.5)
        box(0, 1.6, 0, 10.6, 0.04, 3.0, mat('mesh', srgb('#C9CED3'), 0.6, 0.5, alpha=0.3), 0); rod((-5.3, 1.6, 3.0), (5.3, 1.6, 3.0), 0.04, fence)
        box(2.2, 0, 0.15, 4.0, 1.8, 1.2, DARK()); box(2.2, 0, 1.35, 3.0, 1.4, 0.4, STEEL()); box(2.2, 0, 1.75, 1.6, 0.8, 0.5, FRAME())
        robot(-1.4, 0.2, -1, 3.2)
        cabinet(-5.0, 0, 2.6)
    elif key == 'conveyor':
        pad(11.4, 2.8); conveyor(-5.4, 5.4, 0, 1.2, 1.4)
        flow(-5.2, 5.2, 0, 1.22, 0.8, lambda xx: nuggets(xx, 0, 1.22, mat('grain', srgb('#D99A34'), 0, 0.7), 4, 0.25, 0.14)[0])
    else:
        M[key]()


def fit_camera(pad=1.1):
    """zoom and shift the camera so the whole machine (all frames) fits, never closer than the standard scale"""
    import mathutils
    sc = bpy.context.scene; cam = sc.camera; inv = cam.matrix_world.inverted(); xs, ys = [], []
    for f in (1, FRAMES // 2 + 1):
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        for o in sc.objects:
            if o.type not in ('MESH', 'CURVE') or getattr(o, 'is_shadow_catcher', False):
                continue
            ev = o.evaluated_get(dg)
            for c in ev.bound_box:
                v = inv @ (ev.matrix_world @ mathutils.Vector(c)); xs.append(v.x); ys.append(v.y)
    sc.frame_set(1)
    asp = RES[0] / RES[1]; w = max(max(xs) - min(xs), (max(ys) - min(ys)) * asp) * pad
    cam.data.ortho_scale = max(15.5, w)
    cam.data.shift_x = (max(xs) + min(xs)) / 2 / cam.data.ortho_scale
    cam.data.shift_y = (max(ys) + min(ys)) / 2 / cam.data.ortho_scale


_NODETAIL = {'concrete', 'safetyline', 'glass', 'screen', 'carton', 'belt', 'sand', 'rock', 'clinker', 'ore', 'veg', 'rubber', 'melt', 'hot',
             'mesh', 'cord', 'calsheet', 'rubbersheet', 'greentyre', 'plyroll', 'cementbag', 'steamcloud', 'milk', 'flask', 'lamp', 'seam', 'plate'}


def _moved(o, loc):
    """True if the part was moved or turned after it was made (its geometry may have the location baked in, so 0 also counts as in place)"""
    off = min((o.location - mathutils.Vector(loc)).length, o.location.length)
    return off > 1e-3 or any(abs(a) > 1e-4 for a in o.rotation_euler)


def detail_pass():
    """real-machine detail on static parts: sheet-metal panel seams on big boxes, flanges and bolt circles on big vertical vessels,
    one nameplate per machine"""
    seam = mat('seam', srgb('#222527'), 0.4, 0.6); plate = mat('plate', srgb('#C8CBCC'), 0.9, 0.3); bolt = mat('bolt', srgb('#7E858B'), 1.0, 0.4)
    best = None
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH' and 'kind' in o and o.parent is None and not o.animation_data]:
        mn = o.active_material.name.split('.')[0] if o.active_material else ''
        if mn in _NODETAIL:
            continue
        if o['kind'] == 'box':
            x, y, z, sx, sy, sz = o['dims']
            if _moved(o, (x, y, z + sz / 2)) or sz < 1.2 or max(sx, sy) < 1.6:
                continue
            for i in range(1, int(sx / 1.3) + 1):
                box(x - sx / 2 + i * sx / (int(sx / 1.3) + 1), y - sy / 2 - 0.006, z + 0.06, 0.035, 0.014, sz - 0.12, seam, 0)
            for i in range(1, int(sy / 1.3) + 1):
                box(x + sx / 2 + 0.006, y - sy / 2 + i * sy / (int(sy / 1.3) + 1), z + 0.06, 0.014, 0.035, sz - 0.12, seam, 0)
            box(x, y - sy / 2 - 0.006, z + sz - 0.16, sx - 0.08, 0.014, 0.03, seam, 0)
            if best is None or sx * sz > best[3] * best[5]:
                best = (x, y, z, sx, sy, sz)
        elif o['kind'] == 'cylZ':
            x, y, z, r, h = o['dims']
            if _moved(o, (x, y, z + h / 2)) or r < 0.8 or h < 0.9:
                continue
            m = o.active_material
            for zz in (z + 0.08, z + h - 0.08):
                torus(x, y, zz, r + 0.025, 0.045, m)
            n = int(math.tau * r / 0.32)
            for k in range(n):
                a = math.tau * k / n
                cyl(x + (r + 0.05) * math.cos(a), y + (r + 0.05) * math.sin(a), z + h - 0.16, 0.03, 0.05, bolt, verts=6, bevel=0)
            rod((x, y - r - 0.012, z + 0.15), (x, y - r - 0.012, z + h - 0.15), 0.012, seam)
    if best:
        x, y, z, sx, sy, sz = best
        box(x - sx / 2 + 0.55, y - sy / 2 - 0.012, z + sz * 0.62, 0.55, 0.02, 0.32, plate, 0.005)
        for dx in (-0.22, 0.22):
            for dz in (0.04, 0.28):
                cyl(x - sx / 2 + 0.55 + dx, y - sy / 2 - 0.025, z + sz * 0.62 + dz, 0.015, 0.01, bolt, axis='Y', verts=6, bevel=0)


def render(key):
    build(key); detail_pass(); fit_camera()
    d = os.path.join(OUT, key); os.makedirs(d, exist_ok=True)
    bpy.context.scene.render.filepath = os.path.join(d, '')
    bpy.ops.render.render(animation=True)


sys.modules['machines'] = sys.modules[__name__]          # let stages.py share this module's parts and registry
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import stages  # noqa: E402,F401  (registers the stage-specific machines)

KEYS = ['rack', 'press', 'cnc', 'robot', 'oven', 'assembly', 'lab', 'truck', 'silo', 'mixer', 'coreShooter', 'mould', 'furnace', 'ladle', 'magnet',
        'caster', 'rolling', 'coil', 'extruder', 'tyre', 'camera', 'crusher', 'mill', 'cyclone', 'kiln', 'cooler', 'carton', 'tank', 'reactor',
        'column', 'filler', 'gauge', 'exchanger', 'conveyor',
        'muller', 'castInspect', 'shotBlast', 'eaf', 'ladleFurnace', 'reheat', 'coilInspect', 'rubberStore', 'banbury', 'calender', 'beadWinder',
        'curePress', 'tyreXray', 'vrm', 'blendSilo', 'cementLab', 'packer', 'centrifuge', 'fbd', 'chemLab', 'drumFill', 'tanker', 'dispense',
        'granulator', 'binBlender', 'tabletPress', 'panCoater', 'blister', 'pharmaLab', 'phe', 'separator', 'chiller', 'foodLab', 'coldStore',
        'paintLine', 'leakTest']
if 'line' in ARGS:                                        # one continuous line for an industry (line.py)
    import line  # noqa: E402
    line.render_line(ARGS['line'])
else:
    for k in (ARGS['keys'].split(',') if 'keys' in ARGS else KEYS):
        render(k)
