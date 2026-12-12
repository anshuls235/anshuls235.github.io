"""
Builds Dubai's hero landmarks for the sky game in Blender and exports one glTF.

Run headless (Blender 4.2+ or the `bpy` module):
  blender -b -P scripts/blender/dubai_landmarks.py -- out.glb [--no-bake] [--preview dir]
  python -m ... (with `pip install bpy`): python scripts/blender/dubai_landmarks.py out.glb

Each landmark is one object named after its entry in the city index, modelled at
real scale around its own origin in three.js axes (x east, y up, z south), so the
game places it at the landmark's x/z. Surfaces carry:
  - material names the game maps to its own shaders (glass, steel, stone, led, ...),
  - UVs in metres (u around the facade, v up it), so floor lines and windows are
    drawn by the game at true size,
  - vertex colours = base colour x ambient occlusion baked by Cycles.
"""
import bpy, bmesh, math, sys, os, json
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
OUT = argv[0] if argv else "landmarks.glb"
BAKE = "--no-bake" not in argv
PREVIEW = argv[argv.index("--preview") + 1] if "--preview" in argv else None

TAU = math.tau

# Base colours (linear-ish sRGB hex), per material. The game picks the shading.
MATS = {
    "bk_glass": 0x9fb3c4,   # Burj Khalifa: reflective glass between stainless fins
    "bk_steel": 0xd9dee3,   # spire and terraces
    "glass_blue": 0x6f8fae,
    "glass_bronze": 0x8c7a66,
    "cayan": 0xc9ced2,      # white frame over grey glass
    "white": 0xf3f1ec,      # painted steel
    "sail": 0xf7f5f0,       # PTFE fabric
    "pod": 0xbfd3e0,        # wheel cabins
    "stone": 0xe6d6bd,      # light limestone
    "coral": 0xe6b096,      # Atlantis
    "teal": 0x3f8f92,       # Atlantis roofs
    "steel": 0xcfd6dc,      # stainless (Museum of the Future)
    "green": 0x5d7f3c,      # planted mound
    "sand": 0xd9c39a,
    "paving": 0xcabda8,
    "led": 0xf2f2f2,        # lines that light up at night
    "helipad": 0x2f8a5c,
}

def srgb(h):
    return tuple(((h >> s) & 255) / 255 for s in (16, 8, 0))

def V(x, y, z):
    """three.js axes -> Blender axes."""
    return Vector((x, -z, y))

