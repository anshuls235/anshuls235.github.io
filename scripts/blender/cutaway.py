"""A320-family airliner, dissected, for section 02 of the portfolio (the cabin).

Run with Blender's Python (bpy 5.x):
  python scripts/blender/cutaway.py OUT_DIR [wide|tall|both] [--samples N] [--layers skin,frame,cabin]

Built to published A320 dimensions in metres: 37.57 m long, 35.8 m span,
3.95 m fuselage, frames every 533 mm (21 in), 30 rows of six seats at about a
29 in pitch, forward and aft holds with AKH containers. Neutral white and
slate paint, no airline's livery.

Three layers are rendered from one camera so the page can peel them in turn:
  skin   the aircraft whole
  frame  skin cut away: frames, stringers, floor beams, wing spars and ribs,
         the fan behind an opened cowl
  cabin  the same cut with the cabin fitted: seats, bins, lining, galleys,
         flight deck, and the holds loaded
seats-<view>.json holds where every seat's cushion lands in the picture, so
the page can light the seats that carry a skill.
"""
import bpy, bmesh, math, json, os, sys
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/cut"
VIEWS = (sys.argv[2] if len(sys.argv) > 2 else "both")
VIEWS = ["wide", "tall", "phone"] if VIEWS == "both" else VIEWS.split(",")
SAMPLES = int(sys.argv[sys.argv.index("--samples") + 1]) if "--samples" in sys.argv else 128
LAYERS = sys.argv[sys.argv.index("--layers") + 1].split(",") if "--layers" in sys.argv else ["skin", "frame", "cabin"]
SCALE = float(sys.argv[sys.argv.index("--scale") + 1]) if "--scale" in sys.argv else 1.0
os.makedirs(OUT, exist_ok=True)

L = 37.57
R = 1.975
FLOOR = -0.58          # cabin floor, top surface
NOSE_END, TAIL_START = 5.6, 28.6
FRAME = 0.5334
ROWS, ROW0, PITCH = 30, 7.7, 0.74
SEAT_Y = {"A": 1.43, "B": 0.97, "C": 0.51, "D": -0.51, "E": -0.97, "F": -1.43}
CUT_X = (4.2, 31.2)    # where the upper skin is cut away
HOLDS = [(7.6, 13.3), (19.6, 26.2)]


def section(x):
    """Radius and centre height of the fuselage at station x (nose = 0)."""
    if x < NOSE_END:
        t = max(0.0, x / NOSE_END)
        r = R * (1 - (1 - t) ** 2.25) ** 0.5
        return max(r, 0.004), -0.42 * (1 - t) ** 2
    if x > TAIL_START:
        t = min(1.0, (x - TAIL_START) / (L - TAIL_START))
        r = R * (1 - 0.9 * t ** 1.15)
        top = R * (1 - 0.06 * t * t)
        return max(r, 0.05), top - r
    return R, 0.0


def surf(x, th):
    """Point on the skin. th = 0 on top, 90 deg toward +y (the near side)."""
    r, zc = section(x)
    return Vector((x, r * math.sin(th), zc + r * math.cos(th)))


def cut(x, th, pad=0.0):
    """True where the skin is removed for the cutaway (th in degrees, 0..360)."""
    d = th % 360
    if CUT_X[0] + pad < x < CUT_X[1] - pad:
        if d >= 330 + pad * 20 or d <= 102 - pad * 20:
            return True
        for a, b in HOLDS:
            if a + pad < x < b - pad and 100 <= d <= 160 - pad * 20:
                return True
    return False


# --------------------------------------------------------------- scene
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.cycles.max_bounces = 6
    sc.cycles.transparent_max_bounces = 4
    sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Punchy"
    sc.view_settings.exposure = -0.2
    w = bpy.data.worlds.new("studio"); sc.world = w
    w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes["Background"]
    # a dark studio: brighter overhead, nearly black below, faint teal bounce
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    rp = nt.nodes.new("ShaderNodeValToRGB")
    rp.color_ramp.elements[0].position = 0.45; rp.color_ramp.elements[0].color = (0.004, 0.009, 0.010, 1)
    rp.color_ramp.elements[1].position = 0.9; rp.color_ramp.elements[1].color = (0.20, 0.24, 0.27, 1)
    nt.links.new(sep.outputs[2], rp.inputs[0]); nt.links.new(rp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.6
    return sc


def area(name, loc, target, size, energy, color, shape="RECTANGLE", size_y=None):
    d = bpy.data.lights.new(name, "AREA"); d.shape = shape; d.size = size
    if size_y:
        d.size_y = size_y
    d.energy = energy; d.color = color
    o = bpy.data.objects.new(name, d); bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).normalized().to_track_quat("-Z", "Y").to_euler()
    return o


def lights():
    area("key", (6, 26, 30), (18, 0, 0), 22, 42000, (1.0, 0.96, 0.9))
    area("fill", (40, -24, 12), (18, 0, 0), 18, 9000, (0.7, 0.85, 1.0))
    area("rim", (30, -6, -10), (18, 0, 0), 14, 2500, (0.6, 1.0, 0.92))
    area("top", (18, 0, 26), (18, 0, 0), 30, 16000, (0.95, 0.97, 1.0), size_y=8)
    area("cabin", (18, 0.2, 1.75), (18, 0.2, -1), 22, 1400, (1.0, 0.93, 0.82), size_y=1.6)


# --------------------------------------------------------------- materials
def mat(name, color, rough=0.5, metal=0.0, coat=0.0, emit=None, emit_s=0.0, spec=0.5):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Specular IOR Level"].default_value = spec
    if emit:
        b.inputs["Emission Color"].default_value = emit
        b.inputs["Emission Strength"].default_value = emit_s
    return m


