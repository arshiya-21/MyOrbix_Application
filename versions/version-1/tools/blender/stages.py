"""Stage-specific machines (one per process stage, by industry). Imported by machines.py, which provides the parts.
Every function builds one machine around the origin on the floor (Z 0), about 11 units wide, and animates it as a loop."""
import math

from machines import (REDLED, BELT, BLUE, CARD, CLINK, CONC, DARK, FRAME, GLASS, GREEN, HOT, LIGHT, LIME, MELT, ORG, RED, RUBBER, SAND, SCREEN, SS,
                      STEEL, WHITE, YEL, box, cabinet, cone, conveyor, cyl, flow, group, legs, mat, pad, pile, pulse, rail, rod, sphere, spin,
                      srgb, stair, stamp, torus, wave, worker, machine, nuggets, FRAMES)
import bpy

CASTING = lambda: mat('casting', srgb('#5B5F63'), 0.7, 0.62)
REFRACT = lambda: mat('refractory', srgb('#8A4B32'), 0.2, 0.8)
GRAPHITE = lambda: mat('graphite', srgb('#2A2C2E'), 0.4, 0.5)
BLACKRUB = lambda: mat('rubbersheet', srgb('#232629'), 0.0, 0.6)
PANEL = lambda: mat('panel', srgb('#F4F6F7'), 0.05, 0.45)
LABCOAT = lambda: mat('labcoat', srgb('#FFFFFF'), 0.0, 0.6)
CEMBAG = lambda: mat('cementbag', srgb('#B9B3A5'), 0.0, 0.85)
COLDBLUE = lambda: mat('coldblue', srgb('#5B8DC9'), 0.3, 0.4)
STEAM = lambda: mat('hotpipe', srgb('#C26E16'), 1, 0.3)


def incline(x1, z1, x2, z2, y=0.0, w=0.9, m=None, load=None):
    """inclined belt conveyor from (x1, z1) to (x2, z2) with legs; load = material for moving lumps"""
    L = math.hypot(x2 - x1, z2 - z1); a = math.atan2(z2 - z1, x2 - x1)
    b = box(0, 0, -0.1, L, w + 0.12, 0.2, m or DARK(), 0.03); b.location = ((x1 + x2) / 2, y, (z1 + z2) / 2 - 0.1); b.rotation_euler[1] = -a
    t = box(0, 0, 0, L - 0.1, w, 0.03, BELT(), 0); t.location = ((x1 + x2) / 2, y, (z1 + z2) / 2 + 0.02); t.rotation_euler[1] = -a
    for f in (0.25, 0.6, 0.92):
        xx = x1 + (x2 - x1) * f; zz = z1 + (z2 - z1) * f
        for yy in (y - w / 2, y + w / 2):
            cyl(xx, yy, 0, 0.05, zz - 0.15, DARK(), verts=10, bevel=0)
    rod((x1, y - w / 2 - 0.05, z1 + 0.5), (x2, y - w / 2 - 0.05, z2 + 0.5), 0.022, YEL())
    if load:
        lumps = []
        for i in range(int(L / 0.6)):
            f = i * 0.6 / L; lumps.append(sphere(x1 + (x2 - x1) * f, y, z1 + (z2 - z1) * f + 0.12, 0.14, load, 0.6))
        g = group(*lumps); g.keyframe_insert('location', frame=1)
        g.location = (0.6 * math.cos(a), 0, 0.6 * math.sin(a)); g.keyframe_insert('location', frame=FRAMES + 1)
        for fc in g.animation_data.action.fcurves:
            for k in fc.keyframe_points:
                k.interpolation = 'LINEAR'
            fc.modifiers.new('CYCLES')


def bench(x, y, w=3.0):
    box(x, y, 0.9, w, 1.0, 0.08, PANEL(), 0.02)
    for xx in (x - w / 2 + 0.15, x + w / 2 - 0.15):
        box(xx, y, 0, 0.1, 0.9, 0.9, DARK(), 0)