class Builder:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.mats = []
        self.parts = []  # simple colliders: (kind, params)

    def mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def face(self, verts, uvs, m, smooth=True):
        try:
            f = self.bm.faces.new(verts)
        except ValueError:
            return None
        f.material_index = self.mi(m)
        f.smooth = smooth
        for l, uv in zip(f.loops, uvs):
            l[self.uv].uv = uv
        return f

    def loft(self, rings, mat, cap_top=True, cap_bottom=False, top_mat=None, edge_mats=None, smooth=True):
        """rings: [(pts [(x,z)...], y)], same count, CCW seen from above (three axes)."""
        vs = [[self.bm.verts.new(V(x, y, z)) for (x, z) in pts] for pts, y in rings]
        n = len(rings[0][0])
        for i in range(len(rings) - 1):
            pa, ya = rings[i]
            pb, yb = rings[i + 1]
            ua = ub = 0.0
            for j in range(n):
                k = (j + 1) % n
                da = math.dist(pa[j], pa[k])
                db = math.dist(pb[j], pb[k])
                m = edge_mats[j] if edge_mats else mat
                self.face([vs[i][j], vs[i][k], vs[i + 1][k], vs[i + 1][j]],
                          [(ua, ya), (ua + da, ya), (ub + db, yb), (ub, yb)], m, smooth)
                ua += da
                ub += db
        if cap_top:
            pts, y = rings[-1]
            self.face(list(vs[-1]), [(x, -z) for x, z in pts], top_mat or mat, False)
        if cap_bottom:
            pts, y = rings[0]
            self.face(list(reversed(vs[0])), [(x, -z) for x, z in reversed(pts)], top_mat or mat, False)
        return vs

    def prism(self, pts, y0, y1, mat, top_mat=None, rows=1, bottom=False):
        rings = [(pts, y0 + (y1 - y0) * i / rows) for i in range(rows + 1)]
        self.loft(rings, mat, True, bottom, top_mat)

    def tube(self, a, b, r0, r1=None, sides=8, mat="white", caps=True):
        """Cylinder between two points (three axes)."""
        r1 = r0 if r1 is None else r1
        a, b = Vector(a), Vector(b)
        d = (b - a)
        L = d.length
        if L < 1e-6:
            return
        d.normalize()
        up = Vector((0, 1, 0)) if abs(d.y) < 0.95 else Vector((1, 0, 0))
        u = d.cross(up).normalized()
        w = d.cross(u).normalized()
        ring = lambda c, r: [c + (u * math.cos(TAU * s / sides) + w * math.sin(TAU * s / sides)) * r for s in range(sides)]
        ra, rb = ring(a, r0), ring(b, r1)
        va = [self.bm.verts.new(V(*p)) for p in ra]
        vb = [self.bm.verts.new(V(*p)) for p in rb]
        circ = TAU * max(r0, r1) / sides
        for s in range(sides):
            t = (s + 1) % sides
            self.face([va[s], va[t], vb[t], vb[s]], [(s * circ, 0), ((s + 1) * circ, 0), ((s + 1) * circ, L), (s * circ, L)], mat)
        if caps:
            self.face(list(reversed(va)), [(0, 0)] * sides, mat, False)
            self.face(list(vb), [(0, 0)] * sides, mat, False)

    def ellipsoid(self, c, r, mat, seg=10, rings=6, hemi=False, smooth=True):
        cx, cy, cz = c
        rx, ry, rz = r
        top = []
        rows = []
        lat_end = (math.pi / 2) if hemi else math.pi
        for i in range(1, rings):
            phi = lat_end * i / rings
            rows.append([self.bm.verts.new(V(cx + rx * math.sin(phi) * math.cos(TAU * s / seg), cy + ry * math.cos(phi), cz + rz * math.sin(phi) * math.sin(TAU * s / seg))) for s in range(seg)])
        pole = self.bm.verts.new(V(cx, cy + ry, cz))
        for s in range(seg):
            t = (s + 1) % seg
            self.face([pole, rows[0][t], rows[0][s]], [(0, 0)] * 3, mat, smooth)
        for i in range(len(rows) - 1):
            for s in range(seg):
                t = (s + 1) % seg
                self.face([rows[i][s], rows[i][t], rows[i + 1][t], rows[i + 1][s]], [(s, i), (s + 1, i), (s + 1, i + 1), (s, i + 1)], mat, smooth)
        if hemi:
            # close the base ring at the equator
            eq = [self.bm.verts.new(V(cx + rx * math.cos(TAU * s / seg), cy, cz + rz * math.sin(TAU * s / seg))) for s in range(seg)]
            for s in range(seg):
                t = (s + 1) % seg
                self.face([rows[-1][s], rows[-1][t], eq[t], eq[s]], [(0, 0)] * 4, mat, smooth)
        else:
            bot = self.bm.verts.new(V(cx, cy - ry, cz))
            for s in range(seg):
                t = (s + 1) % seg
                self.face([bot, rows[-1][s], rows[-1][t]], [(0, 0)] * 3, mat, smooth)

    def finish(self):
        me = bpy.data.meshes.new(self.name)
        self.bm.normal_update()
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces[:])
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(material(m))
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob["parts"] = json.dumps(self.parts)
        return ob

_mats = {}
def material(name):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    r, g, b = srgb(MATS[name])
    bsdf.inputs["Base Color"].default_value = (r, g, b, 1)
    _mats[name] = m
    return m

# ---------- plan shapes (x, z) ----------
def rounded_rect(w, d, r, seg=4, rot=0.0):
    pts = []
    cs = [(w / 2 - r, d / 2 - r, 0), (-(w / 2 - r), d / 2 - r, 1), (-(w / 2 - r), -(d / 2 - r), 2), (w / 2 - r, -(d / 2 - r), 3)]
    for cx, cz, q in cs:
        for s in range(seg + 1):
            a = q * math.pi / 2 + (math.pi / 2) * s / seg
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    c, s_ = math.cos(rot), math.sin(rot)
    # three axes seen from above: CCW in (x, -z); our loft keeps any consistent order
    return [(x * c - z * s_, x * s_ + z * c) for x, z in pts]