def m_paint(name="paint", flat=None):
    """White top, slate belly, a thin teal line between; primer green inside."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    g = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(g.outputs["Position"], sep.inputs[0])
    rp = nt.nodes.new("ShaderNodeValToRGB"); e = rp.color_ramp.elements
    e[0].position = 0.0; e[0].color = (0.045, 0.085, 0.095, 1)
    e[1].position = 1.0; e[1].color = (0.82, 0.84, 0.85, 1)
    for p, c in ((0.392, (0.045, 0.085, 0.095, 1)), (0.396, (0.16, 0.9, 0.72, 1)), (0.405, (0.16, 0.9, 0.72, 1)), (0.409, (0.82, 0.84, 0.85, 1))):
        n = e.new(p); n.color = c
    mp = nt.nodes.new("ShaderNodeMapRange")
    mp.inputs[1].default_value = -2.2; mp.inputs[2].default_value = 2.2
    nt.links.new(sep.outputs[2], mp.inputs[0]); nt.links.new(mp.outputs[0], rp.inputs[0])
    # panel lines: faint, every frame
    wv = nt.nodes.new("ShaderNodeTexWave"); wv.bands_direction = "X"; wv.wave_profile = "SAW"
    wv.inputs["Scale"].default_value = 1.0
    sc = nt.nodes.new("ShaderNodeCombineXYZ")
    mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = 2 * math.pi / (20 * FRAME * 4)
    nt.links.new(sep.outputs[0], mul.inputs[0]); nt.links.new(mul.outputs[0], sc.inputs[0])
    nt.links.new(sc.outputs[0], wv.inputs["Vector"])
    ln = nt.nodes.new("ShaderNodeValToRGB"); ln.color_ramp.elements[0].position = 0.985; ln.color_ramp.elements[0].color = (1, 1, 1, 1)
    ln.color_ramp.elements[1].position = 1.0; ln.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1)
    nt.links.new(wv.outputs["Fac"], ln.inputs[0])
    bm = nt.nodes.new("ShaderNodeBump"); bm.inputs["Strength"].default_value = 0.25; bm.inputs["Distance"].default_value = 0.004
    nt.links.new(ln.outputs[0], bm.inputs["Height"])
    primer = (0.29, 0.36, 0.17, 1)
    mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"
    nt.links.new(g.outputs["Backfacing"], mx.inputs[0]); mx.inputs[7].default_value = primer
    if flat:
        mx.inputs[6].default_value = flat
    else:
        nt.links.new(rp.outputs[0], mx.inputs[6])
    nt.links.new(mx.outputs[2], b.inputs["Base Color"])
    rr = nt.nodes.new("ShaderNodeMix"); rr.data_type = "FLOAT"
    nt.links.new(g.outputs["Backfacing"], rr.inputs[0]); rr.inputs[2].default_value = 0.22; rr.inputs[3].default_value = 0.55
    nt.links.new(rr.outputs[0], b.inputs["Roughness"])
    b.inputs["Coat Weight"].default_value = 0.35; b.inputs["Coat Roughness"].default_value = 0.08
    nt.links.new(bm.outputs[0], b.inputs["Normal"])
    return m


M = {}


def materials():
    M["paint"] = m_paint()
    M["grey"] = m_paint("grey", (0.56, 0.58, 0.6, 1))
    M["primer"] = mat("primer", (0.27, 0.34, 0.15, 1), 0.42, 0.35)
    M["alu"] = mat("alu", (0.72, 0.73, 0.74, 1), 0.32, 1.0)
    M["dark"] = mat("dark", (0.02, 0.022, 0.025, 1), 0.45)
    M["glass"] = mat("window", (0.01, 0.015, 0.02, 1), 0.06, 0.0, 0.0, spec=0.9)
    M["floor"] = mat("floor", (0.07, 0.085, 0.09, 1), 0.8)
    M["carpet"] = mat("carpet", (0.05, 0.08, 0.09, 1), 0.95)
    M["seat"] = mat("seat", (0.045, 0.11, 0.125, 1), 0.85)
    M["seatback"] = mat("seatback", (0.11, 0.115, 0.12, 1), 0.5)
    M["head"] = mat("headrest", (0.74, 0.72, 0.66, 1), 0.8)
    M["lining"] = mat("lining", (0.78, 0.78, 0.76, 1), 0.55)
    M["bin"] = mat("bin", (0.84, 0.84, 0.82, 1), 0.4)
    M["cabinlight"] = mat("cabinlight", (1, 1, 1, 1), 0.5, emit=(0.55, 1.0, 0.9, 1), emit_s=6.0)
    M["galley"] = mat("galley", (0.6, 0.62, 0.63, 1), 0.35, 0.6)
    M["uld"] = mat("uld", (0.62, 0.63, 0.64, 1), 0.38, 1.0)
    M["uldside"] = mat("uldside", (0.5, 0.42, 0.22, 1), 0.6)
    M["fan"] = mat("fan", (0.34, 0.36, 0.38, 1), 0.25, 1.0)
    M["spinner"] = mat("spinner", (0.03, 0.035, 0.04, 1), 0.3)
    M["teal"] = mat("teal", (0.16, 0.9, 0.72, 1), 0.4)
    M["bag"] = [mat(f"bag{i}", c, r) for i, (c, r) in enumerate([((0.02, 0.025, 0.03, 1), 0.5), ((0.03, 0.06, 0.12, 1), 0.7), ((0.35, 0.09, 0.04, 1), 0.45), ((0.3, 0.16, 0.07, 1), 0.6), ((0.55, 0.53, 0.5, 1), 0.35)])]
    M["panel"] = mat("panel", (0.012, 0.014, 0.016, 1), 0.5)
    M["screen"] = mat("screen", (0.01, 0.01, 0.01, 1), 0.3, emit=(0.4, 0.9, 1.0, 1), emit_s=2.5)


# --------------------------------------------------------------- mesh helpers
def mesh_obj(name, verts, faces, m, smooth=True, coll=None):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me)
    (coll or bpy.context.collection).objects.link(o)
    if isinstance(m, list):
        for mm in m:
            me.materials.append(mm)
    else:
        me.materials.append(m)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return o


def box(name, size, loc, m, bevel=0.0, rot=(0, 0, 0), coll=None, segs=3):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x *= size[0]; v.co.y *= size[1]; v.co.z *= size[2]
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); (coll or bpy.context.collection).objects.link(o)
    o.location = loc; o.rotation_euler = rot
    me.materials.append(m)
    if bevel:
        mod = o.modifiers.new("b", "BEVEL"); mod.width = bevel; mod.segments = segs; mod.limit_method = "NONE"
        for p in me.polygons:
            p.use_smooth = True
    return o


def instance(src, name, loc, rot=(0, 0, 0), coll=None):
    o = bpy.data.objects.new(name, src.data)
    (coll or bpy.context.collection).objects.link(o)
    o.location = loc; o.rotation_euler = rot
    for md in src.modifiers:
        n = o.modifiers.new(md.name, md.type)
        for k in ("width", "segments", "limit_method"):
            if hasattr(md, k):
                setattr(n, k, getattr(md, k))
    return o


def coll(name):
    c = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(c); return c


# --------------------------------------------------------------- airframe
def plate(name, pts, thick, c, m=None):
    """A flat outline given in 3D, thickened and rounded: fin, stabiliser, sharklet."""
    vs = [Vector(p) for p in pts]
    bm = bmesh.new()
    for v in vs:
        bm.verts.new(v)
    bm.faces.new(bm.verts)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); c.objects.link(o); me.materials.append(m or M["paint"])
    s = o.modifiers.new("t", "SOLIDIFY"); s.thickness = thick; s.offset = 0
    b = o.modifiers.new("b", "BEVEL"); b.width = thick * 0.45; b.segments = 3
    for p in me.polygons:
        p.use_smooth = True
    return o


def skin(name, keep, m, c, nth=144, nxs=None):
    xs = nxs or [0.0005 + i * (L - 0.001) / 300 for i in range(301)]
    vs, fs = [], []
    for x in xs:
        for j in range(nth):
            vs.append(surf(x, 2 * math.pi * j / nth))
    for i in range(len(xs) - 1):
        for j in range(nth):
            a = i * nth + j; b = i * nth + (j + 1) % nth
            xm = (xs[i] + xs[i + 1]) / 2; thm = 360 * (j + 0.5) / nth
            if keep(xm, thm):
                fs.append((a, a + nth, b + nth, b))
    o = mesh_obj(name, vs, fs, m, coll=c)
    s = o.modifiers.new("t", "SOLIDIFY"); s.thickness = 0.012; s.offset = -1
    return o


def ring(name, x, depth, width, th0, th1, m, c, inset=0.0, steps=None):
    """A frame: a flat ring segment of the given depth (inward) at station x."""
    r, zc = section(x)
    th0, th1 = math.radians(th0), math.radians(th1)
    n = steps or max(4, int(abs(th1 - th0) / math.radians(4)))
    vs, fs = [], []
    for k in range(n + 1):
        t = th0 + (th1 - th0) * k / n
        for rr in (r - inset, r - inset - depth):
            for dx in (-width / 2, width / 2):
                vs.append((x + dx, rr * math.sin(t), zc + rr * math.cos(t)))
    for k in range(n):
        a = 4 * k; b = a + 4
        fs += [(a, a + 1, b + 1, b), (a + 2, b + 2, b + 3, a + 3), (a, b, b + 2, a + 2), (a + 1, a + 3, b + 3, b + 1)]
    return mesh_obj(name, vs, fs, m, smooth=False, coll=c)


def arcs(x, pad, test):
    """Angular spans (deg) at station x where test(x, th) is False."""
    spans, start = [], None
    for d in range(0, 361):
        ok = not test(x, d % 360, pad)
        if ok and start is None:
            start = d
        if (not ok or d == 360) and start is not None:
            spans.append((start, d)); start = None
    return spans


def airframe(cs, cf, cc, cr):
    # outer skin, whole and cut
    skin("skin_whole", lambda x, t: True, M["paint"], cs)
    skin("skin_cut", lambda x, t: not cut(x, t), M["paint"], cf)
    # cockpit and cabin windows on both skins (near-side ones vanish with the cut)
    win_src = box("win_src", (0.23, 0.02, 0.33), (0, 0, -50), M["glass"], bevel=0.07)
    for side in (1, -1):
        for k in range(46):
            x = 6.7 + k * FRAME
            if 9.2 < x < 9.9 or 14.5 < x < 15.3 or 25.3 < x < 26.1 or x > 28.9:
                continue
            th = 80 if side > 0 else 280
            p = surf(x, math.radians(th)) * 1.0
            p.y += 0.008 * side
            for c in ((cs, cf) if side < 0 else (cs,)):
                o = instance(win_src, f"win{side}{k}", p, (0, 0, 0), c)
                o.rotation_euler = (math.radians(-10 * side), 0, 0)
    # flight deck glazing
    # corners in (x, angle from the top): two front panes, the sliding side
    # window and the small one behind it, each side
    panes = [((2.02, 7), (2.72, 5), (2.92, 43), (2.22, 47)),
             ((2.80, 46), (3.52, 44), (3.52, 70), (2.98, 72)),
             ((3.60, 46), (4.02, 46), (4.02, 66), (3.60, 68))]
    for side in (1, -1):
        for k, q in enumerate(panes):
            vs, fs, N = [], [], 6
            for i in range(N + 1):
                for j in range(N + 1):
                    u, v = i / N, j / N
                    x = (1 - u) * (1 - v) * q[0][0] + u * (1 - v) * q[1][0] + u * v * q[2][0] + (1 - u) * v * q[3][0]
                    t = (1 - u) * (1 - v) * q[0][1] + u * (1 - v) * q[1][1] + u * v * q[2][1] + (1 - u) * v * q[3][1]
                    pnt = surf(x, math.radians(t * side))
                    r, zc = section(x)
                    n = (pnt - Vector((x, 0, zc))).normalized()
                    vs.append(pnt + n * 0.012)
            for i in range(N):
                for j in range(N):
                    a = i * (N + 1) + j
                    fs.append((a, a + N + 1, a + N + 2, a + 1) if side > 0 else (a, a + 1, a + N + 2, a + N + 1))
            for c in (cs, cf):
                mesh_obj(f"wsh{side}{k}{c.name}", vs, fs, M["glass"], coll=c)
    win_src.hide_render = True
    # frames every 21 in, stringers, all inside the skin
    for k in range(int(L / FRAME)):
        x = 1.2 + k * FRAME
        if x > L - 1.2:
            break
        # inside the cut the frames stop a little short of the cut edge, so
        # their ends show
        for a, b in arcs(x, 0, lambda xx, d, pad: cut(xx, d % 360, 0.0)):
            ring(f"fr{k}_{a}", x, 0.09, 0.035, a - 6, b + 6, M["primer"], cf)
        # the structure layer keeps every frame whole: the classic rib cage
        if CUT_X[0] < x < CUT_X[1]:
            ring(f"rc{k}", x, 0.09, 0.035, -2, 362, M["primer"], cr, steps=90)
    for j in range(0, 360, 10):
        xs = [x for x in [1.4 + i * 0.25 for i in range(int((L - 2.8) / 0.25))] if not cut(x, j, 0.0)]
        if not xs:
            continue
        runs, run = [], [xs[0]]
        for x in xs[1:]:
            if x - run[-1] > 0.3:
                runs.append(run); run = [x]
            else:
                run.append(x)
        runs.append(run)
        for n, rn in enumerate(runs):
            if len(rn) < 2:
                continue
            vs, fs = [], []
            for x in rn:
                r, zc = section(x); t = math.radians(j)
                for dr in (0.012, 0.045):
                    for dt in (-0.006, 0.006):
                        vs.append((x, (r - dr) * math.sin(t + dt), zc + (r - dr) * math.cos(t + dt)))
            for i in range(len(rn) - 1):
                a = 4 * i; b = a + 4
                fs += [(a, b, b + 1, a + 1), (a + 2, a + 3, b + 3, b + 2), (a, a + 2, b + 2, b)]
            mesh_obj(f"st{j}_{n}", vs, fs, M["primer"], smooth=False, coll=cf)
    # floor: panels, seat tracks and the beams under them
    box("floor", (CUT_X[1] - 3.4 - 0.2, 3.78, 0.03), ((CUT_X[1] + 3.4) / 2, 0, FLOOR - 0.015), M["floor"], coll=cf)
    for y in (1.66, 1.2, 0.74, -0.74, -1.2, -1.66):
        box(f"track{y}", (CUT_X[1] - 6.8, 0.03, 0.012), ((CUT_X[1] + 6.8) / 2, y, FLOOR + 0.006), M["alu"], coll=cf)
    for k in range(int((CUT_X[1] - 3.6) / FRAME)):
        x = 3.8 + k * FRAME
        box(f"beam{k}", (0.04, 3.8, 0.18), (x, 0, FLOOR - 0.12), M["primer"], coll=cf)
        for s in (1, -1):
            box(f"strut{k}{s}", (0.03, 0.03, 0.62), (x, s * 1.38, FLOOR - 0.45), M["primer"], rot=(math.radians(-14 * s), 0, 0), coll=cf)
    # hold floor and liners
    for a, b in HOLDS:
        box(f"holdfloor{a}", (b - a, 1.9, 0.02), ((a + b) / 2, 0, -1.68), M["floor"], coll=cf)
    # pressure bulkhead behind the cabin
    r, zc = section(31.4)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r * 1.25, location=(31.4 + r * 0.95, 0, zc), segments=48, ring_count=24)
    bh = bpy.context.active_object; bh.name = "bulkhead"; bh.data.materials.append(M["primer"])
    bh.scale = (0.35, 0.8, 0.8)
    bpy.ops.object.shade_smooth()
    for c0 in bh.users_collection:
        c0.objects.unlink(bh)
    cf.objects.link(bh)


def wing(cs, cf, side):
    """Low swept wing, 25 deg at quarter chord, 5 deg dihedral."""
    root_x, root_c, tip_c, semi = 12.4, 6.2, 1.55, 17.9
    sweep, dih = math.radians(27), math.radians(5.5)
    yr = 1.8
    def at(s, u, top):
        y = yr + (semi - yr) * s
        c = root_c + (tip_c - root_c) * s
        le = root_x + (y - yr) * math.tan(sweep)
        x = le + u * c
        th = 0.13 * c * (1 - 0.6 * s) * (1 if top else -0.45)
        z = -1.45 + (y - yr) * math.tan(dih) + th * 4 * u * (1 - u) ** 1.3
        return Vector((x, y * side, z))
    def surface(name, top, keep, c):
        vs, fs = [], []; NS, NU = 40, 24
        for i in range(NS + 1):
            for k in range(NU + 1):
                vs.append(at(i / NS, k / NU, top))
        for i in range(NS):
            for k in range(NU):
                if keep(i / NS, k / NU):
                    a = i * (NU + 1) + k; b = a + NU + 1
                    fs.append((a, b, b + 1, a + 1) if (top == (side > 0)) else (a, a + 1, b + 1, b))
        o = mesh_obj(name, vs, fs, M["grey"], coll=c)
        s = o.modifiers.new("t", "SOLIDIFY"); s.thickness = 0.01
        return o
    surface(f"wingT{side}", True, lambda s, u: True, cs)
    surface(f"wingB{side}", False, lambda s, u: True, cs)
    near = side > 0
    surface(f"wingTc{side}", True, (lambda s, u: not (0.1 < s < 0.82 and 0.12 < u < 0.7)) if near else (lambda s, u: True), cf)
    surface(f"wingBc{side}", False, lambda s, u: True, cf)
    if near:
        # front and rear spars, ribs
        for u in (0.14, 0.66):
            vs, fs = [], []
            for i in range(41):
                s = 0.05 + 0.85 * i / 40
                vs += [at(s, u, True), at(s, u, False)]
            for i in range(40):
                a = 2 * i; fs.append((a, a + 2, a + 3, a + 1))
            o = mesh_obj(f"spar{u}", vs, fs, M["primer"], smooth=False, coll=cf)
            o.modifiers.new("t", "SOLIDIFY").thickness = 0.03
        for i in range(24):
            s = 0.08 + 0.78 * i / 23
            vs, fs = [], []
            for k in range(13):
                u = 0.14 + 0.52 * k / 12
                vs += [at(s, u, True), at(s, u, False)]
            for k in range(12):
                a = 2 * k; fs.append((a, a + 2, a + 3, a + 1))
            o = mesh_obj(f"rib{i}", vs, fs, M["primer"], smooth=False, coll=cf)
            o.modifiers.new("t", "SOLIDIFY").thickness = 0.02
    # sharklet
    a, b = at(1, 0.0, True), at(1, 0.95, True)
    up = Vector((1.55, 0.32 * side, 2.35))
    pts = [a, b, b + up + Vector((0.15, 0, 0)), a + up + Vector((0.95, 0, 0))]
    for c in (cs, cf):
        plate(f"sharklet{side}{c.name}", pts, 0.08, c, M["grey"])
    return at


def engine(cs, cf, side, at):
    """Nacelle under the wing; on the near side the cowl is opened to show the fan."""
    y = 5.75 * side
    p = Vector((11.1, y, -2.35))
    def nacelle(name, c, opened):
        vs, fs = [], []; N = 48; xs = [i / 24 for i in range(25)]
        for t in xs:
            x = p.x + t * 4.4
            r = 1.12 * (0.93 + 0.07 * math.sin(math.pi * min(1, t * 1.6))) * (1 - 0.32 * max(0, t - 0.55) / 0.45)
            for j in range(N):
                a = 2 * math.pi * j / N
                vs.append((x, p.y + r * math.sin(a), p.z + r * math.cos(a)))
        for i in range(24):
            for j in range(N):
                a = i * N + j; b = i * N + (j + 1) % N
                ang = 360 * (j + 0.5) / N
                if opened and 0.08 < (i + 0.5) / 24 < 0.6 and (ang < 120 or ang > 330):
                    continue
                fs.append((a, b, b + N, a + N))
        o = mesh_obj(name, vs, fs, M["grey"], coll=c)
        s = o.modifiers.new("t", "SOLIDIFY"); s.thickness = 0.04
        return o
    nacelle(f"nac{side}", cs, False)
    nacelle(f"nacc{side}", cf, side > 0)
    # intake lip
    bpy.ops.mesh.primitive_torus_add(major_radius=1.05, minor_radius=0.09, location=(p.x, p.y, p.z), rotation=(0, math.pi / 2, 0), major_segments=64, minor_segments=12)
    lip = bpy.context.active_object; lip.data.materials.append(M["alu"]); bpy.ops.object.shade_smooth()
    for c0 in lip.users_collection:
        c0.objects.unlink(lip)
    cs.objects.link(lip); instance(lip, f"lipc{side}", lip.location, lip.rotation_euler, cf)
    # fan: 18 wide-chord blades and a spinner
    blades = []
    for k in range(18):
        a = 2 * math.pi * k / 18
        o = box(f"blade{side}{k}", (0.05, 0.3, 0.92), (p.x + 0.5, p.y + 0.55 * math.sin(a), p.z + 0.55 * math.cos(a)), M["fan"], bevel=0.02, coll=cs)
        o.rotation_euler = (-a, math.radians(35), 0)
        blades.append(o)
        instance(o, f"bladec{side}{k}", o.location, o.rotation_euler, cf)
    bpy.ops.mesh.primitive_cone_add(radius1=0.36, depth=0.7, location=(p.x + 0.25, p.y, p.z), rotation=(0, -math.pi / 2, 0), vertices=48)
    sp = bpy.context.active_object; sp.data.materials.append(M["spinner"]); bpy.ops.object.shade_smooth()
    for c0 in sp.users_collection:
        c0.objects.unlink(sp)
    cs.objects.link(sp); instance(sp, f"spc{side}", sp.location, sp.rotation_euler, cf)
    # core behind the fan, seen through the open cowl
    o = box(f"core{side}", (2.8, 1.0, 1.0), (p.x + 2.4, p.y, p.z), M["alu"], bevel=0.4, segs=6, coll=cf)
    # pylon
    o = box(f"pylon{side}", (4.4, 0.34, 0.5), (p.x + 2.7, p.y, p.z + 1.0), M["grey"], bevel=0.1, coll=cs)
    o.rotation_euler = (0, math.radians(-6), 0)
    instance(o, f"pylonc{side}", o.location, o.rotation_euler, cf)
    # exhaust plug
    bpy.ops.mesh.primitive_cone_add(radius1=0.42, depth=1.2, location=(p.x + 4.9, p.y, p.z), rotation=(0, math.pi / 2, 0), vertices=32)
    ex = bpy.context.active_object; ex.data.materials.append(M["dark"]); bpy.ops.object.shade_smooth()
    for c0 in ex.users_collection:
        c0.objects.unlink(ex)
    cs.objects.link(ex); instance(ex, f"exc{side}", ex.location, ex.rotation_euler, cf)


def tail(cs, cf):
    # fin: 5.9 m above the fuselage
    fin = [(29.2, 0, 1.6), (35.2, 0, 1.75), (37.2, 0, 7.55), (35.4, 0, 7.6)]
    for c in (cs, cf):
        plate("fin", fin, 0.32, c)
        # tip in teal, a quiet nod to the site
        t = box("fintip", (1.95, 0.34, 0.12), (36.35, 0, 7.58), M["teal"], bevel=0.04, coll=c)
        t.rotation_euler = (0, math.radians(-2), 0)
    for side in (1, -1):
        st = [(32.6, 1.0 * side, 0.85), (35.4, 6.2 * side, 1.25), (36.6, 6.2 * side, 1.25), (36.3, 1.0 * side, 0.9)]
        for c in (cs, cf):
            plate(f"stab{side}", st, 0.18, c)


# --------------------------------------------------------------- cabin
def cabin(cc):
    seat = {}
    # one seat built from parts, then instanced
    parts = []
    base = box("s_base", (0.44, 0.45, 0.12), (0, 0, 0.38), M["seat"], bevel=0.035)
    back = box("s_back", (0.09, 0.45, 0.68), (0.22, 0, 0.75), M["seat"], bevel=0.035, rot=(0, math.radians(-12), 0))
    shell = box("s_shell", (0.035, 0.46, 0.7), (0.285, 0, 0.75), M["seatback"], bevel=0.015, rot=(0, math.radians(-12), 0))
    head = box("s_head", (0.1, 0.3, 0.16), (0.26, 0, 1.03), M["head"], bevel=0.03, rot=(0, math.radians(-12), 0))
    leg = box("s_leg", (0.05, 0.05, 0.32), (0.02, 0, 0.16), M["alu"])
    arm = box("s_arm", (0.42, 0.05, 0.05), (0.02, 0.24, 0.6), M["seatback"], bevel=0.015)
    parts = [base, back, shell, head, leg, arm]
    for o in parts:
        o.hide_render = True; o.location.z -= 50
    pts = []
    for r in range(ROWS):
        x = ROW0 + r * PITCH + (0.45 if r >= 10 else 0) + (0.45 if r >= 12 else 0)
        for L_, y in SEAT_Y.items():
            p = Vector((x, y, FLOOR))
            for o in parts:
                q = o.location.copy(); q.z += 50
                n = instance(o, f"seat{r}{L_}{o.name}", p + q, o.rotation_euler, cc)
                n.hide_render = False
            for s in (1, -1):
                if (L_ in "AD" and s > 0) or (L_ in "CF" and s < 0) or L_ in "BE":
                    q = arm.location.copy(); q.z += 50; q.y *= s
                    n = instance(arm, f"arm{r}{L_}{s}", p + q, (0, 0, 0), cc); n.hide_render = False
            pts.append({"row": r + 1, "seat": L_, "p": (p + Vector((0.02, 0, 0.47)))})
    # overhead bins on the far side only, with a cabin light strip under them
    for k in range(10):
        x0 = ROW0 - 0.3 + k * 2.3
        box(f"bin{k}", (2.25, 0.62, 0.42), (x0 + 1.15, -1.46, 1.25), M["bin"], bevel=0.06, rot=(math.radians(18), 0, 0), coll=cc)
        box(f"binlight{k}", (2.2, 0.04, 0.03), (x0 + 1.15, -1.16, 1.02), M["cabinlight"], coll=cc)
    # far side lining with window reveals
    vs, fs = [], []
    for i, x in enumerate([ROW0 - 1.2 + i * 0.25 for i in range(96)]):
        for a in range(200, 300, 5):
            t = math.radians(a)
            vs.append((x, (R - 0.13) * math.sin(t), (R - 0.13) * math.cos(t)))
    na = len(range(200, 300, 5))
    for i in range(95):
        for j in range(na - 1):
            a = i * na + j; fs.append((a, a + na, a + na + 1, a + 1))
    mesh_obj("lining", vs, fs, M["lining"], coll=cc)
    for k in range(46):
        x = 6.7 + k * FRAME
        if x > 28.9:
            break
        p = surf(x, math.radians(280)) * 1.0
        p = Vector((x, -(R - 0.15), p.z))
        o = box(f"reveal{k}", (0.26, 0.05, 0.36), p, M["dark"], bevel=0.08, coll=cc)
    # galleys and lavatories fore and aft
    box("galleyF", (1.2, 1.4, 1.9), (5.9, -1.0, FLOOR + 0.95), M["galley"], bevel=0.04, coll=cc)
    box("lavF", (1.1, 1.1, 1.95), (5.9, 1.05, FLOOR + 0.98), M["lining"], bevel=0.04, coll=cc)
    box("galleyA", (1.0, 3.4, 1.9), (31.0, 0, FLOOR + 0.95), M["galley"], bevel=0.04, coll=cc)
    # carpet aisle
    box("aisle", (CUT_X[1] - 8.0, 0.5, 0.01), ((CUT_X[1] + 6.4) / 2 - 0.3, 0, FLOOR + 0.006), M["carpet"], coll=cc)
    # flight deck: two seats, a glareshield and displays
    for s in (1, -1):
        p = Vector((3.05, 0.5 * s, FLOOR + 0.05))
        for o in parts[:4]:
            q = o.location.copy(); q.z += 50
            n = instance(o, f"pilot{s}{o.name}", p + q, o.rotation_euler, cc); n.hide_render = False
    box("glare", (0.6, 1.9, 0.12), (2.15, 0, 0.62), M["panel"], bevel=0.04, coll=cc)
    box("mainpanel", (0.1, 1.9, 0.62), (2.3, 0, 0.25), M["panel"], bevel=0.02, rot=(0, math.radians(14), 0), coll=cc)
    for k, y in enumerate((-0.72, -0.36, 0.0, 0.36, 0.72)):
        box(f"dsp{k}", (0.012, 0.3, 0.24), (2.245, y, 0.3), M["screen"], rot=(0, math.radians(14), 0), coll=cc)
    box("pedestal", (0.9, 0.34, 0.5), (2.85, 0, FLOOR + 0.28), M["panel"], bevel=0.03, coll=cc)
    return pts


def holds(cc):
    """AKH containers (LD3-45: 1.56 x 1.53 x 1.14 m) and a few loose bags."""
    def akh(name, x):
        vs = [(-0.765, -0.78, 0), (0.765, -0.78, 0), (0.765, 0.78, 0), (-0.765, 0.78, 0),
              (-0.765, -0.78, 1.14), (0.765, -0.78, 1.14), (0.765, 0.78, 1.14), (-0.765, 0.78, 1.14)]
        bm = bmesh.new()
        # contoured: top corners chamfered to fit the lower lobe
        prof = [(-0.78, 0), (0.78, 0), (0.78, 0.55), (0.58, 1.14), (-0.58, 1.14), (-0.78, 0.55)]
        f0 = [bm.verts.new((-0.765, y, z)) for y, z in prof]
        f1 = [bm.verts.new((0.765, y, z)) for y, z in prof]
        bm.faces.new(f0[::-1]); bm.faces.new(f1)
        for i in range(len(prof)):
            j = (i + 1) % len(prof)
            bm.faces.new((f0[i], f0[j], f1[j], f1[i]))
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new(name, me); cc.objects.link(o)
        me.materials.append(M["uld"])
        o.location = (x, 0, -1.67)
        b = o.modifiers.new("b", "BEVEL"); b.width = 0.03; b.segments = 2
        # the curtain side, facing the open skin
        c = box(name + "door", (1.3, 0.01, 0.95), (x, 0.785, -1.67 + 0.5), M["uldside"], bevel=0.01, coll=cc)
        for k in range(5):
            box(f"{name}rib{k}", (0.02, 0.02, 1.0), (x - 0.62 + k * 0.31, 0.79, -1.12), M["alu"], coll=cc)
        return o
    i = 0
    for a, b in HOLDS:
        n = int((b - a) / 1.6)
        for k in range(n):
            if (i % 5) == 3:
                # an empty slot with loose bags instead
                for j, (dx, dy, dz, s) in enumerate(((0.0, 0.2, 0, (0.7, 0.45, 0.28)), (0.15, -0.35, 0, (0.6, 0.4, 0.3)), (-0.1, 0.1, 0.3, (0.55, 0.35, 0.25)))):
                    box(f"loose{i}{j}", s, (a + 0.85 + k * 1.6 + dx, dy, -1.67 + s[2] / 2 + dz), M["bag"][(i + j) % 5], bevel=0.05, rot=(0, 0, 0.3 * j), coll=cc)
            else:
                akh(f"akh{i}", a + 0.85 + k * 1.6)
            i += 1


# --------------------------------------------------------------- cameras
# name: (resolution, direction from the aircraft to the camera, screen-up hint,
#        lens, flip). The cut is on the starboard (+y) side; the wide picture is
# mirrored afterwards so the nose points left and the story reads left to right.
VIEWS_CFG = {
    "wide": ((1920, 1000), (-0.62, 0.66, 0.42), (0, 0, 1), 55, True),
    "tall": ((1080, 1560), (-0.55, 0.62, 0.56), (-0.97, 0, 0.25), 50, True),
    # phones: looking down from above the starboard side, nose up, so the
    # fuselage runs the full height and the page can pan along it
    "phone": ((1440, 3840), (0.0, 0.42, 1.0), (-1, 0, 0), 135, False),
}
# points that must stay in the picture: nose, tail, fin tip, wing tips, engines
HULL = [(0, 0, 0), (L, 0, 0.6), (37.3, 0, 7.6), (34.9, 0, 7.6), (35.8, 6.3, 1.3), (35.8, -6.3, 1.3),
        (21.6, 17.9, 0.3), (21.6, -17.9, 0.3), (23.2, 18.0, 2.2), (23.2, -18.0, 2.2),
        (11.0, 5.75, -3.5), (11.0, -5.75, -3.5), (15.6, 5.75, -3.3), (0.6, 0, -1.9), (20, 0, -2.2), (20, 0, 2.1)]


# on a phone the fuselage fills the height and the wing tips run off the sides
HULL_TALL = [(0, 0, 0), (0.6, 0, -1.9), (L, 0, 0.6), (37.3, 0, 7.6), (34.9, 0, 7.6), (35.8, 6.3, 1.3), (35.8, -6.3, 1.3),
             (12, 2.0, 0), (12, -2.0, 0), (25, 2.0, 0), (25, -2.0, 0), (20, 0, -2.2), (20, 0, 2.1)]


# phones: just the fuselage and fin, nose to tail; the wings run off the sides
HULL_PHONE = [(0, 0, 0), (0.6, 0, -1.9), (L, 0, 0.6), (37.3, 0, 7.6), (35.8, 0, 1.3),
              (8, 2.3, 0), (8, -2.3, 0), (30, 2.3, 0), (30, -2.3, 0)]


def set_camera(view, margin=0.035):
    (rx, ry), d, up, lens, _ = VIEWS_CFG[view]
    sc = bpy.context.scene
    cam = bpy.data.objects.get("cam")
    if not cam:
        cd = bpy.data.cameras.new("cam"); cam = bpy.data.objects.new("cam", cd); sc.collection.objects.link(cam)
    cam.data.lens = lens; cam.data.clip_end = 400
    sc.camera = cam
    sc.render.resolution_x = round(rx * SCALE); sc.render.resolution_y = round(ry * SCALE)
    sc.render.resolution_percentage = 100
    d = Vector(d).normalized(); f = -d
    right = f.cross(Vector(up)).normalized(); upv = right.cross(f).normalized()
    rot = Matrix((right, upv, -f)).transposed().to_4x4()
    tgt = Vector((18.5, 0, 0.5))
    hull = {"tall": HULL_TALL, "phone": HULL_PHONE}.get(view, HULL)
    if view == "phone":
        margin = 0.012
    # move the camera and the aim until the hull fills the frame with a margin
    for _ in range(40):
        dist = 60.0
        lo, hi = 20.0, 400.0
        for _ in range(30):
            dist = (lo + hi) / 2
            cam.matrix_world = Matrix.Translation(tgt + d * dist) @ rot
            bpy.context.view_layer.update()
            pts = [world_to_camera_view(sc, cam, Vector(p)) for p in hull]
            xs = [p.x for p in pts]; ys = [p.y for p in pts]
            fits = min(xs) > margin and max(xs) < 1 - margin and min(ys) > margin and max(ys) < 1 - margin
            if fits:
                hi = dist
            else:
                lo = dist
        cam.matrix_world = Matrix.Translation(tgt + d * hi) @ rot
        bpy.context.view_layer.update()
        pts = [world_to_camera_view(sc, cam, Vector(p)) for p in hull]
        cx = (min(p.x for p in pts) + max(p.x for p in pts)) / 2 - 0.5
        cy = (min(p.y for p in pts) + max(p.y for p in pts)) / 2 - 0.5
        if abs(cx) < 0.002 and abs(cy) < 0.002:
            break
        # shift the aim along the screen axes to centre the hull
        w = 2 * hi * math.tan(cam.data.angle / 2)
        sw = w if rx >= ry else w * rx / ry
        sh = sw * ry / rx
        tgt = tgt + right * cx * sw * 0.9 + upv * cy * sh * 0.9
    return cam


def flip(path):
    from PIL import Image
    im = Image.open(path); im.transpose(Image.FLIP_LEFT_RIGHT).save(path)


def main():
    sc = reset(); lights(); materials()
    cs, cf, cc, cr = coll("skin"), coll("frame"), coll("cabin"), coll("ribs")
    airframe(cs, cf, cc, cr)
    for side in (1, -1):
        at = wing(cs, cf, side)
        engine(cs, cf, side, at)
    tail(cs, cf)
    seats = cabin(cc)
    holds(cc)
    bpy.context.view_layer.update()
    show = {"skin": (cs,), "frame": (cf, cr), "cabin": (cf, cc)}
    marks = {"deck": (2.8, 0, 0.6), "cabin": (17, 0, 0.2), "holdF": (10.4, 0.7, -1.2), "holdA": (22.9, 0.7, -1.2),
             "wing": (19.5, 9.5, -0.9), "engine": (12.1, 5.75, -1.3), "frames": (27.5, 1.2, 1.3), "fin": (35.5, 0, 6.0)}
    for view in VIEWS:
        cam = set_camera(view)
        mirrored = VIEWS_CFG[view][4]
        def px(p):
            v = world_to_camera_view(sc, cam, Vector(p))
            return [round(1 - v.x if mirrored else v.x, 4), round(1 - v.y, 4)]
        json.dump({"view": view, "size": [sc.render.resolution_x, sc.render.resolution_y],
                   "seats": [{"row": s["row"], "seat": s["seat"], "at": px(s["p"])} for s in seats],
                   "marks": {k: px(p) for k, p in marks.items()}},
                  open(os.path.join(OUT, f"seats-{view}.json"), "w"), separators=(",", ":"))
        for layer in LAYERS:
            for c in (cs, cf, cc, cr):
                c.hide_render = c not in show[layer]
            sc.render.filepath = os.path.join(OUT, f"{view}-{layer}.png")
            bpy.ops.render.render(write_still=True)
            if mirrored:
                flip(sc.render.filepath)


main()