def lab_room(coat=None, instruments='gc'):
    pad(11, 3.6)
    box(-3.2, 0.6, 0.15, 3.2, 1.2, 2.6, PANEL()); box(-3.2, 0.0, 0.95, 2.8, 0.02, 1.4, GLASS(), 0)     # fume hood
    box(-3.2, 0.6, 2.75, 3.2, 1.2, 0.5, WHITE())
    for i in range(3):
        cyl(-4.0 + i * 0.7, 0.5, 1.0, 0.15, 0.5, mat('flask', srgb('#BFE3F2'), 0, 0.05, glass=True), verts=16)
    bench(1.2, 0.4, 5.0)
    if instruments == 'gc':
        for i, h in enumerate((1.0, 0.7, 0.9)):
            box(-0.4 + i * 1.2, 0.5, 0.98, 1.0, 0.8, h, WHITE()); box(-0.4 + i * 1.2, 0.09, 1.2, 0.6, 0.02, 0.3, SCREEN(), 0)
    elif instruments == 'gas':                                               # chemical lab: gas chromatographs, titrator, gas cylinder rack
        for i, h in enumerate((1.0, 0.9)):
            box(-0.4 + i * 1.3, 0.5, 0.98, 1.1, 0.8, h, WHITE()); box(-0.4 + i * 1.3, 0.09, 1.2, 0.6, 0.02, 0.3, SCREEN(), 0)
        box(2.0, 0.5, 0.98, 0.5, 0.5, 0.4, WHITE()); cyl(2.0, 0.5, 1.38, 0.04, 0.8, GLASS(), verts=8)
        for i, m in enumerate((GREEN(), BLUE(), mat('gasgrey', srgb('#8C959C'), 0.3, 0.4))):
            cyl(-1.2 + i * 0.4, 1.6, 0.15, 0.16, 2.0, m, verts=16); sphere(-1.2 + i * 0.4, 1.6, 2.15, 0.16, m)
    elif instruments == 'hplc':                                              # pharma QC: HPLC stacks, dissolution tester, balance enclosure
        for xx in (-0.6, 0.4):
            for k in range(4):
                box(xx, 0.5, 0.98 + k * 0.32, 0.8, 0.7, 0.3, WHITE(), 0.02)
            box(xx, 0.14, 1.9, 0.5, 0.02, 0.12, SCREEN(), 0)
        box(1.8, 0.5, 0.98, 1.4, 0.8, 0.5, WHITE())
        for k in range(6):
            cyl(1.3 + (k % 3) * 0.5, 0.3 + (k // 3) * 0.4, 1.48, 0.15, 0.35, GLASS(), verts=16)
        box(1.8, 0.5, 2.1, 1.4, 0.3, 0.25, WHITE()); 
    elif instruments == 'food':                                              # dairy QC: milk analyser, incubator, microscope, sample rack
        box(-0.4, 0.5, 0.98, 1.0, 0.7, 0.8, WHITE()); box(-0.4, 0.14, 1.45, 0.5, 0.02, 0.25, SCREEN(), 0)
        box(0.9, 0.5, 0.98, 1.0, 0.8, 1.2, WHITE()); box(0.9, 0.09, 1.08, 0.8, 0.02, 1.0, GLASS(), 0)
        for k in range(3):
            box(0.9, 0.5, 1.3 + k * 0.3, 0.8, 0.6, 0.03, STEEL(), 0)
        box(2.0, 0.5, 0.98, 0.4, 0.4, 0.08, DARK()); cyl(2.0, 0.6, 1.06, 0.05, 0.5, DARK(), verts=8); cyl(2.0, 0.45, 1.4, 0.07, 0.3, WHITE(), verts=12)
        for k in range(6):
            cyl(-1.0 + k * 0.14, 0.0, 0.98, 0.05, 0.22, mat('milk', srgb('#F7F4EC'), 0, 0.3), verts=10)
    else:                                                                    # X-ray analyser and pellet press
        box(-0.2, 0.5, 0.98, 1.6, 0.9, 1.1, WHITE()); lid = box(-0.2, 0.5, 2.08, 1.4, 0.8, 0.12, mat('lidgrey', srgb('#9AA5B0'), 0.3, 0.4))
        wave(lid, 'rotation_euler', 0, 0, -0.5)
        box(1.4, 0.5, 0.98, 0.8, 0.6, 1.2, FRAME()); r = cyl(1.4, 0.5, 1.6, 0.1, 0.4, STEEL()); stamp(r, 0.2)
    box(3.0, 0.7, 0.98, 1.2, 0.1, 0.8, DARK()); box(3.0, 0.64, 1.08, 1.0, 0.02, 0.6, SCREEN(), 0)
    worker(2.4, -0.6, coat or LABCOAT(), mat('cap', srgb('#FFFFFF'), 0, 0.5))
    cabinet(5.0, 0.4, 2.2, 0.8)


def truck_cab(x, y=0.0, col=None):
    box(x, y, 0.75, 1.8, 2.2, 2.2, col or WHITE(), 0.18); box(x + 0.4, y, 2.95, 1.0, 2.1, 0.55, col or WHITE(), 0.2)
    box(x + 0.92, y, 1.75, 0.02, 1.9, 1.0, GLASS(), 0); box(x + 1.0, y, 0.55, 0.25, 2.2, 0.45, STEEL(), 0.04)
    for yy in (-0.7, 0.7):
        box(x + 1.0, yy, 1.2, 0.04, 0.35, 0.22, LIGHT(), 0)


def wheels(xs, y=0.95, r=0.62):
    for xx in xs:
        for yy in (-y, y):
            w = cyl(xx, yy, r, r, 0.38, RUBBER(), axis='Y'); h = cyl(xx, yy, r, r * 0.48, 0.42, STEEL(), axis='Y', verts=32)
            spin(group(w, h, pivot=(xx, yy, r)), 1, -0.5)


# ------------------------------------------------------------------ foundry
@machine
def muller():   # sand muller: round pan, two mulling wheels and ploughs turning, feed belt, water dosing
    pad(10.6, 4.2)
    cyl(0.6, 0, 0.15, 2.5, 0.9, DARK(), verts=64)
    cyl(0.6, 0, 1.05, 2.35, 1.1, mat('mullerpan', srgb('#7F9A88'), 0.6, 0.35), verts=64)
    cyl(0.6, 0, 1.9, 2.2, 0.06, SAND(), bevel=0)
    wheels_ = [cyl(0.6 + dx, 0, 2.5, 0.55, 0.5, STEEL(), axis='X') for dx in (-1.1, 1.1)]
    arms = [box(0.6, 0, 2.4, 2.8, 0.25, 0.2, DARK(), 0.02)] + [box(0.6, dy, 1.95, 0.15, 0.7, 0.4, STEEL(), 0) for dy in (-1.2, 1.2)]
    hub = cyl(0.6, 0, 2.0, 0.4, 1.0, DARK())
    spin(group(*wheels_, *arms, hub, pivot=(0.6, 0, 2.0)), 2, 1)
    cone(0.6, 0, 3.0, 0.5, 0.25, 0.8, mat('mullerpan', srgb('#7F9A88'), 0.6, 0.35))
    incline(-5.0, 0.8, -1.6, 3.6, 0, 0.8, None, SAND())
    cone(-1.4, 0, 3.4, 0.25, 0.7, 0.8, SS(), verts=4)
    rod((3.6, 0.4, 3.6), (1.8, 0.4, 3.6), 0.06, BLUE()); rod((3.6, 0.4, 3.6), (3.6, 0.4, 0.2), 0.06, BLUE())
    box(0.6, -2.4, 0.15, 1.0, 0.4, 0.8, DARK())
    cabinet(4.4, 0.4, 2.4, 1.0)


@machine
def castInspect():   # casting inspection: castings on a roller table, ultrasonic arm scanning, hardness tester, inspector at the screen
    pad(11, 3.8)
    box(-1.6, 0, 0.15, 6.6, 1.6, 0.7, DARK())
    for i in range(14):
        cyl(-4.6 + i * 0.46, 0, 0.95, 0.09, 1.4, STEEL(), axis='Y')
    def casting(xx):
        g = [cyl(xx, 0, 1.05, 0.55, 0.35, CASTING(), verts=32), cyl(xx, 0, 1.4, 0.25, 0.35, CASTING(), verts=24)]
        for a in range(4):
            g.append(box(xx + math.cos(a * 1.57) * 0.45, math.sin(a * 1.57) * 0.45, 1.05, 0.22, 0.22, 0.25, CASTING(), 0.03))
        return group(*g)
    flow(-4.6, 1.4, 0, 1.05, 1.5, casting)
    for xx in (-2.2, -0.4):
        box(xx, 0.7, 1.0, 0.2, 0.2, 2.6, FRAME())
    box(-1.3, 0.7, 3.6, 2.2, 0.3, 0.3, FRAME())
    probe = group(box(-1.3, 0.3, 2.6, 0.4, 0.5, 1.0, STEEL()), cyl(-1.3, 0.2, 1.9, 0.07, 0.7, DARK(), verts=12))
    wave(probe, 'location', 0, -0.6, 0.6)
    box(3.0, 0, 0.15, 1.2, 1.0, 1.2, FRAME()); box(3.0, 0.3, 1.35, 1.2, 0.4, 1.6, FRAME()); box(3.0, -0.1, 2.6, 0.8, 0.6, 0.4, FRAME())
    ind = cyl(3.0, -0.1, 2.0, 0.06, 0.6, STEEL(), verts=10); stamp(ind, 0.25)
    cyl(3.0, -0.1, 1.35, 0.4, 0.3, CASTING())
    box(4.6, 0.3, 0.15, 1.2, 0.8, 1.0, WHITE()); box(4.6, 0.6, 1.15, 1.0, 0.1, 0.8, DARK()); box(4.6, 0.54, 1.25, 0.8, 0.02, 0.6, SCREEN(), 0)
    worker(4.0, -0.7)


@machine
def shotBlast():   # shot blast: hanger monorail carries castings into a blast cabinet; dust collector; grinding cell with sparks
    pad(11, 3.8)
    box(-1.0, 0.2, 0.15, 3.6, 2.6, 4.0, mat('blastgrey', srgb('#6F7C88'), 0.4, 0.45))
    box(-1.0, -1.11, 1.0, 1.6, 0.02, 2.6, DARK(), 0)
    for i in range(3):
        cyl(-4.2 + i * 0.75, 0.6, 0.15, 0.32, 3.2, mat('filter', srgb('#B9C2CA'), 0.6, 0.4), verts=24)
    box(-3.45, 0.6, 3.35, 2.4, 0.9, 0.6, mat('blastgrey', srgb('#6F7C88'), 0.4, 0.45)); rod((-2.3, 0.6, 3.7), (-1.6, 0.6, 4.15), 0.18, STEEL())
    rod((-5.2, -0.4, 4.6), (5.0, -0.4, 4.6), 0.07, DARK())
    def hanger(xx):
        return group(rod((xx, -0.4, 4.6), (xx, -0.4, 3.2), 0.03, DARK()), cyl(xx, -0.4, 2.6, 0.45, 0.4, CASTING(), verts=24), box(xx, -0.4, 3.0, 0.5, 0.5, 0.3, CASTING(), 0.04))
    flow(1.2, 5.0, -0.4, 0, 1.9, hanger)
    box(3.6, 0.8, 0.15, 1.6, 1.0, 0.9, DARK()); cyl(3.6, 0.8, 1.05, 0.35, 0.25, CASTING())
    sp = sphere(3.4, 0.4, 1.3, 0.12, MELT()); pulse(MELT(), 10, 30)
    worker(2.9, 0.2, mat('overall', srgb('#2F5A8C'), 0, 0.6))


# ------------------------------------------------------------------ steel
@machine
def eaf():   # electric arc furnace: tilting platform, water-cooled shell, roof with three graphite electrodes on copper arms and masts, fume elbow
    pad(11.4, 4.8)
    box(-0.6, 0, 0.15, 6.2, 4.4, 0.9, DARK())                                                   # tilting platform
    for xx in (-2.6, 1.4):
        box(xx, -2.2, 0.15, 0.5, 0.1, 0.7, YEL(), 0.02)                                            # rocker
    cyl(-0.8, 0, 1.05, 2.15, 1.3, REFRACT(), verts=64)                                            # hearth shell
    for zz in (2.0, 2.3, 2.6):
        torus(-0.8, 0, zz, 2.2, 0.07, mat('coolpipe', srgb('#2F6DB5'), 0.5, 0.4))
    cyl(-0.8, 0, 2.35, 2.2, 0.45, mat('panels', srgb('#3C5873'), 0.6, 0.45), verts=64)          # water-cooled panels
    cyl(-0.8, 0, 2.8, 2.35, 0.22, DARK(), verts=64)                                               # roof ring
    sphere(-0.8, 0, 3.02, 2.2, mat('roof', srgb('#6E7780'), 0.5, 0.5), 0.22)
    box(-3.2, 0, 1.5, 0.7, 0.9, 0.55, REFRACT())                                                  # tap spout
    door = box(-0.8, -2.15, 1.55, 0.9, 0.12, 0.6, MELT(), 0.02)                                   # slag door glow
    for i, dy in enumerate((-0.75, 0.0, 0.75)):
        ym = dy * 1.7
        e = group(cyl(-0.6, dy, 3.0, 0.22, 3.4, GRAPHITE(), verts=24),
                  cyl(-0.6, dy, 6.0, 0.34, 0.5, STEEL(), verts=24),
                  rod((-0.6, dy, 6.25), (2.7, ym, 6.25), 0.2, mat('copperarm', srgb('#B8733A'), 0.9, 0.3)))
        wave(e, 'location', 2, 0.0, 0.25, i * 0.33)
        cyl(2.7, ym, 1.05, 0.28, 5.5, STEEL(), verts=20)                                          # electrode mast
        torus(-0.6, dy, 3.25, 0.3, 0.06, MELT())                                                  # arc glow at the port
        rod((2.7, ym, 6.0), (4.6, ym * 0.6, 4.2), 0.1, DARK())                                    # water-cooled cable
    pulse(MELT(), 6, 26)
    box(4.6, 0, 0.15, 1.4, 2.4, 4.0, mat('trafo', srgb('#9AA5AE'), 0.3, 0.5))                   # transformer house
    rod((-2.0, 0.9, 3.2), (-2.0, 0.9, 5.0), 0.45, STEEL()); rod((-2.0, 0.9, 5.0), (-4.6, 0.9, 5.0), 0.45, STEEL())   # fume elbow
    cyl(-4.6, 0.9, 0.15, 0.5, 5.3, STEEL(), verts=24)


@machine
def ladleFurnace():   # ladle furnace: ladle on a transfer car, roof with electrodes, argon stirring glow, alloy chute
    pad(11, 3.8)
    for yy in (-0.8, 0.8):
        box(0, yy, 0.15, 10.6, 0.15, 0.12, STEEL(), 0)
    box(-0.6, 0, 0.27, 3.2, 2.2, 0.6, YEL()); [cyl(xx, yy, 0.35, 0.25, 0.2, DARK(), axis='Y') for xx in (-1.8, 0.6) for yy in (-1.1, 1.1)]
    cone(-0.6, 0, 0.87, 1.2, 1.5, 2.6, REFRACT())
    torus(-0.6, 0, 3.47, 1.5, 0.1, DARK())
    cyl(-0.6, 0, 3.5, 1.35, 0.05, MELT(), bevel=0); pulse(MELT(), 12, 30)
    roof = group(cyl(-0.6, 0, 4.2, 1.6, 0.4, mat('roof', srgb('#5E6A75'), 0.5, 0.5)),
                 *[cyl(-0.6 + math.cos(a) * 0.5, math.sin(a) * 0.5, 3.8, 0.15, 3.0, GRAPHITE(), verts=20) for a in (1.57, 3.67, 5.76)])
    wave(roof, 'location', 2, 0, 0.2)
    box(2.4, 0, 0.15, 0.8, 0.8, 6.6, DARK()); box(1.3, 0, 6.2, 2.4, 0.4, 0.4, mat('arm', srgb('#8E99A4'), 0.8, 0.35))
    rod((-3.6, -0.4, 6.0), (-1.8, -0.4, 4.6), 0.22, STEEL()); cone(-3.8, -0.4, 6.0, 0.2, 0.7, 0.9, SS(), verts=4)
    cabinet(4.6, 0.4, 2.6, 1.0)


@machine
def reheat():   # walking beam reheat furnace: slabs in on a roller table, burners along the side, glowing slab out
    pad(11.6, 3.8)
    box(0, 0.3, 0.15, 6.0, 2.6, 2.8, REFRACT())
    box(0, 0.3, 2.95, 6.2, 2.8, 0.3, DARK())
    for i in range(6):
        for zz in (0.9, 2.0):
            cyl(-2.5 + i, -1.05, zz, 0.12, 0.35, BLUE(), axis='Y', verts=12); sphere(-2.5 + i, -1.24, zz, 0.07, HOT())
    for xx in (-3.05, 3.05):
        box(xx, -0.3, 0.9, 0.1, 1.2, 0.8, HOT(), 0)
    cyl(2.2, 1.0, 3.25, 0.35, 3.0, STEEL())
    for i in range(18):
        cyl(-5.4 + i * 0.64, -0.3, 0.75, 0.1, 1.5, STEEL(), axis='Y')
    flow(-5.6, -3.2, -0.3, 0.85, 1.8, lambda xx: box(xx, -0.3, 0.85, 1.4, 1.2, 0.35, mat('slabcold', srgb('#6B6560'), 0.6, 0.6), 0.02))
    flow(3.2, 5.6, -0.3, 0.85, 1.8, lambda xx: box(xx, -0.3, 0.85, 1.4, 1.2, 0.35, HOT(), 0.02))
    pulse(HOT(), 4, 10)


@machine
def coilInspect():   # coil inspection: strip runs from an uncoiler under a camera and light bar to a recoiler
    pad(11.6, 3.4)
    for xx, r in ((-4.2, 1.2), (4.2, 1.0)):
        box(xx, 0, 0.15, 1.6, 1.6, 0.9, DARK()); c = cyl(xx, 0, 1.05 + r, r, 1.2, mat('coilsteel', srgb('#BFC7CE'), 1, 0.22), axis='Y', verts=64); spin(c, 1, 0.25)
    box(0, 0, 1.75, 7.0, 1.1, 0.04, mat('coilsteel', srgb('#BFC7CE'), 1, 0.22), 0)
    for i in range(8):
        cyl(-2.8 + i * 0.8, 0, 1.6, 0.12, 1.3, STEEL(), axis='Y')
    for xx in (-1.2, 1.2):
        box(xx, 0, 0.15, 0.25, 1.6, 3.4, FRAME())
    box(0, 0, 3.55, 2.7, 1.6, 0.35, FRAME())
    box(0, -0.3, 3.3, 2.0, 0.3, 0.2, LIGHT(), 0); cam = box(0, 0.3, 3.0, 0.5, 0.5, 0.5, DARK()); wave(cam, 'location', 1, 0.3, -0.3)
    box(0, 1.6, 0.15, 1.2, 0.8, 1.0, WHITE()); box(0, 1.9, 1.15, 1.0, 0.1, 0.8, DARK()); box(0, 1.84, 1.25, 0.8, 0.02, 0.6, SCREEN(), 0)


# ------------------------------------------------------------------ tyre
@machine
def rubberStore():   # rubber bales on pallets, carbon black silo, weigh conveyor
    pad(11, 3.8)
    for i, (xx, zz) in enumerate(((-4.2, 0.15), (-3.0, 0.15), (-4.2, 0.9), (-3.0, 0.9), (-3.6, 1.65))):
        box(xx, 0.4, zz, 1.1, 0.9, 0.12, CARD(), 0.01); box(xx, 0.4, zz + 0.12, 1.0, 0.8, 0.6, mat('bale', srgb('#4A3B2C'), 0, 0.7), 0.12)
    cyl(1.6, 0.4, 2.6, 1.2, 3.4, mat('blacksilo', srgb('#3A3D41'), 0.5, 0.4), verts=48); cone(1.6, 0.4, 1.4, 0.2, 1.2, 1.2, mat('blacksilo', srgb('#3A3D41'), 0.5, 0.4))
    cone(1.6, 0.4, 6.0, 1.2, 0.1, 0.5, mat('blacksilo', srgb('#3A3D41'), 0.5, 0.4)); legs(0.8, 2.4, -0.4, 1.2, 2.6)
    conveyor(-1.6, 5.2, -0.8, 0.9, 1.0)
    flow(-1.4, 5.0, -0.8, 0.92, 1.4, lambda xx: box(xx, -0.8, 0.92, 0.8, 0.7, 0.4, mat('bale', srgb('#4A3B2C'), 0, 0.7), 0.1))
    box(4.0, -0.8, 0.15, 1.6, 1.4, 0.06, STEEL(), 0)


@machine
def banbury():   # internal mixer: tall mixing chamber with ram rising and falling, feed belt, two-roll mill with rubber sheet below
    pad(11, 4.0)
    box(-0.8, 0, 0.15, 2.8, 2.4, 3.4, mat('mixergreen', srgb('#4E7D5A'), 0.3, 0.4))
    box(-0.8, 0, 3.55, 1.8, 1.6, 2.0, mat('mixergreen', srgb('#4E7D5A'), 0.3, 0.4))
    ram = group(cyl(-0.8, 0, 5.55, 0.3, 1.4, STEEL()), box(-0.8, 0, 6.6, 0.9, 0.9, 0.4, DARK())); stamp(ram, 0.6)
    cyl(-0.8, 0, 6.95, 0.45, 1.2, DARK())
    incline(-5.4, 0.8, -1.8, 5.2, -0.2, 0.8, None, mat('bale', srgb('#4A3B2C'), 0, 0.7))
    box(2.2, 0, 0.15, 1.0, 1.8, 2.0, DARK()); box(4.6, 0, 0.15, 1.0, 1.8, 2.0, DARK())
    for zz, d in ((1.8, 1), (2.65, -1)):
        r = cyl(3.4, 0, zz, 0.4, 1.8, STEEL(), axis='Y'); spin(r, 1, 0.5 * d)
    box(3.4, -0.2, 2.2, 2.0, 1.2, 0.06, BLACKRUB(), 0)
    cyl(5.6, 0.6, 0.15, 0.5, 1.4, mat('motor', srgb('#4E7D5A'), 0.3, 0.4), axis='Z')


@machine
def calender():   # four-roll calender: cord fabric from a let-off through staggered rolls in open housings, rubberised sheet to a wind-up
    pad(12.4, 4.6)
    fr = mat('calframe', srgb('#3F6E9E'), 0.3, 0.4)
    for yy in (-1.55, 1.55):                                                                     # open roll housings
        box(0, yy, 0.15, 2.8, 0.8, 0.55, fr)
        for xx in (-1.15, 1.15):
            box(xx, yy, 0.7, 0.4, 0.55, 4.3, fr)
        box(0, yy, 5.0, 2.7, 0.6, 0.5, fr)
    for i, (xx, zz) in enumerate(((-0.45, 1.4), (0.45, 2.35), (-0.45, 3.3), (0.45, 4.25))):
        r = cyl(xx, 0, zz, 0.46, 2.6, mat('chromeroll', srgb('#D7DCE0'), 1, 0.12), axis='Y', verts=48); spin(r, 1, 0.5 if i % 2 else -0.5)
        cyl(xx, 0, zz, 0.2, 3.5, DARK(), axis='Y', verts=16)
    box(0, 2.5, 0.15, 1.6, 0.9, 1.4, GREEN()); cyl(0, 3.2, 0.8, 0.45, 0.8, GREEN(), axis='Y', verts=24)    # drive
    let = cyl(-4.4, 0, 1.4, 0.85, 2.2, mat('cord', srgb('#D8C9A0'), 0, 0.7), axis='Y', verts=48); spin(let, 1, -0.25)
    box(-4.4, 0, 0.15, 1.2, 2.6, 0.45, DARK())
    for yy in (-1.15, 1.15):
        box(-4.4, yy, 0.6, 0.25, 0.2, 0.8, DARK())
    wind = cyl(4.6, 0, 1.4, 0.85, 2.2, BLACKRUB(), axis='Y', verts=48); spin(wind, 1, -0.25)
    box(4.6, 0, 0.15, 1.2, 2.6, 0.45, DARK())
    for yy in (-1.15, 1.15):
        box(4.6, yy, 0.6, 0.25, 0.2, 0.8, DARK())
    for (a, b, m) in (((-3.6, 1.9), (-0.9, 2.8), mat('cord', srgb('#D8C9A0'), 0, 0.7)), ((0.9, 1.4), (3.8, 2.2), mat('calsheet', srgb('#3A3F44'), 0, 0.45))):
        sh = box(0, 0, 0, math.hypot(b[0] - a[0], b[1] - a[1]), 2.2, 0.04, m, 0); sh.location = ((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2)
        sh.rotation_euler[1] = -math.atan2(b[1] - a[1], b[0] - a[0])
    cabinet(-2.4, -1.9, 2.2, 0.9)


@machine
def beadWinder():   # bead making: wire creel, coating head, bead ring turning on the former
    pad(11, 3.8)
    for i in range(4):
        for zz in (0.6, 1.6):
            sp = cyl(-4.2 + i * 0.6, 0.4, zz, 0.25, 0.3, mat('copperwire', srgb('#B87333'), 1, 0.3), axis='Y'); spin(sp, 1, 1)
    box(-3.3, 0.4, 0.15, 2.6, 0.5, 2.2, FRAME()) if False else None
    rod((-2.4, 0.4, 1.4), (0.0, 0.2, 1.8), 0.02, STEEL())
    box(0.4, 0.2, 0.15, 1.2, 1.0, 1.8, DARK()); cyl(0.4, 0.2, 1.95, 0.3, 0.6, STEEL())
    box(3.0, 0.4, 0.15, 2.2, 1.6, 1.4, FRAME())
    ring = torus(3.0, -0.4, 2.8, 1.1, 0.12, mat('beadwire', srgb('#8C8F93'), 1, 0.3), axis='Y'); spin(ring, 1, 1)
    hub = cyl(3.0, 0.0, 2.8, 0.5, 0.6, DARK(), axis='Y'); spin(hub, 1, 1)
    cabinet(5.0, 0.4, 2.2, 0.9)


@machine
def curePress():   # twin curing press: lids lift and close over green tyres, steam lines
    pad(11, 4.0)
    for xx, ph in ((-2.2, 0.0), (2.2, 0.5)):
        box(xx, 0, 0.15, 3.6, 2.6, 1.2, mat('pressblue', srgb('#2F5A8C'), 0.3, 0.4))
        torus(xx, 0, 1.6, 0.9, 0.32, RUBBER())
        lid = group(cyl(xx, 0, 1.6, 1.4, 0.8, STEEL(), verts=48), sphere(xx, 0, 2.4, 1.4, STEEL(), 0.25))
        wave(lid, 'location', 2, 0, 1.4, ph)
        for yy in (-1.1, 1.1):
            box(xx, yy, 1.35, 0.3, 0.3, 3.4, mat('pressblue', srgb('#2F5A8C'), 0.3, 0.4))
        box(xx, 0, 4.6, 3.0, 2.6, 0.5, mat('pressblue', srgb('#2F5A8C'), 0.3, 0.4))
    rod((-4.4, 1.2, 0.6), (4.4, 1.2, 0.6), 0.1, STEAM())


@machine
def tyreXray():   # tyre X-ray cabinet: tyre turning inside behind a lead-glass window, conveyor in and out
    pad(11.4, 3.8)
    conveyor(-5.4, 5.4, 0, 1.0, 1.6)
    box(0, 0.2, 0.15, 4.0, 2.8, 4.2, mat('xraygrey', srgb('#DADFE3'), 0.2, 0.4))
    box(0, -1.21, 1.2, 2.4, 0.02, 2.2, mat('leadglass', srgb('#C7B26A'), 0, 0.05, glass=True), 0)
    t = torus(0, -0.2, 2.3, 0.85, 0.32, RUBBER(), axis='Y'); spin(t, 1, 0.5)
    box(-1.2, -1.22, 3.7, 0.5, 0.02, 0.45, YEL(), 0)
    for xx in (-3.6, 3.6):
        torus(xx, 0, 1.35, 0.7, 0.28, RUBBER())
    box(3.2, 1.8, 0.15, 1.2, 0.8, 1.0, WHITE()); box(3.2, 2.1, 1.15, 1.0, 0.1, 0.8, DARK()); box(3.2, 2.04, 1.25, 0.8, 0.02, 0.6, SCREEN(), 0)
    lamp = sphere(0, 0.2, 4.5, 0.15, mat('xraylamp', srgb('#E0352B'), 0, 0.3, emit=(srgb('#E0352B'), 6))); pulse(lamp.data.materials[0], 1, 10)


# ------------------------------------------------------------------ cement
@machine
def vrm():   # vertical roller mill: grinding table housing, rollers on hydraulic arms, classifier on top, feed belt
    pad(11, 4.4)
    box(0, 0, 0.15, 4.4, 3.6, 1.2, DARK())
    cyl(0, 0, 1.35, 2.0, 1.6, mat('vrmgrey', srgb('#8E9AA6'), 0.5, 0.4), verts=64)
    cone(0, 0, 2.95, 2.0, 1.3, 1.4, mat('vrmgrey', srgb('#8E9AA6'), 0.5, 0.4))
    cyl(0, 0, 4.35, 1.3, 1.2, mat('vrmgrey', srgb('#8E9AA6'), 0.5, 0.4)); cone(0, 0, 5.55, 1.3, 0.5, 0.6, STEEL())
    sep = cyl(0, 0, 6.15, 0.5, 0.5, GREEN()); spin(sep, 2, 1)
    for a in (0.6, 2.7):
        dx, dy = math.cos(a) * 2.2, math.sin(a) * 2.2
        box(dx, dy, 1.4, 0.8, 0.8, 1.4, YEL()); rod((dx, dy, 1.6), (dx, dy, 0.3), 0.15, STEEL())
    rod((1.0, 0, 5.4), (4.2, 0, 6.6), 0.4, STEEL()); rod((-1.0, 0, 2.0), (-4.4, 0, 2.0), 0.4, STEEL())
    incline(2.4, 0.6, 5.4, 2.4, -1.6, 0.7, None, mat('limestone', srgb('#B8B1A2'), 0, 0.9))


@machine
def blendSilo():   # blending silo: tall concrete silo, top house, bucket elevator tower, air slide
    pad(10, 4.0)
    cyl(-0.8, 0, 0.15, 2.4, 6.6, CONC(), verts=64)
    for zz in (1.8, 3.6, 5.4):
        torus(-0.8, 0, zz, 2.41, 0.03, mat('seam', srgb('#B7BAB0'), 0, 0.8))
    box(-0.8, 0, 6.75, 2.4, 2.0, 1.0, PANEL()); rail(-2.4, 0.8, -1.0, 6.75)
    box(2.6, 0, 0.15, 0.9, 0.9, 8.0, mat('elevator', srgb('#A9B4BE'), 0.5, 0.4))
    buckets = group(*[box(2.6, -0.48, 0.4 + i * 0.6, 0.5, 0.06, 0.25, YEL(), 0) for i in range(12)]); wave(buckets, 'location', 2, 0, 0.6)
    rod((2.6, 0, 8.2), (0.6, 0, 7.4), 0.2, STEEL())
    rod((1.6, -0.6, 0.6), (4.8, -0.6, 0.6), 0.25, STEEL()); box(4.8, -0.6, 0.15, 0.8, 0.8, 1.0, DARK())
    stair(-4.4, -1.4, 0.15, 2.0, 3.0)


@machine
def cementLab():
    lab_room(instruments='xrf')


@machine
def packer():   # rotary packer: spouts turning, filled bags on a belt to a truck loader
    pad(11.4, 4.0)
    box(-3.0, 0, 0.15, 1.6, 1.6, 2.2, DARK())
    turret = group(cyl(-3.0, 0, 2.35, 1.6, 1.4, mat('packer', srgb('#6D7B87'), 0.5, 0.4), verts=48),
                   *[cyl(-3.0 + math.cos(a) * 1.6, math.sin(a) * 1.6, 2.0, 0.12, 0.5, STEEL(), verts=12) for a in [i * 0.785 for i in range(8)]])
    spin(turret, 2, 0.125)
    cone(-3.0, 0, 3.75, 1.0, 0.4, 1.4, STEEL()); cyl(-3.0, 0, 5.15, 0.35, 1.5, STEEL())
    conveyor(-1.4, 5.4, -0.6, 1.0, 1.0)
    flow(-1.2, 5.2, -0.6, 1.02, 1.2, lambda xx: box(xx, -0.6, 1.02, 0.9, 0.55, 0.3, CEMBAG(), 0.12))
    for i, (xx, zz) in enumerate(((3.6, 0.15), (4.6, 0.15), (3.6, 0.45), (4.6, 0.45), (4.1, 0.75))):
        box(xx, 0.9, zz, 0.9, 0.55, 0.3, CEMBAG(), 0.12)


# ------------------------------------------------------------------ chemicals
@machine
def centrifuge():   # decanter centrifuge: bowl spinning inside a hinged cover on a base frame, belt guard, motor
    pad(11, 3.6)
    box(0, 0, 0.15, 7.6, 2.0, 0.9, DARK())
    bowl = cyl(-0.4, 0, 2.2, 0.8, 5.0, SS(), axis='X', verts=48); spin(bowl, 0, 2)
    cover = box(-0.4, 0, 1.6, 5.6, 1.9, 1.1, mat('covergrey', srgb('#B7C0C8'), 0.6, 0.35), 0.3)
    cover.location.y = 0.25
    box(3.4, 0, 1.05, 1.2, 1.8, 1.8, YEL())
    cyl(4.8, 0, 1.6, 0.6, 1.4, GREEN(), axis='X')
    rod((-4.4, 0, 2.2), (-2.9, 0, 2.2), 0.12, STEEL()); rod((-4.4, 0, 2.2), (-4.4, 0, 4.0), 0.12, STEEL())
    box(-1.6, 0, 0.15, 1.0, 1.0, 0.9, DARK()); pile(-1.6, -1.4, 0.6, 0.4, mat('cake', srgb('#D9D2BC'), 0, 0.9))


@machine
def fbd():   # fluid bed dryer: bowl on a trolley, expansion chamber, filter housing, air handling duct
    pad(10, 4.0)
    legs(-1.4, 1.4, -1.2, 1.2, 0.8, 0.12, SS())
    cone(0, 0, 0.8, 0.9, 1.2, 1.0, SS())
    cyl(0, 0, 1.8, 1.25, 2.0, SS(), verts=64); cone(0, 0, 3.8, 1.25, 1.5, 0.8, SS())
    cyl(0, 0, 4.6, 1.5, 1.4, SS(), verts=64); sphere(0, 0, 6.0, 1.5, SS(), 0.3)
    cyl(-0.6, -1.26, 2.6, 0.3, 0.05, mat('sight', srgb('#2E3A46'), 0, 0.05), axis='Y')
    swirl = group(*[sphere(math.cos(a) * 0.7, -1.27, 2.6 + math.sin(a) * 0.25, 0.05, mat('granule', srgb('#F2E6C8'), 0, 0.8)) for a in [i * 0.9 for i in range(7)]], pivot=(0, -1.27, 2.6))
    spin(swirl, 1, 1)
    rod((1.5, 0, 6.2), (4.0, 0, 6.2), 0.4, STEEL()); rod((4.0, 0, 6.2), (4.0, 0, 0.15), 0.4, STEEL())
    box(-3.8, 0, 0.15, 2.0, 1.6, 2.6, PANEL()); rod((-2.8, 0, 1.0), (-0.9, 0, 1.0), 0.3, STEEL())
    cabinet(4.6, -1.2, 2.2, 0.9)


@machine
def chemLab():
    lab_room(instruments='gas')


@machine
def drumFill():   # drum filling: lance fills drums on a weigh scale, roller conveyor, IBC tote waiting
    pad(11, 3.8)
    for i in range(12):
        cyl(-5.0 + i * 0.6, 0, 0.6, 0.1, 1.4, STEEL(), axis='Y')
    box(-1.6, 0, 0.15, 7.4, 1.5, 0.35, DARK())
    def drum(xx):
        return group(cyl(xx, 0, 0.72, 0.45, 1.3, BLUE(), verts=32), torus(xx, 0, 1.15, 0.46, 0.03, BLUE()), torus(xx, 0, 1.65, 0.46, 0.03, BLUE()))
    flow(-5.0, 1.6, 0, 0.72, 1.3, drum)
    box(0.4, 0, 0.15, 0.3, 0.3, 4.0, FRAME()); box(-0.4, 0, 3.9, 2.0, 0.4, 0.4, FRAME())
    lance = cyl(-0.9, 0, 2.2, 0.08, 1.7, SS(), verts=12); stamp(lance, 0.5)
    box(3.4, 0, 0.15, 1.8, 1.6, 0.15, CARD())
    box(3.4, 0, 0.3, 1.6, 1.5, 1.6, mat('ibc', srgb('#EEF1F2'), 0, 0.3)); box(3.4, 0, 0.3, 1.66, 1.56, 1.62, mat('cage', srgb('#9AA5B0'), 0.8, 0.4), 0)
    bpy.context.object.modifiers.new('w', 'WIREFRAME').thickness = 0.03
    cabinet(5.0, 0.4, 2.2, 0.8)


@machine
def tanker():   # road tanker: stainless barrel on a trailer behind a cab
    box(-1.6, 0, 0.55, 7.6, 1.9, 0.3, DARK())
    t = cyl(-2.0, 0, 2.0, 1.15, 6.4, SS(), axis='X', verts=64)
    for xx in (-5.2, 1.2):
        sphere(xx, 0, 2.0, 1.15, SS()).scale.x = 0.25
    for xx in (-3.6, -2.0, -0.4):
        torus(xx, 0, 2.0, 1.17, 0.04, STEEL(), axis='X')
    box(-2.0, 0, 3.15, 5.6, 0.5, 0.06, DARK(), 0); rail(-4.6, 0.6, 0, 3.2)
    truck_cab(3.0)
    wheels((-4.6, -3.4, 3.0))


# ------------------------------------------------------------------ pharma
@machine
def dispense():   # dispensing booth: downflow booth with HEPA panel, floor scale with an IBC bin, operator in cleanroom suit
    pad(10.6, 4.0)
    box(0, 0.8, 0.15, 6.0, 0.2, 4.0, PANEL()); box(-3.0, 0, 0.15, 0.2, 1.8, 4.0, PANEL()); box(3.0, 0, 0.15, 0.2, 1.8, 4.0, PANEL())
    box(0, 0, 4.15, 6.2, 1.8, 0.5, PANEL()); box(0, 0, 4.05, 5.4, 1.4, 0.1, LIGHT(), 0)
    box(-1.0, 0, 0.15, 2.0, 1.4, 0.1, STEEL(), 0)
    box(-1.0, 0, 0.25, 1.4, 1.1, 1.4, SS(), 0.08); cone(-1.0, 0, 0.25, 0.15, 0.55, 0.01, SS(), verts=4)
    box(1.4, 0.4, 0.15, 1.2, 0.6, 1.0, PANEL()); box(1.4, 0.4, 1.15, 0.9, 0.5, 0.06, STEEL(), 0)
    box(1.4, 0.75, 1.3, 0.8, 0.05, 0.5, SCREEN(), 0)
    worker(0.5, -0.4, LABCOAT(), mat('hood', srgb('#E9EEF5'), 0, 0.6))
    scoop = box(0.9, -0.4, 1.2, 0.3, 0.1, 0.06, STEEL(), 0); wave(scoop, 'location', 2, 1.2, 1.5)


@machine
def granulator():   # high-shear granulator: bowl with lid, impeller drive, chopper motor, discharge to a wet mill
    pad(10, 3.8)
    box(-0.6, 0, 0.15, 3.0, 2.4, 1.6, SS(), 0.1)
    cyl(-0.6, 0, 1.75, 1.3, 1.3, SS(), verts=64); sphere(-0.6, 0, 3.05, 1.3, SS(), 0.3)
    lid_motor = cyl(-0.6, 0, 3.4, 0.3, 0.5, DARK())
    rotor = group(*[box(-0.6, 0, 3.5, 0.1, 1.8, 0.06, STEEL(), 0)], pivot=(-0.6, 0, 3.5))
    spin(rotor, 2, 2)
    cyl(0.9, -0.8, 2.4, 0.3, 0.8, DARK(), axis='X')
    rod((0.6, 0, 1.4), (2.6, 0, 0.9), 0.25, SS()); cyl(3.0, 0, 0.15, 0.5, 1.0, SS()); cone(3.0, 0, 1.15, 0.5, 0.7, 0.4, SS())
    box(-4.0, 0, 0.15, 1.4, 1.0, 2.2, PANEL()); box(-4.0, -0.51, 1.4, 1.0, 0.02, 0.6, SCREEN(), 0)


@machine
def binBlender():   # IBC bin blender: stainless bin clamped in a cradle between two columns, tumbling end over end, guard rail, panel
    pad(10.4, 4.8)
    for xx in (-1.95, 1.95):
        box(xx, 0, 0.15, 0.8, 1.0, 3.3, PANEL())
        cyl(xx * 0.88, 0, 3.0, 0.3, 0.5, DARK(), axis='X', verts=24)
    box(2.9, 0, 0.15, 0.9, 1.0, 1.3, PANEL()); cyl(2.9, 0, 1.6, 0.35, 0.8, GREEN(), axis='X', verts=24)   # gear motor
    bin_ = group(box(0, 0, 2.9, 2.2, 2.2, 1.6, SS(), 0.12),
                 cone(0, 0, 1.9, 0.32, 1.55, 1.0, SS(), verts=4),
                 box(0, 0, 1.65, 0.45, 0.45, 0.25, DARK(), 0.03),
                 cyl(0, 0, 4.5, 0.45, 0.18, SS(), verts=32),
                 box(0, 0, 3.5, 2.36, 2.36, 0.22, DARK(), 0.03),
                 box(0, 0, 2.95, 2.36, 2.36, 0.12, DARK(), 0.03),
                 pivot=(0, 0, 3.0))
    spin(bin_, 0, 0.5)
    for yy in (-2.1, 2.1):
        rail(-3.6, 3.6, yy, 0.15)
    box(-4.2, -0.8, 0.15, 1.0, 0.6, 2.2, PANEL()); box(-4.2, -1.11, 1.4, 0.7, 0.02, 0.5, SCREEN(), 0)
    for i, m in enumerate((REDLED(), YEL(), LIME())):
        cyl(-4.2, -0.8, 2.5 + i * 0.16, 0.08, 0.14, m, verts=12, bevel=0)


@machine
def tabletPress():   # rotary tablet press: turret turning behind windows, feed hopper, tablets out of the chute
    pad(10, 3.8)
    box(0, 0, 0.15, 3.4, 2.6, 1.6, PANEL())
    box(0, 0, 1.75, 3.4, 2.6, 1.8, mat('pressclear', srgb('#E6ECF0'), 0, 0.05, glass=True), 0.05)
    tur = group(cyl(0, 0, 2.0, 1.0, 0.5, SS(), verts=48), *[cyl(math.cos(a) * 0.85, math.sin(a) * 0.85, 2.5, 0.06, 0.6, STEEL(), verts=10) for a in [i * 0.52 for i in range(12)]])
    spin(tur, 2, 0.5)
    box(0, 0, 3.55, 3.4, 2.6, 0.6, PANEL())
    cone(0.6, 0, 4.15, 0.2, 0.7, 1.0, SS())
    rod((1.8, -0.6, 1.9), (3.2, -0.6, 1.2), 0.12, SS())
    box(3.6, -0.6, 0.15, 1.0, 1.0, 1.0, SS(), 0.05)
    flow(1.9, 3.1, -0.6, 1.8, 0.3, lambda xx: sphere(xx, -0.6, 1.9 - (xx - 1.9) * 0.5, 0.07, WHITE(), 0.5))
    box(-3.2, 0, 0.15, 1.2, 1.0, 2.2, PANEL()); box(-3.2, -0.51, 1.4, 0.9, 0.02, 0.6, SCREEN(), 0)


@machine
def panCoater():   # pan coater: perforated drum turning in a cabinet, spray gun, inlet and exhaust ducts
    pad(10, 3.8)
    box(0, 0, 0.15, 4.4, 2.8, 3.4, PANEL())
    cyl(0, -1.41, 1.85, 1.2, 0.04, mat('pressclear', srgb('#E6ECF0'), 0, 0.05, glass=True), axis='Y', bevel=0)
    drum = group(cyl(0, -0.4, 1.85, 1.1, 1.6, mat('perforated', srgb('#C9D1D8'), 1, 0.4), axis='Y', verts=48),
                 *[sphere(math.cos(a) * 0.8, -1.2, 1.85 + math.sin(a) * 0.8, 0.08, mat('tablet', srgb('#E85A4F'), 0, 0.3)) for a in [3.6 + i * 0.25 for i in range(8)]],
                 pivot=(0, -0.4, 1.85))
    spin(drum, 1, 0.25)
    rod((-2.2, 0.6, 3.55), (-2.2, 0.6, 5.0), 0.35, STEEL()); rod((2.2, 0.6, 3.55), (2.2, 0.6, 5.0), 0.35, STEEL())
    box(3.6, 0, 0.15, 1.2, 1.0, 2.2, PANEL()); box(3.6, -0.51, 1.4, 0.9, 0.02, 0.6, SCREEN(), 0)


@machine
def blister():   # blister packer: foil reel turning, forming and sealing stations, blister strip moving to the cartoner
    pad(11.4, 3.6)
    box(-0.6, 0, 0.15, 8.4, 1.8, 1.4, PANEL())
    box(-0.6, 0, 1.55, 8.4, 1.4, 0.05, STEEL(), 0)
    for xx in (-2.6, 0.0):
        box(xx, 0, 1.6, 1.4, 1.4, 1.6, PANEL()); box(xx, -0.71, 2.0, 1.0, 0.02, 0.8, mat('pressclear', srgb('#E6ECF0'), 0, 0.05, glass=True), 0)
        h = box(xx, 0, 2.6, 1.0, 1.0, 0.4, STEEL()); stamp(h, 0.35)
    reel = cyl(-4.4, 0, 3.0, 0.9, 0.9, mat('foil', srgb('#D8DDE2'), 1, 0.15), axis='Y', verts=48); spin(reel, 1, 0.5)
    flow(-4.4, 2.4, 0, 1.62, 0.9, lambda xx: box(xx, 0, 1.6, 0.8, 1.0, 0.06, mat('blisterpack', srgb('#EEF2F5'), 0.4, 0.2), 0))
    box(4.4, 0, 0.15, 2.0, 1.8, 2.0, PANEL()); box(4.4, -0.91, 1.0, 1.4, 0.02, 0.8, SCREEN(), 0)


@machine
def pharmaLab():
    lab_room(instruments='hplc', coat=mat('cleanroom', srgb('#DCE8F5'), 0, 0.6))


# ------------------------------------------------------------------ food and dairy
@machine
def phe():   # plate heat exchanger: plate pack between frame plates, hot and cold lines, holding tube
    pad(10.6, 3.6)
    box(-3.0, 0, 0.15, 0.4, 1.6, 3.0, BLUE()); box(2.2, 0, 0.15, 0.4, 1.6, 3.0, BLUE())
    rod((-3.0, 0, 3.0), (3.6, 0, 3.0), 0.08, STEEL()); rod((-3.0, 0, 0.5), (3.6, 0, 0.5), 0.08, STEEL()); box(3.6, 0, 0.15, 0.3, 0.6, 3.0, DARK())
    for i in range(34):
        box(-2.7 + i * 0.14, 0, 0.55, 0.06, 1.4, 2.3, SS(), 0.01)
    for yy, zz, m in ((-0.4, 2.5, STEAM()), (0.4, 2.5, BLUE()), (-0.4, 1.0, STEAM()), (0.4, 1.0, BLUE())):
        rod((-3.2, yy, zz), (-4.6, yy, zz), 0.14, m)
    for i in range(5):                                                       # holding tube: stacked passes with U-bends
        zz = 0.6 + i * 0.45; xe = 4.9 if i % 2 else 4.1
        rod((4.1, 0.6, zz), (4.9, 0.6, zz), 0.08, SS())
        if i < 4:
            rod((xe, 0.6, zz), (xe, 0.6, zz + 0.45), 0.08, SS())
    for xx in (4.0, 5.0):
        cyl(xx, 0.6, 0.15, 0.05, 2.5, DARK(), verts=8, bevel=0)
    cyl(-4.8, 0, 0.15, 0.6, 1.4, SS())


@machine
def separator():   # centrifugal cream separator on a pedestal, outlet pipes; homogeniser block with pistons beside it
    pad(10.6, 3.6)
    cyl(-1.8, 0, 0.15, 1.0, 1.4, SS(), verts=48); cyl(-1.8, 0, 1.55, 1.25, 0.6, SS(), verts=48)
    top = cone(-1.8, 0, 2.15, 1.25, 0.4, 1.2, SS()); spin(top, 2, 1)
    cyl(-1.8, 0, 3.35, 0.25, 0.6, STEEL())
    for zz, m in ((3.0, WHITE()), (2.4, mat('cream', srgb('#F3E6B5'), 0, 0.3))):
        rod((-1.8, 0, zz), (-4.6, 0, zz), 0.1, SS())
    box(2.2, 0, 0.15, 3.0, 1.8, 1.6, SS(), 0.08); box(2.2, 0, 1.75, 3.0, 1.8, 0.4, BLUE())
    pist = group(*[cyl(1.2 + i, 0, 1.9, 0.15, 0.8, STEEL(), verts=12) for i in range(3)]); stamp(pist, 0.25)
    box(2.2, 0, 2.6, 2.6, 1.4, 0.6, SS(), 0.08)


@machine
def chiller():   # milk chiller: refrigeration skid with compressors, plate cooler and an insulated tank, glycol lines
    pad(10.6, 3.8)
    cyl(-2.4, 0, 0.15, 1.6, 3.4, SS(), verts=64); sphere(-2.4, 0, 3.55, 1.6, SS(), 0.3)
    agit = cyl(-2.4, 0, 4.0, 0.25, 0.4, DARK()); spin(agit, 2, 1)
    box(2.0, 0, 0.15, 4.0, 2.2, 0.5, DARK())
    for xx in (1.0, 2.4):
        cyl(xx, 0, 0.65, 0.5, 1.1, mat('compressor', srgb('#2F6DB5'), 0.4, 0.4), verts=32)
    box(3.6, 0, 0.65, 0.8, 1.6, 1.8, SS(), 0.04)
    fan = cyl(2.0, 0.9, 2.2, 0.55, 0.05, DARK(), axis='Y', bevel=0); blade = box(2.0, 0.86, 2.2, 1.0, 0.02, 0.12, STEEL(), 0)
    spin(group(blade, pivot=(2.0, 0.86, 2.2)), 1, 2)
    box(2.0, 1.0, 0.65, 2.6, 0.2, 2.2, mat('grille', srgb('#9AA5B0'), 0.6, 0.5))
    rod((-0.8, -0.6, 2.4), (1.4, -0.6, 2.4), 0.12, COLDBLUE()); rod((-0.8, -0.6, 1.6), (1.4, -0.6, 1.6), 0.12, COLDBLUE())


@machine
def foodLab():
    lab_room(instruments='food')


@machine
def coldStore():   # cold store: insulated panel room, rapid roll door going up and down, racking inside, forklift
    pad(11, 4.2)
    box(-0.8, 0.4, 0.15, 7.4, 3.0, 4.2, PANEL())
    for xx in [-4.0 + i * 0.9 for i in range(9)]:
        box(xx, -1.11, 0.15, 0.02, 0.02, 4.2, mat('seam', srgb('#C9CED3'), 0, 0.6), 0)
    box(-0.8, -1.12, 0.15, 2.2, 0.02, 3.0, mat('dark_in', srgb('#2A3A4E'), 0, 0.6), 0)
    door = box(-0.8, -1.16, 0.15, 2.3, 0.06, 3.0, mat('rolldoor', srgb('#E0352B'), 0.2, 0.4)); wave(door, 'location', 2, 1.65, 3.4)
    for zz in (0.8, 1.8):
        box(-0.8, -0.6, zz, 1.8, 0.6, 0.6, CARD(), 0.03)
    box(-3.2, -1.14, 3.2, 0.9, 0.02, 0.4, mat('frostsign', srgb('#5B8DC9'), 0, 0.5), 0)
    rod((2.8, 0.2, 4.35), (2.8, 0.2, 5.0), 0.3, mat('evap', srgb('#9AA5B0'), 0.6, 0.4))
    fl = group(box(4.0, -0.6, 0.3, 1.4, 1.1, 0.8, YEL(), 0.1), box(4.2, -0.6, 1.1, 0.9, 1.0, 1.3, YEL(), 0.08),
               box(3.2, -0.6, 0.05, 0.12, 0.8, 2.6, DARK(), 0), box(2.8, -0.6, 0.15, 0.9, 0.9, 0.7, CARD(), 0.03))
    wave(fl, 'location', 0, 0, -0.5)


# ------------------------------------------------------------------ automotive
@machine
def paintLine():   # pretreatment dip tanks with parts on a hanger conveyor dipping in, then the curing oven
    pad(11.6, 3.6)
    for xx, m in ((-3.8, BLUE()), (-1.6, mat('ecoat', srgb('#3A4A5C'), 0.2, 0.2))):
        box(xx, 0, 0.15, 2.0, 2.0, 1.4, SS(), 0.04); box(xx, 0, 1.5, 1.8, 1.8, 0.05, m, 0)
    rod((-5.6, 0, 4.2), (5.6, 0, 4.2), 0.08, DARK())
    for i, xx in enumerate((-3.8, -1.6)):
        part = group(rod((xx, 0, 4.2), (xx, 0, 2.6), 0.03, DARK()), box(xx, 0, 1.6, 1.0, 0.1, 1.0, mat('bodypart', srgb('#8E99A4'), 0.8, 0.4), 0.02))
        wave(part, 'location', 2, 0, 1.0, i * 0.5)
    box(3.0, 0, 0.15, 4.4, 2.4, 3.0, STEEL()); box(0.8, -0.2, 0.15, 0.1, 1.4, 2.4, HOT(), 0); pulse(HOT(), 3, 8)
    cyl(4.4, 0.6, 3.15, 0.3, 1.6, STEEL())


@machine
def leakTest():   # leak test machine: guarded enclosure, part on a fixture, clamps pressing, pressure readout
    pad(10.6, 3.6)
    box(-0.6, 0, 0.15, 4.4, 2.4, 1.2, DARK())
    box(-0.6, 0, 1.35, 4.4, 2.4, 2.6, mat('guard', srgb('#E6ECF0'), 0, 0.05, glass=True), 0.03)
    for xx in (-2.8, 1.6):
        box(xx, 0, 1.35, 0.1, 2.4, 2.6, FRAME(), 0)
    box(-0.6, 0, 3.95, 4.6, 2.6, 0.3, FRAME())
    box(-0.6, 0, 1.35, 2.0, 1.2, 0.3, STEEL()); cyl(-0.6, 0, 1.65, 0.6, 0.7, CASTING(), verts=32); box(-0.6, 0, 1.65, 1.6, 0.5, 0.4, CASTING(), 0.04)
    clamps = group(*[cyl(xx, 0, 2.6, 0.12, 0.8, STEEL(), verts=12) for xx in (-1.3, 0.1)], *[box(xx, 0, 3.4, 0.4, 0.4, 0.5, DARK()) for xx in (-1.3, 0.1)])
    stamp(clamps, 0.3)
    box(3.4, 0, 0.15, 1.4, 1.0, 2.2, WHITE()); box(3.4, -0.51, 1.5, 1.0, 0.02, 0.6, SCREEN(), 0)
    for i, m in enumerate((mat('redled', srgb('#E0352B'), 0, 0.3, emit=(srgb('#E0352B'), 4)), YEL(), LIME())):
        cyl(3.4, 0, 2.5 + i * 0.16, 0.08, 0.14, m, verts=12, bevel=0)