def circle(r, n, ox=0.0, oz=0.0, rot=0.0):
    return [(ox + r * math.cos(rot + TAU * i / n), oz + r * math.sin(rot + TAU * i / n)) for i in range(n)]

def chamfer_square(w, c):
    h = w / 2
    return [(h, -h + c), (h, h - c), (h - c, h), (-h + c, h), (-h, h - c), (-h, -h + c), (-h + c, -h), (h - c, -h)]

def y_plan(L, hw, tip_seg=6, base_angle=-math.pi / 2):
    """Burj Khalifa's three-winged plan: wing lengths L[3] from the centre, half-width hw."""
    pts = []
    rc = hw / math.sin(math.pi / 3)
    for i in range(3):
        a = base_angle + i * TAU / 3
        d = (math.cos(a), math.sin(a))
        n = (-math.sin(a), math.cos(a))
        ca = a - math.pi / 3
        pts.append((rc * math.cos(ca), rc * math.sin(ca)))
        Li = max(L[i], hw * 1.8)
        c = (d[0] * (Li - hw), d[1] * (Li - hw))
        for s in range(tip_seg + 1):
            t = -math.pi / 2 + math.pi * s / tip_seg
            # slightly squared-off tip
            k = 0.86 + 0.14 * abs(math.cos(t)) ** 0.5
            x = math.cos(t) * hw * k
            y = math.sin(t) * hw
            pts.append((c[0] + d[0] * x + n[0] * y, c[1] + d[1] * x + n[1] * y))
    return pts

# ---------- landmarks ----------
def burj_khalifa():
    b = Builder("Burj Khalifa")
    b.prism(rounded_rect(190, 170, 40, 6), 0, 1.5, "paving")
    b.parts.append(["cyl", 0, 0, 62, 0, 600])
    steps = 27
    top = 585.0
    hs = [top * ((k + 1) / (steps + 1)) ** 0.93 for k in range(steps)]
    L = [66.0, 66.0, 66.0]
    end = 19.0
    dec = (L[0] - end) / 9
    y0 = 0.0
    for k in range(steps + 1):
        y1 = hs[k] if k < steps else top
        hw = 15.5 - 5.0 * (y0 / top)
        rows = max(1, round((y1 - y0) / 14))
        rings = []
        for r in range(rows + 1):
            y = y0 + (y1 - y0) * r / rows
            rings.append((y_plan(L, 15.5 - 5.0 * (y / top)), y))
        b.loft(rings, "bk_glass", True, False, "bk_steel")
        if k < steps:
            L[k % 3] -= dec
        y0 = y1
    # crown: the core rising through the last wings, then the spire
    core = [(circle(12.0 - 1.5 * i / 6, 18), top + i * 4) for i in range(7)]
    b.loft(core, "bk_glass", True, False, "bk_steel")
    sp = []
    for i in range(13):
        t = i / 12
        sp.append((circle(9.0 * (1 - t) ** 1.15 + 0.6, 12), top + 24 + (828 - top - 24) * t))
    b.loft([(circle(10.2, 12), top + 24)] + sp, "bk_steel", True)
    # service rings on the spire, which light up at night
    for y in (640, 690, 735, 770):
        t = (y - top - 24) / (828 - top - 24)
        r = 9.0 * (1 - t) ** 1.15 + 0.6
        b.loft([(circle(r + 0.7, 12), y), (circle(r + 0.7, 12), y + 2.2)], "led", True)
    return b.finish()

