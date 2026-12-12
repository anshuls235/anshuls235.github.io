"""
Builds Delhi's and Bengaluru's hero landmarks for the sky game in Blender and
exports one glTF per city, the same way as dubai_landmarks.py (whose helpers,
materials, AO bake, colouring, preview and export this reuses).

  python scripts/blender/india_landmarks.py delhi out.glb [--no-bake] [--preview dir] [--only "India Gate"]
  python scripts/blender/india_landmarks.py bengaluru out.glb

Every model is at real scale around its own origin in three.js axes (x east,
y up, z south), named after its entry in the city index. Faces are wound by
hand (no normal guessing), merged at shared corners so domes shade smoothly,
and carry UVs in metres. Sizes come from published measurements of each
building; plans are simplified to what reads from the air.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
_args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
sys.argv = [sys.argv[0], _args[1] if len(_args) > 1 else "landmarks.glb"]  # dubai module reads its own argv
import bpy, bmesh  # noqa: E402
import dubai_landmarks as D  # noqa: E402
from mathutils import Vector  # noqa: E402

CITY = _args[0] if _args else "delhi"
OUT = _args[1] if len(_args) > 1 else f"{CITY}-landmarks.glb"
BAKE = "--no-bake" not in _args
PREVIEW = _args[_args.index("--preview") + 1] if "--preview" in _args else None
ONLY = _args[_args.index("--only") + 1] if "--only" in _args else None
TAU = math.tau

D.MATS.update({
    "redstone": 0x9c4a32,    # Delhi red sandstone (Agra/Dholpur)
    "redstone_dk": 0x7e3a29, # the same stone in the shade of carved recesses
    "buffstone": 0xd2ab7d,   # buff Dholpur sandstone (Lutyens' Delhi)
    "marble": 0xeeeae1,      # Makrana white marble
    "gold": 0xc9a24a,        # gilded finials
    "granite": 0xcfc4b0,     # Vidhana Soudha's light Bangalore granite
    "hc_red": 0xa13d2c,      # Attara Kacheri (High Court) red
    "hc_windows": 0xa13d2c,
    "rb_windows": 0xd2ab7d,
    "dome_copper": 0x6b5a45, # weathered dome of Rashtrapati Bhavan
    "dark": 0x2a2622,
    "vs_windows": 0xcfc4b0,
    "water": 0x4f8fa6,
    "lawn": 0x5f8a3e,
    "paving": 0xcabda8,
    "white": 0xf3f1ec,
    "glass_blue": 0x6f8fae,
    "steel": 0xcfd6dc,
})


def newell(pts):
    n = Vector((0, 0, 0))
    for i, a in enumerate(pts):
        b = pts[(i + 1) % len(pts)]
        n.x += (a.y - b.y) * (a.z + b.z)
        n.y += (a.z - b.z) * (a.x + b.x)
        n.z += (a.x - b.x) * (a.y + b.y)
    return n


class IB(D.Builder):
    """Builder whose faces are wound toward a given outward direction."""

    flip_z = False  # mirror the model front to back (winding follows `out`)

    def poly(self, pts, mat, out=None, smooth=False):
        pts = [Vector(p) for p in pts]
        if self.flip_z:
            pts = [Vector((p.x, p.y, -p.z)) for p in pts]
            out = None if out is None else Vector((out[0], out[1], -out[2]))
        n = newell(pts)
        if n.length < 1e-9:
            return None
        if out is not None and n.dot(Vector(out)) < 0:
            pts.reverse()
            n = -n
        n.normalize()
        if abs(n.y) > 0.7:
            uvs = [(p.x, -p.z) for p in pts]
        else:
            t = Vector((-n.z, 0, n.x))
            t = t.normalized() if t.length > 1e-6 else Vector((1, 0, 0))
            uvs = [(p.x * t.x + p.z * t.z, p.y) for p in pts]
        return self.face([self.bm.verts.new(D.V(*p)) for p in pts], uvs, mat, smooth)

    # ---- solids ----
    def box(self, x0, x1, y0, y1, z0, z1, mat, top=None, bottom=False):
        self.prism([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], y0, y1, mat, top, bottom=bottom)

    def prism(self, plan, y0, y1, mat, top=None, bottom=False, rows=1):
        n = len(plan)
        cx = sum(p[0] for p in plan) / n
        cz = sum(p[1] for p in plan) / n
        area = sum(plan[i][0] * plan[(i + 1) % n][1] - plan[(i + 1) % n][0] * plan[i][1] for i in range(n))
        for i in range(n):
            (ax, az), (bx, bz) = plan[i], plan[(i + 1) % n]
            ex, ez = bx - ax, bz - az
            out = (ez, 0, -ex) if area > 0 else (-ez, 0, ex)
            for r in range(rows):
                ya = y0 + (y1 - y0) * r / rows
                yb = y0 + (y1 - y0) * (r + 1) / rows
                self.poly([(ax, ya, az), (bx, ya, bz), (bx, yb, bz), (ax, yb, az)], mat, out)
        self.poly([(x, y1, z) for x, z in plan], top or mat, (0, 1, 0))
        if bottom:
            self.poly([(x, y0, z) for x, z in plan], top or mat, (0, -1, 0))
        return cx, cz

    def lathe(self, cx, cz, profile, seg, mat, plan=None, smooth=True, mats=None, cap=True):
        """Surface of revolution. profile: [(r, y)] bottom to top; plan: optional
        unit ring [(x, z)] (e.g. a star for flutes) scaled by r."""
        ring = plan or [(math.cos(TAU * s / seg), math.sin(TAU * s / seg)) for s in range(seg)]
        m = len(ring)
        for k in range(len(profile) - 1):
            (r0, y0), (r1, y1) = profile[k], profile[k + 1]
            mat_k = mats[k] if mats else mat
            ny, nr = (r0 - r1), (y1 - y0)  # outward normal in the profile plane
            for s in range(m):
                t = (s + 1) % m
                a, b = ring[s], ring[t]
                mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
                ml = math.hypot(mx, mz) or 1
                out = (mx / ml * nr, ny, mz / ml * nr)
                pts = [(cx + a[0] * r0, y0, cz + a[1] * r0), (cx + b[0] * r0, y0, cz + b[1] * r0),
                       (cx + b[0] * r1, y1, cz + b[1] * r1), (cx + a[0] * r1, y1, cz + a[1] * r1)]
                if r1 < 1e-4:
                    pts = pts[:3]
                elif r0 < 1e-4:
                    pts = [pts[0], pts[2], pts[3]]
                self.poly(pts, mat_k, out, smooth)
        r, y = profile[-1]
        if cap and r > 1e-4:
            self.poly([(cx + p[0] * r, y, cz + p[1] * r) for p in ring], mats[-1] if mats else mat, (0, 1, 0), smooth=False)

    def dome(self, cx, cy, cz, r, h, mat, seg=20, rows=7, onion=0.0, finial=None, neck=0.0):
        """Dome on a drum top at height cy. onion > 0 bulges it past the drum (Mughal)."""
        prof = []
        if neck:
            prof.append((r, cy))
            cy += neck
        for i in range(rows + 1):
            a = (math.pi / 2) * i / rows
            rr = r * math.cos(a) * (1 + onion * math.sin(a * 2) ** 1.2)
            yy = cy + h * math.sin(a) ** (1 + onion * 0.6)
            prof.append((max(rr, 0.0), yy))
        self.lathe(cx, cz, prof, seg, mat, cap=False)
        if finial:
            top = cy + h
            self.lathe(cx, cz, [(r * 0.08, top - 0.3), (r * 0.06, top + finial * 0.3), (r * 0.09, top + finial * 0.45),
                                (r * 0.03, top + finial * 0.6), (r * 0.05, top + finial * 0.75), (0.0, top + finial)], 8, "gold")

    def chhatri(self, cx, y, cz, r, h, mat="redstone", dome_mat="marble", posts=8, seg=12):
        """A domed pavilion on pillars."""
        self.lathe(cx, cz, [(r * 1.05, y), (r * 1.05, y + h * 0.08)], seg, mat)
        for i in range(posts):
            a = TAU * (i + 0.5) / posts
            px, pz = cx + math.cos(a) * r * 0.85, cz + math.sin(a) * r * 0.85
            w = max(0.18, r * 0.09)
            self.box(px - w, px + w, y + h * 0.08, y + h * 0.55, pz - w, pz + w, mat)
        self.lathe(cx, cz, [(r * 1.2, y + h * 0.55), (r * 1.2, y + h * 0.6), (r * 0.95, y + h * 0.62)], seg, mat, cap=True)
        self.dome(cx, y + h * 0.62, cz, r * 0.9, h * 0.32, dome_mat, seg=seg, rows=5, onion=0.25, finial=h * 0.12)

    def arch_curve(self, a, spring, pointed=0.25, n=10):
        """Points (s, y) of an arch of half-width a from (-a, spring) to (a, spring)."""
        c = a * pointed
        R = a + c
        top = math.acos(c / R) if R > 0 else math.pi / 2
        left = [(c - R * math.cos(top * i / n), spring + R * math.sin(top * i / n)) for i in range(n + 1)]
        right = [(-s, y) for s, y in reversed(left[:-1])]
        return left + right

    def arched_wall(self, o, t, n, W, H, aw, spring, depth, mat, rmat=None, pointed=0.25, through=False, segs=8):
        """A wall face W wide and H tall (bottom centre o, tangent t, outward n)
        with an arched recess (or passage) aw wide springing at `spring`."""
        o, t, n = Vector(o), Vector(t).normalized(), Vector(n).normalized()
        up = Vector((0, 1, 0))
        rm = rmat or mat
        P = lambda s, y, d=0.0: o + t * s + up * y - n * d
        a = aw / 2
        curve = self.arch_curve(a, spring, pointed, segs)
        self.poly([P(-W / 2, 0), P(-a, 0), P(-a, H), P(-W / 2, H)], mat, n)
        self.poly([P(a, 0), P(W / 2, 0), P(W / 2, H), P(a, H)], mat, n)
        for (s0, y0), (s1, y1) in zip(curve, curve[1:]):
            self.poly([P(s0, y0), P(s1, y1), P(s1, H), P(s0, H)], mat, n)
        # jambs, facing into the opening
        self.poly([P(-a, 0), P(-a, 0, depth), P(-a, spring, depth), P(-a, spring)], rm, t)
        self.poly([P(a, 0), P(a, spring), P(a, spring, depth), P(a, 0, depth)], rm, -t)
        mid = Vector((0, spring, 0))
        for (s0, y0), (s1, y1) in zip(curve, curve[1:]):
            sm, ym = (s0 + s1) / 2, (y0 + y1) / 2
            inward = -(t * sm + up * (ym - spring))
            self.poly([P(s0, y0), P(s1, y1), P(s1, y1, depth), P(s0, y0, depth)], rm, inward)
        if not through:
            self.poly([P(-a, 0, depth), P(a, 0, depth)] + [P(s, y, depth) for s, y in reversed(curve[1:-1])], rm, n)

    def arcade(self, o, t, n, W, H, bays, aw, spring, depth, mat, rmat=None, pointed=0.25):
        """A row of arched recesses along a wall."""
        o, t = Vector(o), Vector(t).normalized()
        bw = W / bays
        for i in range(bays):
            self.arched_wall(o + t * (-W / 2 + bw * (i + 0.5)), t, n, bw, H, aw, spring, depth, mat, rmat, pointed)

    def finish(self):
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts[:], dist=0.002)
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(D.material(m))
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def square_walls(b, half_w, half_d, y0, y1, fn):
    """Calls fn(o, t, n, width) for the four faces of a box centred on the origin."""
    faces = [((0, y0, -half_d), (1, 0, 0), (0, 0, -1), 2 * half_w), ((half_w, y0, 0), (0, 0, 1), (1, 0, 0), 2 * half_d),
             ((0, y0, half_d), (-1, 0, 0), (0, 0, 1), 2 * half_w), ((-half_w, y0, 0), (0, 0, -1), (-1, 0, 0), 2 * half_d)]
    for o, t, n, w in faces:
        fn(Vector(o), Vector(t), Vector(n), w)


# ============================ Delhi ============================

def india_gate():
    """42 m war memorial arch (Lutyens, 1931) on Kartavya Path, which runs east-west
    through it, with the sandstone canopy 150 m to its east."""
    b = IB("India Gate")
    b.box(-140, 190, -0.2, 0.15, -32, 32, "paving")
    b.prism(D.chamfer_square(48, 10), 0, 0.9, "redstone")
    # the arch: 9.1 m passage east-west, side arches north-south, piers in buff stone on a red base
    W, Dd, H = 30.0, 15.0, 31.0
    # piers
    for sz in (-1, 1):
        z0, z1 = sorted((sz * 4.55, sz * W / 2))
        b.box(-Dd / 2, Dd / 2, 0.9, 3.4, z0, z1, "redstone")
        b.box(-Dd / 2 + 0.25, Dd / 2 - 0.25, 3.4, H, z0 + (0.25 if sz > 0 else 0), z1 - (0.25 if sz < 0 else 0), "buffstone")
    # passage: front and back walls of the span above the arch, plus the vault
    for sx in (-1, 1):
        b.arched_wall((sx * (Dd / 2 - 0.25), 0.9, 0), (0, 0, -sx), (sx, 0, 0), 9.1, H - 0.9, 9.1, 16.0, Dd - 0.5, "buffstone", "buffstone", pointed=0.0, through=True, segs=14)
    # north and south faces: a smaller arch through each pier (shown as a deep recess)
    for sz in (-1, 1):
        b.arched_wall((0, 0.9, sz * W / 2 - sz * 0.25), (sz, 0, 0), (0, 0, sz), Dd - 0.5, H - 0.9, 4.6, 9.0, 2.6, "buffstone", "redstone_dk", pointed=0.0)
    # cornice and attic with the inscription band
    b.box(-Dd / 2 - 0.6, Dd / 2 + 0.6, H, H + 1.2, -W / 2 - 0.6, W / 2 + 0.6, "buffstone")
    b.box(-Dd / 2 + 0.4, Dd / 2 - 0.4, H + 1.2, H + 5.0, -W / 2 + 1.2, W / 2 - 1.2, "buffstone")
    b.box(-Dd / 2 + 0.1, Dd / 2 - 0.1, H + 5.0, H + 5.7, -W / 2 + 0.9, W / 2 - 0.9, "buffstone")
    # stepped tiers and the shallow bowl on top (lit on anniversaries)
    b.box(-4.5, 4.5, H + 5.7, H + 7.4, -9.5, 9.5, "buffstone")
    b.box(-3.4, 3.4, H + 7.4, H + 8.6, -6.5, 6.5, "buffstone")
    b.lathe(0, 0, [(2.6, H + 8.6), (2.2, H + 9.2), (3.6, H + 10.4), (3.8, H + 10.9), (0.0, H + 10.9)], 18, "buffstone", cap=False)
    # the canopy, 150 m east: four columns under a cupola
    cx = 150.0
    b.prism(D.chamfer_square(26, 6), 0, 1.2, "redstone")
    b.box(cx - 13, cx + 13, 0, 1.2, -13, 13, "redstone")
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.box(cx + sx * 4.2 - 1.0, cx + sx * 4.2 + 1.0, 1.2, 13.0, sz * 4.2 - 1.0, sz * 4.2 + 1.0, "buffstone")
    b.box(cx - 6.2, cx + 6.2, 13.0, 15.0, -6.2, 6.2, "buffstone")
    b.lathe(cx, 0, [(5.0, 15.0), (4.4, 17.6), (2.6, 19.6), (0.9, 20.6), (0.3, 22.4), (0.0, 22.8)], 16, "buffstone", cap=False)
    # lawns with the long pools either side of the path to the east
    for sz in (-1, 1):
        b.box(30, 140, 0.1, 0.2, sz * 9, sz * 30, "lawn")
    return b.finish()


def qutub_minar():
    """72.5 m fluted minaret (1199-1220): five storeys tapering from 14.3 m to
    2.7 m across, the first three in red sandstone, the top two faced in marble,
    each ringed by a corbelled balcony."""
    b = IB("Qutub Minar")
    b.prism(D.chamfer_square(40, 9), 0, 0.8, "paving")
    b.lathe(0, 0, [(9.2, 0.8), (9.2, 2.6), (7.8, 2.6)], 24, "redstone")
    storeys = [(2.6, 27.0, "redstone", 0), (27.0, 41.0, "redstone", 1), (41.0, 52.0, "redstone", 2), (52.0, 62.0, "marble", 3), (62.0, 71.0, "marble", 3)]
    r_at = lambda y: 7.15 - (7.15 - 1.55) * (y - 2.6) / (71.0 - 2.6)
    for y0, y1, mat, kind in storeys:
        n = 24
        if kind == 0:  # alternating round and angular flutes
            plan = []
            for i in range(n * 2):
                a = TAU * i / (n * 2)
                k = 1.0 if i % 2 == 0 else (0.86 if (i // 2) % 2 == 0 else 0.9)
                plan.append((math.cos(a) * k, math.sin(a) * k))
        elif kind == 1:  # round flutes only
            plan = [(math.cos(TAU * i / (n * 2)) * (1.0 if i % 2 == 0 else 0.88), math.sin(TAU * i / (n * 2)) * (1.0 if i % 2 == 0 else 0.88)) for i in range(n * 2)]
        elif kind == 2:  # angular flutes (star)
            m = 16
            plan = [(math.cos(TAU * i / (m * 2)) * (1.0 if i % 2 == 0 else 0.84), math.sin(TAU * i / (m * 2)) * (1.0 if i % 2 == 0 else 0.84)) for i in range(m * 2)]
        else:
            plan = None
        rows = max(2, int((y1 - y0) / 4))
        prof = [(r_at(y0 + (y1 - y0) * i / rows), y0 + (y1 - y0) * i / rows) for i in range(rows + 1)]
        b.lathe(0, 0, prof, 28, mat, plan=plan, smooth=False, cap=False)
        # inscription bands
        for yb in (y0 + (y1 - y0) * 0.35, y0 + (y1 - y0) * 0.7):
            rb = r_at(yb) * 1.03
            b.lathe(0, 0, [(rb, yb), (rb, yb + 0.9)], 28, "buffstone" if mat == "redstone" else "redstone", cap=False)
        # the balcony: corbels (muqarnas) flaring out, a floor, a parapet
        rt = r_at(y1)
        b.lathe(0, 0, [(rt, y1 - 2.4), (rt + 0.5, y1 - 1.5), (rt + 1.0, y1 - 0.7), (rt + 1.4, y1)], 28, "redstone_dk" if mat == "redstone" else "marble", cap=False)
        b.lathe(0, 0, [(rt + 1.4, y1), (rt + 1.4, y1 + 0.25), (rt + 0.05, y1 + 0.25)], 28, mat, cap=False)
        b.lathe(0, 0, [(rt + 1.3, y1 + 0.25), (rt + 1.3, y1 + 1.2), (rt + 1.15, y1 + 1.2), (rt + 1.15, y1 + 0.25)], 28, "buffstone", cap=False, smooth=False)
    # the top platform
    b.lathe(0, 0, [(1.55, 71.0), (1.55, 72.5), (0.0, 72.5)], 16, "marble", cap=False)
    # Alai Darwaza: the domed gateway south of the minar
    gx, gz = 0.0, 48.0
    b.box(gx - 10.5, gx + 10.5, 0, 14.5, gz - 10.5, gz + 10.5, "redstone")
    b.dome(gx, 14.5, gz, 8.0, 6.5, "buffstone", seg=20, rows=6)
    # the iron pillar's mosque ruins: low screen of arches west of the minar
    b.arcade((-30, 0, 0), (0, 0, 1), (1, 0, 0), 46, 15, 5, 5.8, 9.0, 1.6, "redstone", "redstone_dk")
    b.box(-33.4, -31.6, 0, 15, -23, 23, "redstone")
    return b.finish()


def recess(b, o, t, n, W, H, aw, spring, depth, mat, rmat=None, pointed=0.25, bays=1, segs=None):
    """Arched recesses standing `depth` proud of a solid face (bottom centre o on
    the face, tangent t, outward n), so the opening's back is the face itself and
    nothing covers it. Closes the ends and top of the projecting slab."""
    o, t, n = Vector(o), Vector(t).normalized(), Vector(n).normalized()
    up = Vector((0, 1, 0))
    f = o + n * depth
    bw = W / bays
    for i in range(bays):
        b.arched_wall(f + t * (-W / 2 + bw * (i + 0.5)), t, n, bw, H, aw, spring, depth, mat, rmat, pointed,
                      segs=segs or (8 if aw > 6 else 4))
    for s in (-1, 1):
        e = o + t * (s * W / 2)
        b.poly([e, e + n * depth, e + n * depth + up * H, e + up * H], mat, t * s)
    tl, tr = o - t * (W / 2) + up * H, o + t * (W / 2) + up * H
    b.poly([tl, tr, tr + n * depth, tl + n * depth], mat, up)


def humayun_tomb():
    """Humayun's Tomb (1570): a red sandstone mausoleum with white marble trim on a
    7 m arcaded plinth, crowned by a 47 m marble double dome and chhatris."""
    b = IB("Humayun's Tomb")
    b.box(-75, 75, -0.2, 0.15, -75, 75, "lawn")
    b.box(-1.5, 1.5, 0.15, 0.3, 48, 75, "water")
    b.box(-1.5, 1.5, 0.15, 0.3, -75, -48, "water")
    b.box(48, 75, 0.15, 0.3, -1.5, 1.5, "water")
    b.box(-75, -48, 0.15, 0.3, -1.5, 1.5, "water")
    b.prism(D.chamfer_square(94, 14), 0, 7.0, "redstone")
    # the plinth's row of arched cells on each side
    square_walls(b, 47, 47, 0, 7.0, lambda o, t, n, w: recess(b, o, t, n, w - 30, 6.6, 2.6, 3.4, 1.0, "redstone", "redstone_dk", 0.2, bays=17))
    b.prism(D.chamfer_square(97, 14.6), 7.0, 7.6, "marble")
    # the tomb: chamfered square, a great arched iwan framed in marble on each face
    top = 31.0
    b.prism(D.chamfer_square(48, 11), 7.6, top, "redstone")

    def face(o, t, n, w):
        recess(b, o, t, n, 14.0, top - 7.6 + 2.2, 10.0, 12.5, 2.2, "redstone", "redstone_dk", 0.22)
        for s in (-9.5, 9.5):
            for y in (0.0, 11.5):
                recess(b, o + t * s + Vector((0, y, 0)), t, n, 4.4, 10.5, 3.0, 6.0, 0.7, "redstone", "redstone_dk", 0.2)
    square_walls(b, 24, 24, 7.6, top, face)
    for y in (7.6, top - 0.8):
        b.prism(D.chamfer_square(48.6, 11.3), y, y + 0.7, "marble")
    b.prism(D.chamfer_square(36, 8), top, top + 1.6, "redstone")
    # chhatris round the drum
    for ax, az in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        b.chhatri(ax * 15.0, top, az * 15.0, 2.6, 8.0, "redstone", "marble", posts=8)
    for ax, az in ((0, -1), (1, 0), (0, 1), (-1, 0)):
        b.chhatri(ax * 17.5, top, az * 17.5, 1.7, 5.4, "redstone", "marble", posts=6)
    # the drum and the double dome
    b.lathe(0, 0, [(11.6, top + 1.6), (11.6, top + 6.5), (12.2, top + 6.5), (12.2, top + 7.3)], 28, "marble", cap=False)
    b.dome(0, top + 7.3, 0, 12.2, 7.8, "marble", seg=28, rows=9, onion=0.32, finial=2.6)
    return b.finish()


def jama_masjid():
    """Jama Masjid (1656): a red sandstone courtyard mosque on a high plinth, its
    prayer hall on the west under three marble domes between two 41 m minarets."""
    b = IB("Jama Masjid")
    P0 = 5.4
    b.box(-62, 62, 0, 5.0, -62, 62, "redstone")
    b.box(-62.4, 62.4, 5.0, P0, -62.4, 62.4, "buffstone")
    square_walls(b, 62, 62, 0, 5.0, lambda o, t, n, w: recess(b, o, t, n, w - 8, 4.4, 3.4, 2.6, 0.7, "redstone", "redstone_dk", 0.2, bays=14))
    # cloisters round the courtyard (north, south, east), open to the court
    for sz in (-1, 1):
        b.box(-32, 60, P0, 11.0, min(sz * 53.5, sz * 60), max(sz * 53.5, sz * 60), "redstone")
        recess(b, (14, P0, sz * 53.5), (1, 0, 0), (0, 0, -sz), 92, 5.6, 4.0, 3.2, 1.5, "redstone", "redstone_dk", 0.2, bays=16)
    b.box(53.5, 60, P0, 11.0, -52, 52, "redstone")
    recess(b, (53.5, P0, 0), (0, 0, 1), (-1, 0, 0), 104, 5.6, 4.0, 3.2, 1.5, "redstone", "redstone_dk", 0.2, bays=18)
    # three gateways: the great east gate and the north and south gates
    for gx, gz, nx, nz, big in ((60, 0, 1, 0, True), (0, -60, 0, -1, False), (0, 60, 0, 1, False)):
        w, h = (32, 25) if big else (25, 19)
        t = Vector((-nz, 0, nx))
        nv = Vector((nx, 0, nz))
        c = Vector((gx, P0, gz))
        hx, hz = (6, w / 2) if nx else (w / 2, 6)
        b.box(gx - hx, gx + hx, P0, P0 + h, gz - hz, gz + hz, "redstone")
        recess(b, c + nv * 6, t, nv, w * 0.62, h + 1.2, w * 0.36, h * 0.48, 2.5, "redstone", "redstone_dk", 0.25)
        for s in (-1, 1):
            b.chhatri(gx + t.x * s * (w / 2 - 2.6), P0 + h, gz + t.z * s * (w / 2 - 2.6), 2.4, 6.5, "redstone", "marble", posts=6)
        # stairs down to the street
        sw = w * 0.42
        for k in range(8):
            d0, d1 = 6 + 2.5, 6 + 2.5 + 14 * (k + 1) / 8
            ytop = 5.0 * (1 - k / 8)
            if nx:
                x0, x1 = sorted((gx + nx * d0, gx + nx * d1))
                b.box(x0, x1, 0, ytop, gz - sw, gz + sw, "redstone")
            else:
                z0, z1 = sorted((gz + nz * d0, gz + nz * d1))
                b.box(gx - sw, gx + sw, 0, ytop, z0, z1, "redstone")
    # the ablution tank in the courtyard
    b.box(-2, 14, P0, P0 + 0.2, -8, 8, "water")
    # prayer hall on the west: seven arches, the great pishtaq in the middle
    hx0, hx1, hz = -60, -34, 31
    b.box(hx0, hx1, P0, 22.0, -hz, hz, "redstone")
    for z in (-25.0, -18.5, -12.0, 12.0, 18.5, 25.0):
        recess(b, (hx1, P0, z), (0, 0, -1), (1, 0, 0), 6.0, 13.0, 4.2, 6.6, 1.2, "redstone", "marble", 0.25)
    b.box(hx1 - 0.2, hx1 + 1.4, 18.6, 22.0, -hz, hz, "marble")
    recess(b, (hx1, P0, 0), (0, 0, -1), (1, 0, 0), 20, 29.0 - P0, 11.5, 11.5, 3.5, "redstone", "marble", 0.25)
    b.box(hx1 - 0.3, hx1 + 3.8, 29.0, 29.7, -10.3, 10.3, "marble")
    for s in (-1, 1):
        b.lathe(hx1 + 2.8, s * 9.6, [(0.9, 22.0), (0.9, 32.5), (0.0, 34.0)], 8, "marble")
    # three marble onion domes on drums, with black stripes as on the real ones
    for z, r in ((0, 9.6), (-19.5, 6.8), (19.5, 6.8)):
        yd = 25.5 if r > 9 else 24.0
        b.lathe(-47, z, [(r * 0.86, 22.0), (r * 0.86, yd)], 24, "redstone", cap=False)
        b.dome(-47, yd, z, r, r * 0.95, "marble", seg=24, rows=9, onion=0.38, finial=r * 0.45, neck=0.8)
    # minarets: red with white marble stripes, three balconies, a chhatri on top
    for s in (-1, 1):
        mx, mz = hx1 + 0.5, s * (hz + 2.8)
        prof, mats = [], []
        for i in range(17):
            y = P0 + i * 2.2
            prof.append((2.6 - 1.0 * (y - P0) / 35, y))
            mats.append("marble" if i % 2 else "redstone")
        b.lathe(mx, mz, prof, 16, "redstone", mats=mats[:-1], cap=True)
        for y in (17.0, 28.0, 38.6):
            rr = 2.6 - 1.0 * (y - P0) / 35
            b.lathe(mx, mz, [(rr, y - 1.0), (rr + 1.2, y), (rr + 1.2, y + 0.3), (rr, y + 0.3)], 16, "redstone_dk", cap=False)
        b.chhatri(mx, P0 + 16 * 2.2, mz, 1.6, 5.5, "redstone", "marble", posts=6, seg=10)
    return b.finish()


def lotus_temple():
    """Lotus Temple (1986): 27 free-standing marble petals in three rings of nine,
    34.3 m high and 70 m across, on a podium ringed by nine pools."""
    b = IB("Lotus Temple")
    b.lathe(0, 0, [(52, 0.0), (52, 0.9), (0.0, 0.9)], 36, "paving", cap=False)
    b.lathe(0, 0, [(46, 0.92), (46, 1.0), (36, 1.0), (36, 0.92)], 36, "water", cap=False, smooth=False)
    b.lathe(0, 0, [(35, 0.9), (35, 2.4), (0.0, 2.4)], 36, "marble", cap=False)

    def petal(theta, r0, r1, height, width, cup, out_lean, base=2.4, nu=4, nv=9, thick=0.45):
        rad = Vector((math.cos(theta), 0, math.sin(theta)))
        tan = Vector((-math.sin(theta), 0, math.cos(theta)))
        up = Vector((0, 1, 0))

        def P(u, v, off):
            rr = r0 + (r1 - r0) * v + out_lean * math.sin(math.pi * v) * (1 - v)
            y = base + height * math.sin(v * math.pi / 2) ** 0.9
            w = width * (math.sin(math.pi * min(1.0, v * 0.92 + 0.08)) ** 0.7) * (1 - v * 0.15)
            c = rad * rr + up * y
            # the shell curls: edges sit nearer the temple's axis than the spine
            n_ref = (rad + up * 0.6).normalized()
            return c + tan * (u * w) - n_ref * (cup * (u * u) * w * 0.35) + n_ref * off

        n_ref = (rad + up * 0.6).normalized()
        for side, off in ((1, thick / 2), (-1, -thick / 2)):
            for i in range(nu):
                for j in range(nv):
                    u0, u1 = -1 + 2 * i / nu, -1 + 2 * (i + 1) / nu
                    v0, v1 = j / nv, (j + 1) / nv
                    q = [P(u0, v0, off), P(u1, v0, off), P(u1, v1, off), P(u0, v1, off)]
                    b.poly(q, "marble", n_ref * side, smooth=True)

    for k in range(9):
        a = TAU * k / 9
        petal(a + TAU / 18, 10.5, 2.0, 31.9, 7.2, 1.0, 1.5)            # inner leaves, closing to the top
        petal(a, 19.0, 9.5, 24.0, 9.6, 0.9, 3.5)                      # outer leaves
        petal(a + TAU / 18, 25.0, 33.0, 10.5, 10.5, -0.6, 4.0, nv=7)  # entrance leaves, curling out
    return b.finish()


def rashtrapati_bhavan():
    """Rashtrapati Bhavan (1929): Lutyens' palace on Raisina Hill, 190 m across its
    east front, red sandstone below and buff above, under a 55 m copper dome."""
    b = IB("Rashtrapati Bhavan")
    b.box(-64, 96, -0.2, 0.15, -100, 100, "paving")
    b.box(-62, 62, 0, 9.0, -97, 97, "redstone")
    # ranges round two courtyards (north and south of the central hall)
    ranges = [(30, 58, -95, 95), (-58, -30, -95, 95), (-30, 30, -30, 30), (-30, 30, -95, -70), (-30, 30, 70, 95)]
    for x0, x1, z0, z1 in ranges:
        b.box(x0, x1, 9.0, 26.0, z0, z1, "rb_windows")
        b.box(x0 - 1.4, x1 + 1.4, 24.0, 24.6, z0 - 1.4, z1 + 1.4, "buffstone")  # the chhajja
        b.box(x0 + 0.3, x1 - 0.3, 26.0, 27.4, z0 + 0.3, z1 - 0.3, "buffstone")
    # the east portico: twelve columns on a broad flight of steps
    b.box(58, 66, 9.0, 9.4, -27, 27, "buffstone")
    for i in range(12):
        z = -24.75 + i * 4.5
        b.lathe(63.5, z, [(0.95, 9.4), (0.85, 23.5), (1.2, 24.2)], 10, "buffstone")
    b.box(58, 66.5, 24.2, 27.4, -27.5, 27.5, "buffstone")
    for k in range(8):
        f = k / 8
        b.box(66, 66 + 26 * (1 - f), 0, 9.0 * (1 - f) + 0.01, -32 + 4 * f, 32 - 4 * f, "redstone")
    # dome: a colonnaded drum, a solid drum, then the copper dome
    b.lathe(0, 0, [(19, 27.4), (19, 29.0), (16.2, 29.0)], 32, "buffstone", cap=False)
    b.lathe(0, 0, [(14.2, 29.0), (14.2, 36.0)], 32, "buffstone", cap=False)
    for i in range(24):
        a = TAU * i / 24
        b.lathe(17.2 * math.cos(a), 17.2 * math.sin(a), [(0.7, 29.0), (0.6, 35.5)], 8, "buffstone")
    b.lathe(0, 0, [(18.4, 35.5), (18.4, 36.7), (15.2, 37.0), (15.2, 40.5), (14.0, 40.5)], 32, "buffstone", cap=False)
    b.dome(0, 40.5, 0, 14.0, 13.0, "dome_copper", seg=32, rows=10)
    b.lathe(0, 0, [(1.2, 53.4), (0.8, 55.0), (0.0, 56.0)], 8, "gold")
    # chhatris at the corners of the roof
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.chhatri(sx * 44, 27.4, sz * 82, 3.2, 8.5, "buffstone", "buffstone", posts=8)
    # the Jaipur Column in the forecourt
    b.box(148, 156, 0, 3.0, -4, 4, "redstone")
    b.lathe(152, 0, [(1.6, 3.0), (1.1, 36.0), (1.6, 37.0), (1.2, 39.0), (0.5, 41.5), (0.0, 44.0)], 12, "buffstone")
    return b.finish()


def parliament_house():
    """Sansad Bhavan (1927): a 171 m round building, a continuous colonnade of 144
    sandstone pillars on a red base, round the domed Central Hall."""
    b = IB("Parliament House")
    R = 85.0
    b.lathe(0, 0, [(R + 3, 0.0), (R + 3, 5.0), (R - 0.5, 5.0)], 72, "redstone", cap=False, smooth=False)
    b.lathe(0, 0, [(R - 4.5, 5.0), (R - 4.5, 19.0), (0.0, 19.0)], 72, "rb_windows", cap=False, smooth=False)
    for i in range(144):
        a = TAU * i / 144
        cx, cz = (R - 0.8) * math.cos(a), (R - 0.8) * math.sin(a)
        b.lathe(cx, cz, [(0.75, 5.0), (0.65, 18.0)], 6, "buffstone", smooth=False)
    b.lathe(0, 0, [(R + 1.2, 18.0), (R + 1.2, 19.6), (R - 4.5, 19.6)], 72, "buffstone", cap=False, smooth=False)
    b.lathe(0, 0, [(R + 0.3, 19.6), (R + 0.3, 21.0), (R - 1.0, 21.0), (R - 1.0, 19.6)], 72, "buffstone", cap=False, smooth=False)
    # three chambers' roofs rising inside, and the Central Hall dome
    for k in range(3):
        a = TAU * k / 3 + math.pi / 2
        b.lathe(48 * math.cos(a), 48 * math.sin(a), [(20, 19.0), (20, 22.5), (0.0, 22.5)], 24, "buffstone", cap=False)
    b.lathe(0, 0, [(17, 19.0), (17, 25.0), (16, 25.0)], 32, "buffstone", cap=False)
    b.dome(0, 25.0, 0, 16.0, 7.5, "buffstone", seg=32, rows=8)
    return b.finish()


# ============================ Bengaluru ============================

def vidhana_soudha():
    """Vidhana Soudha (1956): the granite seat of the legislature, 213 m by 107 m,
    a twelve-column portico up a broad stair, a domed central tower to 46 m and
    domed corner towers. Long side along x, front to +z (the index yaw turns it)."""
    b = IB("Vidhana Soudha")
    b.box(-110, 110, -0.2, 0.15, -56, 96, "paving")
    b.box(-107, 107, 0, 3.0, -53, 53, "granite")
    ranges = [(-107, 107, 30, 53), (-107, 107, -53, -30), (-107, -84, -30, 30), (84, 107, -30, 30), (-18, 18, -30, 30)]
    for x0, x1, z0, z1 in ranges:
        b.box(x0, x1, 3.0, 24.0, z0, z1, "vs_windows")
        b.box(x0 - 1.2, x1 + 1.2, 22.4, 23.0, z0 - 1.2, z1 + 1.2, "granite")
        b.box(x0 + 0.3, x1 - 0.3, 24.0, 25.6, z0 + 0.3, z1 - 0.3, "granite")
    # portico: twelve columns, entablature, the great stair
    b.box(-36, 36, 3.0, 3.4, 53, 63, "granite")
    for i in range(12):
        x = -33 + i * 6
        b.lathe(x, 60.5, [(1.3, 3.4), (1.15, 18.5), (1.6, 19.5)], 12, "granite")
    b.box(-37, 37, 19.5, 25.6, 53, 64, "granite")
    for k in range(10):
        f = k / 10
        b.box(-31 + 3 * f, 31 - 3 * f, 0, 3.0 * (1 - f) + 0.01, 63, 63 + 30 * (1 - f), "granite")
    # central tower: three tiers, then the dome with the national emblem
    b.box(-14, 14, 25.6, 31.0, 18, 46, "vs_windows")
    b.box(-11, 11, 31.0, 35.0, 21, 43, "granite")
    b.lathe(0, 32, [(9.5, 35.0), (9.5, 36.2), (8.4, 36.2)], 24, "granite", cap=False)
    b.dome(0, 36.2, 32, 8.4, 7.5, "granite", seg=24, rows=8, onion=0.18)
    b.lathe(0, 32, [(1.4, 43.6), (1.1, 44.6), (1.6, 45.2), (0.0, 47.0)], 8, "gold")
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.chhatri(sx * 12, 25.6, 32 + sz * 12, 2.2, 6.5, "granite", "granite", posts=6)
    # corner towers with domes
    for sx in (-1, 1):
        for sz in (-1, 1):
            cx, cz = sx * 95, sz * 41
            b.box(cx - 7, cx + 7, 25.6, 31.0, cz - 7, cz + 7, "granite")
            b.dome(cx, 31.0, cz, 6.0, 5.6, "granite", seg=20, rows=7, onion=0.15, finial=2.0)
    return b.finish()


def high_court():
    """Attara Kacheri (1868), the Karnataka High Court: a long two-storey red
    building with white trim and a colonnaded front, facing Vidhana Soudha."""
    b = IB("Karnataka High Court")
    b.flip_z = True  # built with its front to +z; the real one faces Vidhana Soudha, to the north-west
    b.box(-60, 60, -0.2, 0.15, -26, 34, "paving")
    b.box(-55, 55, 0, 1.2, -20, 20, "white")
    b.box(-55, 55, 1.2, 15.0, -18, 18, "hc_windows")
    b.box(-17, 17, 1.2, 20.0, -20, 21, "hc_windows")
    for y in (8.0, 14.6):
        b.box(-55.6, 55.6, y, y + 0.6, -18.6, 18.6, "white")
    b.box(-17.6, 17.6, 19.6, 20.4, -20.6, 21.6, "white")
    b.box(-56, 56, 15.0, 16.4, -18.4, 18.4, "hc_red")
    # the colonnaded verandas along the front (+z)
    for x0, x1 in ((-53, -19), (19, 53)):
        n = int((x1 - x0) / 3.4)
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n
            b.lathe(x, 20.0, [(0.45, 1.2), (0.4, 14.6)], 8, "white")
        b.box(x0 - 0.5, x1 + 0.5, 14.6, 15.4, 18, 21, "hc_red")
    for i in range(6):
        x = -12.5 + i * 5
        b.lathe(x, 22.3, [(0.7, 1.2), (0.6, 19.6)], 10, "white")
    b.box(-14.5, 14.5, 19.6, 21.0, 21, 23.5, "white")
    b.prism([(-14.5, 21), (14.5, 21), (0, 24.6)], 21.0, 23.6, "hc_red")
    return b.finish()


BUILDERS = {
    "delhi": [india_gate, qutub_minar, humayun_tomb, jama_masjid, lotus_temple, rashtrapati_bhavan, parliament_house],
    "bengaluru": [vidhana_soudha, high_court],
}


def build_all():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    obs = []
    for fn in BUILDERS[CITY]:
        ob = fn()
        if ONLY and ob.name != ONLY:
            bpy.data.objects.remove(ob)
            continue
        obs.append(ob)
    return obs


if __name__ == "__main__":
    obs = build_all()
    D.smooth(obs)
    if BAKE:
        D.bake_ao(obs)
    D.colourize(obs)
    for ob in obs:
        print(" ", ob.name, sum(len(p.vertices) - 2 for p in ob.data.polygons), "triangles")
    D.export(obs, OUT)
    if PREVIEW:
        D.preview(obs, PREVIEW)