def burj_al_arab():
    b = Builder("Burj Al Arab")
    # the island, its rocks and a helicopter view of a pool deck
    island = [(x * 1.25, z) for x, z in circle(60, 40)]
    b.prism(island, 0, 3, "sand", "paving")
    b.prism([(x * 1.1, z * 0.92 - 6) for x, z in circle(52, 32)], 3, 7, "stone", "paving")
    bottom, top = 7.0, 204.0
    half = math.radians(27)
    rings = []
    N = 26
    sail_mats = None
    for i in range(N + 1):
        t = i / N
        y = bottom + (top - bottom) * t
        F = max(9.0, 92.0 * (1 - t ** 1.9) ** 0.62)
        W = 5 + F * math.tan(half)
        bulge = 0.24 * W
        pts = [(-5, -6), (5, -6)]  # back, at the mast (z negative = behind)
        pts.append((W, -6 + F))
        arc = 12
        for s in range(1, arc):
            u = 1 - 2 * s / arc  # 1..-1
            pts.append((W * u, -6 + F + bulge * (1 - u * u)))
        pts.append((-W, -6 + F))
        rings.append((pts, y))
        if sail_mats is None:
            sail_mats = ["white", "white"] + ["sail"] * arc + ["white"]
    # wing walls white, the curved front is the fabric sail
    b.loft(rings, "white", True, True, "white", edge_mats=sail_mats)
    b.parts.append(["cyl", 0, 30, 46, 0, 205])
    # exoskeleton: the two great legs on the front corners, X-bracing down each side, the mast
    for side in (-1, 1):
        path = []
        for i in range(N + 1):
            t = i / N
            y = bottom + (top - bottom) * t
            F = max(9.0, 92.0 * (1 - t ** 1.9) ** 0.62)
            W = 5 + F * math.tan(half)
            path.append((side * (W + 3.5), y, -6 + F + 1.5))
        path.insert(0, (path[0][0] * 1.08, 3, path[0][2] + 4))
        for p, q in zip(path, path[1:]):
            b.tube(p, q, 2.6, 2.4, 8, "white", caps=False)
        # diagonal trusses from the leg back to the spine
        for k in range(4):
            ya = 30 + k * 42
            yb = ya + 42
            ia = min(N, int((ya - bottom) / (top - bottom) * N))
            ib = min(N, int((yb - bottom) / (top - bottom) * N))
            pa = path[ia + 1]
            pb = path[ib + 1]
            b.tube(pa, (side * 6, yb, -7), 1.4, 1.4, 6, "white")
            b.tube(pb, (side * 6, ya, -7), 1.4, 1.4, 6, "white")
    mast = [(circle(5.5 * (1 - i / 10) + 1.0, 10, 0, -9), 3 + (321 - 3) * i / 10) for i in range(11)]
    b.loft(mast, "white", True)
    b.parts.append(["cyl", 0, -9, 6, 0, 321])
    # helipad on its cantilever, the Skyview bar reaching out the other side
    b.tube((6, 210, -4), (30, 212, -2), 1.6, 1.0, 6, "white")
    b.prism(circle(14, 24, 33, -2), 211, 213, "white", "helipad")
    b.loft([(circle(15.5, 24, 33, -2), 213), (circle(15.5, 24, 33, -2), 214)], "led", False)
    pod = rounded_rect(14, 46, 6.5, 4, 0)
    pod = [(-5 - x - 6, z - 18) for x, z in [(z_, x_) for x_, z_ in pod]]
    b.prism(pod, 196, 206, "white", "white")
    b.loft([(pod, 199), (pod, 203)], "led", False)
    return b.finish()

def ain_dubai():
    b = Builder("Ain Dubai")
    hub_y, R = 131.0, 113.0
    b.prism(rounded_rect(130, 90, 20, 5), 0, 3, "paving")
    # double rim with cross bars
    seg = 96
    for zz in (-5, 5):
        pts = [(math.cos(TAU * i / seg) * R, hub_y + math.sin(TAU * i / seg) * R, zz) for i in range(seg)]
        for i in range(seg):
            b.tube(pts[i], pts[(i + 1) % seg], 1.5, 1.5, 6, "white", caps=False)
    for i in range(0, seg, 2):
        a = TAU * i / seg
        p = (math.cos(a) * R, hub_y + math.sin(a) * R)
        b.tube((p[0], p[1], -5), (p[0], p[1], 5), 0.7, 0.7, 4, "white", caps=False)
    # the LED ring on the outside of the rim
    led = [(circle(R + 1.8, seg), 0)]
    for i in range(seg):
        a, c = TAU * i / seg, TAU * (i + 1) / seg
        p0 = (math.cos(a) * (R + 1.9), hub_y + math.sin(a) * (R + 1.9))
        p1 = (math.cos(c) * (R + 1.9), hub_y + math.sin(c) * (R + 1.9))
        b.tube((p0[0], p0[1], 0), (p1[0], p1[1], 0), 0.9, 0.9, 4, "led", caps=False)
    # cable spokes, fanned to each end of the hub
    for i in range(48):
        a = TAU * (i + 0.5) / 48
        p = (math.cos(a) * R, hub_y + math.sin(a) * R)
        for zz, hz in ((-5, -17), (5, 17)):
            b.tube((p[0], p[1], zz), (0, hub_y, hz), 0.35, 0.35, 4, "white", caps=False)
    b.tube((0, hub_y, -19), (0, hub_y, 19), 7.5, 7.5, 16, "white")
    # 48 cabins outside the rim
    for i in range(48):
        a = TAU * i / 48
        cx, cy = math.cos(a) * (R + 8.5), hub_y + math.sin(a) * (R + 8.5)
        b.ellipsoid((cx, cy, 0), (5.2, 4.0, 4.0), "pod", 10, 6)
    # four splayed legs to the axle ends, with a brace between each pair
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.tube((0, hub_y, sz * 15), (sx * 50, 2, sz * 40), 3.4, 2.6, 10, "white")
        b.tube((sx * 25, hub_y * 0.5, -27), (sx * 25, hub_y * 0.5, 27), 1.6, 1.6, 8, "white")
    b.parts.append(["cyl", 0, 0, 14, 0, 140])
    return b.finish()

def cayan():
    b = Builder("Cayan Tower")
    b.prism(rounded_rect(70, 70, 14, 4), 0, 6, "paving")
    H = 306.0
    rings = []
    N = 52
    for i in range(N + 1):
        t = i / N
        y = 6 + (H - 12) * t
        rings.append((rounded_rect(36, 36, 8, 4, rot=t * math.pi / 2), y))
    b.loft(rings, "cayan", True, False, "white")
    crown = [(rounded_rect(33, 33, 7, 4, rot=math.pi / 2), H - 6), (rounded_rect(30, 30, 6, 4, rot=math.pi / 2), H)]
    b.loft(crown, "white", True)
    b.loft([(rounded_rect(36.6, 36.6, 8, 4, rot=math.pi / 2), H - 9), (rounded_rect(36.6, 36.6, 8, 4, rot=math.pi / 2), H - 7.5)], "led", False)
    b.parts.append(["cyl", 0, 0, 20, 0, H])
    return b.finish()

def princess():
    b = Builder("Princess Tower")
    b.prism(rounded_rect(80, 80, 12, 4), 0, 8, "paving")
    b.prism(chamfer_square(44, 10), 8, 352, "glass_blue", "stone", rows=24)
    b.prism(chamfer_square(36, 8), 352, 370, "glass_blue", "stone", rows=2)
    b.prism(chamfer_square(28, 6), 370, 384, "stone", "stone", rows=1)
    b.loft([(circle(12, 16), 384), (circle(12, 16), 388)], "led", False)
    b.ellipsoid((0, 388, 0), (12, 14, 12), "stone", 16, 6, hemi=True)
    b.tube((0, 400, 0), (0, 413, 0), 1.6, 0.4, 8, "bk_steel")
    # stone piers up each chamfered corner
    for x, z in chamfer_square(44.6, 10):
        b.tube((x, 8, z), (x * 0.82, 352, z * 0.82), 1.1, 1.1, 4, "stone", caps=False)
    b.parts.append(["cyl", 0, 0, 24, 0, 413])
    return b.finish()

def marriott():
    b = Builder("JW Marriott Marquis")
    b.prism(rounded_rect(150, 80, 14, 4), 0, 22, "stone", "paving")
    def fluted(r, t):
        n = 24
        return [((r - (2.2 if i % 2 else 0)) * math.cos(TAU * i / n + math.pi / 4), (r - (2.2 if i % 2 else 0)) * math.sin(TAU * i / n + math.pi / 4)) for i in range(n)]
    for ox in (-34, 34):
        H = 355.0
        rings = []
        for i in range(23):
            t = i / 22
            y = 22 + (318 - 22) * t
            r = 22 - 3.5 * t ** 1.6
            rings.append(([(x + ox, z) for x, z in fluted(r, t)], y))
        b.loft(rings, "glass_bronze", True, False, "stone")
        steps = [(17.5, 318, 326), (15, 326, 334), (12, 334, 341), (8.5, 341, 347)]
        for r, ya, yb in steps:
            b.prism([(x + ox, z) for x, z in fluted(r, 0)], ya, yb, "stone", "stone")
        b.loft([([(x + ox, z) for x, z in fluted(18.6, 0)], 316), ([(x + ox, z) for x, z in fluted(18.6, 0)], 318)], "led", False)
        b.tube((ox, 347, 0), (ox, H, 0), 2.4, 0.4, 8, "bk_steel")
        b.parts.append(["cyl", ox, 0, 22, 0, H])
    return b.finish()

def atlantis():
    b = Builder("Atlantis The Palm")
    b.prism(rounded_rect(520, 90, 30, 6), 0, 9, "stone", "paving")
    def off(pts, ox, oz=0.0):
        return [(x + ox, z + oz) for x, z in pts]
    for sx in (-1, 1):
        cx = sx * 30
        b.prism(off(rounded_rect(30, 44, 4, 2), cx), 9, 88, "coral", "coral", rows=6)
        b.prism(off(rounded_rect(22, 34, 3, 2), cx), 88, 96, "coral", "coral")
        b.ellipsoid((cx, 96, 0), (9, 12, 9), "teal", 12, 5, hemi=True)
        b.tube((cx, 106, 0), (cx, 116, 0), 0.9, 0.2, 6, "teal")
    # the arch: the bridge spans the gap from 62 m up, keyhole opening below
    b.prism(rounded_rect(32, 40, 2, 1), 62, 90, "coral", "coral", rows=2)
    b.prism(rounded_rect(24, 30, 2, 1), 90, 100, "coral", "coral")
    b.ellipsoid((0, 100, 0), (11, 15, 11), "teal", 14, 5, hemi=True)
    b.tube((0, 113, 0), (0, 126, 0), 1.0, 0.2, 6, "teal")
    # the curved wings, stepping down toward each end
    for sx in (-1, 1):
        prev = None
        segs = [(45, 130, 70), (130, 190, 56), (190, 240, 44)]
        for xa, xb, h in segs:
            n = 6
            outer, inner = [], []
            for i in range(n + 1):
                x = xa + (xb - xa) * i / n
                bend = 0.0016 * x * x  # wings follow the crescent, curving toward the Palm
                outer.append((sx * x, bend + 12))
                inner.append((sx * x, bend - 12))
            pts = outer + list(reversed(inner))
            if sx < 0:
                pts = list(reversed(pts))
            b.prism(pts, 9, h, "coral", "coral", rows=3)
            # a teal cupola at each step
            ex = xb if xb < 240 else 236
            b.ellipsoid((sx * (ex - 6), h, 0.0016 * (ex - 6) ** 2), (6, 7, 6), "teal", 10, 4, hemi=True)
            b.parts.append(["box", sx * (xa + xb) / 2, 0.0016 * ((xa + xb) / 2) ** 2, (xb - xa) / 2, 14, 0, h])
    b.parts.append(["box", 0, 0, 46, 24, 0, 100])
    return b.finish()

def museum():
    b = Builder("Museum of the Future")
    # the planted mound
    rings = []
    for i in range(6):
        t = i / 5
        r = 1 - t * t
        rings.append(([(x * (0.25 + 0.75 * math.sqrt(max(r, 0))) , z * (0.25 + 0.75 * math.sqrt(max(r, 0)))) for x, z in circle(1, 40)], 16 * t))
    rings = [([(x * 62, z * 48) for x, z in pts], y) for pts, y in rings]
    b.loft(rings, "green", True, False, "green")
    # the torus: a ring standing upright (axis along z), fat at the base, thin at the top
    cy = 14 + 38
    ma, mb = 40.0, 36.0  # half-width, half-height of the ring's centre line
    nu, nv = 48, 14
    grid = []
    for i in range(nu):
        u = TAU * i / nu
        cx_, cy_ = math.cos(u) * ma, cy + math.sin(u) * mb
        tx, ty = -math.sin(u) * ma, math.cos(u) * mb
        tl = math.hypot(tx, ty)
        nx, ny = ty / tl, -tx / tl  # outward normal in the xy plane
        if nx * math.cos(u) + ny * math.sin(u) < 0:
            nx, ny = -nx, -ny
        tube = 16 - 6 * (1 + math.sin(u)) / 2  # 16 at the bottom, 10 at the top
        depth = 1.25
        row = []
        for j in range(nv):
            v = TAU * j / nv
            row.append(b.bm.verts.new(V(cx_ + nx * math.cos(v) * tube, cy_ + ny * math.cos(v) * tube, math.sin(v) * tube * depth)))
        grid.append(row)
    for i in range(nu):
        for j in range(nv):
            a, c = grid[i][j], grid[(i + 1) % nu][j]
            d, e = grid[i][(j + 1) % nv], grid[(i + 1) % nu][(j + 1) % nv]
            u0, u1 = i * 5.0, (i + 1) * 5.0
            b.face([a, c, e, d], [(u0, j * 7.0), (u1, j * 7.0), (u1, (j + 1) * 7.0), (u0, (j + 1) * 7.0)], "steel")
    b.parts.append(["box", 0, 0, 56, 22, 0, 80])
    return b.finish()

def build_all():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    obs = [burj_khalifa(), burj_al_arab(), ain_dubai(), cayan(), princess(), atlantis(), museum(), marriott()]
    return obs

def bake_ao(obs):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 48
    sc.render.bake.target = "VERTEX_COLORS"
    sc.world = bpy.data.worlds.new("w")
    # a ground plane so bases darken where they meet the street (not exported)
    bpy.ops.mesh.primitive_plane_add(size=3000, location=(0, 0, -0.05))
    ground = bpy.context.active_object
    ground.name = "_ground"
    for ob in obs:
        ground.location = ob.location
        me = ob.data
        if "AO" not in me.color_attributes:
            me.color_attributes.new("AO", "BYTE_COLOR", "POINT")
        me.color_attributes.active_color = me.color_attributes["AO"]
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
        print("baked", ob.name, len(me.polygons), "faces", flush=True)
    bpy.data.objects.remove(ground)

def colourize(obs):
    """Vertex colour = base colour x AO (AO softened so nothing goes black)."""
    for ob in obs:
        me = ob.data
        if "AO" not in me.color_attributes:
            me.color_attributes.new("AO", "BYTE_COLOR", "CORNER")
            for d in me.color_attributes["AO"].data:
                d.color = (1, 1, 1, 1)
        col = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
        aoa = me.color_attributes["AO"]
        ao = aoa.data
        point = aoa.domain == "POINT"
        for poly in me.polygons:
            base = srgb(MATS[me.materials[poly.material_index].name])
            for li in poly.loop_indices:
                a = ao[me.loops[li].vertex_index if point else li].color[0]
                a = 0.38 + 0.62 * a
                col.data[li].color = (base[0] * a, base[1] * a, base[2] * a, 1)
        me.color_attributes.remove(me.color_attributes["AO"])
        me.color_attributes.active_color = me.color_attributes["Col"]
        me.color_attributes.render_color_index = me.color_attributes.active_color_index

def smooth(obs):
    for ob in obs:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        # thin round members (the wheel) stay smooth; towers keep crisp corners
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(66 if ob.name == "Ain Dubai" else 38))

# fin width, fin spacing, floor height (metres) for the preview's facade pattern
FACADE = {
    "bk_glass": (0.35, 1.6, 3.9),
    "glass_blue": (0.3, 1.5, 3.6),
    "glass_bronze": (0.35, 1.5, 3.7),
    "cayan": (0.5, 3.0, 3.6),
}

def preview(obs, out_dir):
    """Quick EEVEE renders of each landmark for review (not used by the game)."""
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 40
    sc.render.resolution_x, sc.render.resolution_y = 900, 1100
    sc.view_settings.view_transform = "AgX"
    try:
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    sc.view_settings.exposure = -0.9
    w = sc.world or bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    sky = w.node_tree.nodes.new("ShaderNodeTexSky")
    try:
        sky.sky_type = "NISHITA"
        sky.sun_elevation = math.radians(16)
        sky.sun_rotation = math.radians(210)
    except Exception:
        pass
    w.node_tree.links.new(sky.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.3
    # vertex colours drive base colour in the preview, glass gets some shine
    for m in _mats.values():
        nt = m.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        attr = nt.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        nt.links.new(attr.outputs[0], bsdf.inputs["Base Color"])
        glassy = m.name in ("bk_glass", "glass_blue", "glass_bronze", "cayan", "pod", "steel", "bk_steel")
        bsdf.inputs["Roughness"].default_value = 0.12 if glassy else 0.6
        bsdf.inputs["Metallic"].default_value = 0.75 if glassy else 0.0
        facade = FACADE.get(m.name)
        if facade:
            # what the game draws with its own shader: vertical fins and floor lines, in metres
            fin_w, fin_gap, floor_h = facade
            uv = nt.nodes.new("ShaderNodeUVMap")
            sep = nt.nodes.new("ShaderNodeSeparateXYZ")
            nt.links.new(uv.outputs[0], sep.inputs[0])
            def band(src, period, width):
                d = nt.nodes.new("ShaderNodeMath"); d.operation = "DIVIDE"; d.inputs[1].default_value = period
                nt.links.new(src, d.inputs[0])
                f = nt.nodes.new("ShaderNodeMath"); f.operation = "FRACT"
                nt.links.new(d.outputs[0], f.inputs[0])
                lt = nt.nodes.new("ShaderNodeMath"); lt.operation = "LESS_THAN"; lt.inputs[1].default_value = width / period
                nt.links.new(f.outputs[0], lt.inputs[0])
                return lt.outputs[0]
            fins = band(sep.outputs[0], fin_gap, fin_w)
            floors = band(sep.outputs[1], floor_h, 0.45)
            mx = nt.nodes.new("ShaderNodeMath"); mx.operation = "MAXIMUM"
            nt.links.new(fins, mx.inputs[0]); nt.links.new(floors, mx.inputs[1])
            mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
            nt.links.new(mx.outputs[0], mix.inputs[0])
            nt.links.new(attr.outputs[0], mix.inputs[6])
            mul = nt.nodes.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"
            mul.inputs[0].default_value = 1.0
            nt.links.new(attr.outputs[0], mul.inputs[6]); mul.inputs[7].default_value = (1.25, 1.25, 1.25, 1)
            nt.links.new(mul.outputs[2], mix.inputs[7])
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
            r = nt.nodes.new("ShaderNodeMapRange")
            nt.links.new(mx.outputs[0], r.inputs[0]); r.inputs[3].default_value = 0.1; r.inputs[4].default_value = 0.45
            nt.links.new(r.outputs[0], bsdf.inputs["Roughness"])
            bump = nt.nodes.new("ShaderNodeBump"); bump.inputs[0].default_value = 0.35
            nt.links.new(mx.outputs[0], bump.inputs["Height"])
            nt.links.new(bump.outputs[0], bsdf.inputs["Normal"])
    bpy.ops.mesh.primitive_plane_add(size=80000)
    g = bpy.context.active_object
    gm = bpy.data.materials.new("g")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*srgb(0xcdb58c), 1)
    g.data.materials.append(gm)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.2
    sun.data.color = (1.0, 0.86, 0.7)
    sun.rotation_euler = (math.radians(70), 0, math.radians(35))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.clip_end = 100000
    cam.data.clip_start = 1
    sc.collection.objects.link(cam)
    sc.camera = cam
    for ob in obs:
        for o in obs:
            o.hide_render = o is not ob
        bb = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
        mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
        mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
        c = (mn + mx) / 2
        ext = mx - mn
        h = ext.z
        wdt = max(ext.x, ext.y)
        tall = h > wdt * 1.4
        cam.data.lens = 35
        d = (h if tall else wdt) * 1.15 + 40
        c = Vector((c.x, c.y, mn.z + h * (0.42 if tall else 0.35)))
        cam.location = c + Vector((d * 0.62, -d * 0.78, -h * 0.25 if tall else d * 0.12))
        cam.location.z = max(cam.location.z, 2.0)
        cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
        g.location = (c.x, c.y, 0)
        sc.render.filepath = os.path.join(out_dir, ob.name.replace(" ", "-").lower() + ".png")
        bpy.ops.render.render(write_still=True)
        print("preview", sc.render.filepath, flush=True)
    for o in obs:
        o.hide_render = False
    bpy.data.objects.remove(g)
    bpy.data.objects.remove(sun)
    bpy.data.objects.remove(cam)

def export(obs, out):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_vertex_color="ACTIVE",
        export_materials="EXPORT",
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        export_image_format="NONE",
    )

if __name__ == "__main__":
    obs = build_all()
    smooth(obs)
    if BAKE:
        bake_ao(obs)
    colourize(obs)
    tris = sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in obs)
    print("triangles", tris)
    for ob in obs:
        print(" ", ob.name, sum(len(p.vertices) - 2 for p in ob.data.polygons))
    export(obs, OUT)
    if PREVIEW:
        preview(obs, PREVIEW)
