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
    "pinkstone": 0xd39a82,   # Akshardham's pink Rajasthani sandstone
    "pinkstone_dk": 0xa8735f,
    "palace": 0xc9bfaa,      # Bangalore Palace's grey granite
    "palace_dk": 0x6f6658,
    "slate_roof": 0x4f5559,
    "basilica": 0xd6d1c6,    # St Mary's lime-washed stone
    "concrete": 0xb9b5ab,
    "pylon": 0xe8ebec,       # Signature Bridge's white-painted steel
    "cable": 0xd9dde0,
    "saffron": 0xe38a2c,     # the Nishan Sahib's kesri cloth
    # Dubai additions
    "frame_gold": 0xd2a548,  # Dubai Frame's gold stainless panels
    "frame_glass": 0x8d9ea8, # its glass sides and the bridge's glass floor
    "et_glass": 0xa9b5bd,    # Emirates Towers: silver and copper reflective glass
    "et_alu": 0xc8ccd0,      # and their silver aluminium panels
    "lawn_dk": 0x557a38,
    "flag_green": 0x138808,
    "seats": 0x6d7f9c,       # Chinnaswamy's seating, blue-grey from the air
    "roof_white": 0xeceeee,  # its cantilevered stand roofs
    "solar": 0x2b3850,       # and the solar panels on them
    "led": 0xf2f2f2,
    "cp_shade": 0x77716a,    # Connaught Place's shaded colonnade, seen past its columns
})
D.FACADE.update({"frame_glass": (0.3, 1.5, 4.0), "et_glass": (0.45, 1.8, 4.2)})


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

    def chhatri(self, cx, y, cz, r, h, mat="redstone", dome_mat="marble", posts=8, seg=12, fin=0.12):
        """A domed pavilion on pillars."""
        self.lathe(cx, cz, [(r * 1.05, y), (r * 1.05, y + h * 0.08)], seg, mat)
        for i in range(posts):
            a = TAU * (i + 0.5) / posts
            px, pz = cx + math.cos(a) * r * 0.85, cz + math.sin(a) * r * 0.85
            w = max(0.18, r * 0.09)
            self.box(px - w, px + w, y + h * 0.08, y + h * 0.55, pz - w, pz + w, mat)
        self.lathe(cx, cz, [(r * 1.2, y + h * 0.55), (r * 1.2, y + h * 0.6), (r * 0.95, y + h * 0.62)], seg, mat, cap=True)
        self.dome(cx, y + h * 0.62, cz, r * 0.9, h * 0.32, dome_mat, seg=seg, rows=5, onion=0.25, finial=(h * fin) if fin else None)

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


def tube(b, pts, hw, hd, mat, taper=None):
    """A square tube swept through points (x, y, z); its section is hw across z
    by hd along the local run, shrinking by `taper` per node if given."""
    pts = [Vector(p) for p in pts]
    secs = []
    for i, p in enumerate(pts):
        a = pts[max(i - 1, 0)]
        c = pts[min(i + 1, len(pts) - 1)]
        d = (c - a).normalized()
        side = Vector((0, 0, 1))
        if abs(d.dot(side)) > 0.9:
            side = Vector((1, 0, 0))
        u = d.cross(side).normalized()
        v = d.cross(u).normalized()
        k = 1.0 - (taper or 0.0) * i
        secs.append([p + u * hd * k + v * hw * k, p - u * hd * k + v * hw * k, p - u * hd * k - v * hw * k, p + u * hd * k - v * hw * k])
    for s0, s1, p0, p1 in zip(secs, secs[1:], pts, pts[1:]):
        mid = (p0 + p1) / 2
        for j in range(4):
            q = [s0[j], s0[(j + 1) % 4], s1[(j + 1) % 4], s1[j]]
            c = sum(q, Vector((0, 0, 0))) / 4
            b.poly(q, mat, c - mid)
    for s, p, sign in ((secs[0], pts[0], -1), (secs[-1], pts[-1], 1)):
        d = (pts[-1] - pts[-2]) if sign > 0 else (pts[0] - pts[1])
        b.poly(s, mat, d)


def gable(b, x0, x1, z0, z1, y0, ridge, mat, along_x=True):
    """A pitched roof over a rectangle, ridge along x (or z)."""
    if along_x:
        zm = (z0 + z1) / 2
        b.poly([(x0, y0, z0), (x1, y0, z0), (x1, ridge, zm), (x0, ridge, zm)], mat, (0, 1, -1))
        b.poly([(x0, y0, z1), (x1, y0, z1), (x1, ridge, zm), (x0, ridge, zm)], mat, (0, 1, 1))
        b.poly([(x0, y0, z0), (x0, y0, z1), (x0, ridge, zm)], mat, (-1, 0, 0))
        b.poly([(x1, y0, z0), (x1, y0, z1), (x1, ridge, zm)], mat, (1, 0, 0))
    else:
        xm = (x0 + x1) / 2
        b.poly([(x0, y0, z0), (x0, y0, z1), (xm, ridge, z1), (xm, ridge, z0)], mat, (-1, 1, 0))
        b.poly([(x1, y0, z0), (x1, y0, z1), (xm, ridge, z1), (xm, ridge, z0)], mat, (1, 1, 0))
        b.poly([(x0, y0, z0), (x1, y0, z0), (xm, ridge, z0)], mat, (0, 0, -1))
        b.poly([(x0, y0, z1), (x1, y0, z1), (xm, ridge, z1)], mat, (0, 0, 1))


def battlements(b, x0, x1, z0, z1, y, mat, h=1.4, step=3.2, w=1.6, t=0.7):
    """A parapet with merlons round a rectangle's top edge."""
    b.box(x0, x1, y, y + 0.5, z0, z0 + t, mat)
    b.box(x0, x1, y, y + 0.5, z1 - t, z1, mat)
    b.box(x0, x0 + t, y, y + 0.5, z0, z1, mat)
    b.box(x1 - t, x1, y, y + 0.5, z0, z1, mat)
    for a0, a1, fixed, is_x in ((x0, x1, z0, True), (x0, x1, z1 - t, True), (z0, z1, x0, False), (z0, z1, x1 - t, False)):
        n = max(2, int((a1 - a0) / step))
        for i in range(n + 1):
            c = a0 + (a1 - a0) * i / n
            lo, hi = max(a0, c - w / 2), min(a1, c + w / 2)
            if is_x:
                b.box(lo, hi, y + 0.5, y + 0.5 + h, fixed, fixed + t, mat)
            else:
                b.box(fixed, fixed + t, y + 0.5, y + 0.5 + h, lo, hi, mat)


def shikhar(b, cx, y, cz, r, h, mat, finial_mat="gold", seg=12):
    """A curved temple spire (Nagara shikhara) with its amalaka ring and finial."""
    prof = [(r, y)]
    for i in range(1, 7):
        f = i / 6
        prof.append((r * (1 - f ** 1.6) * 0.92 + r * 0.08 * (1 - f), y + h * 0.82 * f))
    top = y + h * 0.82
    b.lathe(cx, cz, prof, seg, mat, cap=False)
    b.lathe(cx, cz, [(r * 0.22, top - 0.05), (r * 0.34, top + h * 0.03), (r * 0.34, top + h * 0.06), (r * 0.12, top + h * 0.08)], seg, mat, cap=False)
    b.lathe(cx, cz, [(r * 0.12, top + h * 0.08), (r * 0.09, top + h * 0.13), (r * 0.06, top + h * 0.16), (0.0, top + h * 0.18)], 8, finial_mat)


def signature_bridge():
    """Signature Bridge (2018) over the Yamuna at Wazirabad: a 35 m wide deck carried
    by cables from a 165 m pylon of two inclined legs that bend midway and meet at
    the top. Deck along x, origin at the pylon; the deck runs where the map data has
    the road over the river (466 m), main span to -x, back span to +x."""
    b = IB("Signature Bridge")
    x0, x1, deck = -314.0, 152.0, 9.0
    b.box(x0, x1, deck - 1.8, deck, -17.6, 17.6, "concrete", bottom=True)
    for s in (-1, 1):
        b.box(x0, x1, deck, deck + 1.2, s * 17.6 - 0.4, s * 17.6 + 0.4, "cable")
        b.box(x0, x1, deck, deck + 0.9, s * 0.8 - 0.4, s * 0.8 + 0.4, "concrete")
    for x in (-300, -240, 60, 100, 140):
        b.box(x - 2.2, x + 2.2, 0, deck - 1.8, -12, 12, "concrete")
    # the pylon: legs rise outside the deck, lean back over the back span, bend and meet
    for s in (-1, 1):
        tube(b, [(0, 0, s * 20.0), (6, deck, s * 20.6), (22, 80, s * 22.0), (34, 130, s * 9.0), (40, 158, s * 1.6)], 3.2, 3.6, "pylon", taper=0.09)
    tube(b, [(40, 156, 0), (42, 165, 0)], 2.4, 2.4, "pylon")
    b.box(10, 16, deck + 1.0, deck + 4.0, -20, 20, "pylon")
    b.box(27, 31, 108, 112, -17, 17, "pylon")
    # cables: a fan from each leg's upper half to the deck's edges either side
    for s in (-1, 1):
        for i in range(14):
            f = i / 13
            top = Vector((26 + 13 * f, 92 + 62 * f, s * (19.5 - 15 * f)))
            front = Vector((-40 - 225 * f, deck + 0.6, s * 15.5))
            back = Vector((48 + 100 * f, deck + 0.6, s * 15.5))
            tube(b, [front, top], 0.22, 0.22, "cable")
            if i % 2 == 0:
                tube(b, [top, back], 0.25, 0.25, "cable")
    return b.finish()


def akshardham():
    """Swaminarayan Akshardham (2005): a 43 m pink sandstone and marble mandir on the
    Gajendra Pith plinth, with nine domes and carved spires. Sized to its footprint in
    the map data (73 m by 65 m)."""
    b = IB("Akshardham")
    b.box(-62, 62, -0.2, 0.15, -58, 58, "paving")
    b.prism(D.chamfer_square(74, 8), 0, 2.4, "pinkstone_dk")
    b.prism(D.chamfer_square(72, 7.6), 2.4, 5.2, "pinkstone")
    b.prism(D.chamfer_square(73, 7.8), 5.2, 5.8, "marble")
    # the mandir: a stepped plan of halls with deep porches on all four sides
    b.prism(D.chamfer_square(58, 9), 5.8, 19.0, "pinkstone")
    for y in (10.5, 15.0):
        b.prism(D.chamfer_square(58.6, 9.2), y, y + 0.7, "pinkstone_dk")
    square_walls(b, 29, 29, 5.8, 19.0, lambda o, t, n, w: recess(b, o, t, n, w - 22, 12.0, 3.4, 7.0, 1.0, "pinkstone", "pinkstone_dk", 0.35, bays=5))
    for ax, az in ((0, -1), (1, 0), (0, 1), (-1, 0)):
        cx, cz = ax * 33, az * 33
        w2 = 8.0
        x0, x1 = (cx - w2, cx + w2) if az else (cx - 4.5, cx + 4.5)
        z0, z1 = (cz - 4.5, cz + 4.5) if az else (cz - w2, cz + w2)
        b.box(x0, x1, 5.8, 16.0, z0, z1, "pinkstone")
        b.box(x0 - 0.5, x1 + 0.5, 16.0, 17.0, z0 - 0.5, z1 + 0.5, "pinkstone_dk")
        b.dome(cx, 17.0, cz, 3.6, 4.0, "pinkstone", seg=16, rows=6, onion=0.12, finial=1.6)
    b.prism(D.chamfer_square(59.4, 9.3), 19.0, 20.2, "pinkstone_dk")
    # roof: eight domes round the great central dome, and spires at the corners
    for i in range(8):
        a = TAU * i / 8
        cx, cz = math.cos(a) * 18.0, math.sin(a) * 18.0
        b.lathe(cx, cz, [(4.6, 20.2), (4.6, 23.0), (5.0, 23.0), (5.0, 23.6)], 16, "pinkstone", cap=False)
        b.dome(cx, 23.6, cz, 5.0, 4.6, "pinkstone", seg=16, rows=6, onion=0.12, finial=1.8)
    for ax, az in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        b.box(ax * 24 - 3.5, ax * 24 + 3.5, 20.2, 24.0, az * 24 - 3.5, az * 24 + 3.5, "pinkstone")
        shikhar(b, ax * 24, 24.0, az * 24, 3.6, 12.0, "pinkstone", seg=12)
    b.lathe(0, 0, [(11.0, 20.2), (11.0, 26.5), (11.8, 26.5), (11.8, 27.3)], 28, "pinkstone", cap=False)
    for i in range(16):
        a = TAU * (i + 0.5) / 16
        cx, cz = math.cos(a) * 11.4, math.sin(a) * 11.4
        b.box(cx - 0.45, cx + 0.45, 20.2, 26.5, cz - 0.45, cz + 0.45, "pinkstone_dk")
    b.dome(0, 27.3, 0, 11.8, 10.2, "pinkstone", seg=28, rows=9, onion=0.1)
    b.lathe(0, 0, [(2.2, 37.3), (1.4, 39.2), (2.0, 39.8), (0.8, 41.0), (0.5, 42.0), (0.0, 43.0)], 10, "gold")
    return b.finish()


def safdarjung_tomb():
    """Safdarjung's Tomb (1754): the last great Mughal garden tomb, a buff and red
    sandstone mausoleum with marble trim and a bulbous dome, on an arcaded terrace.
    The tomb is sized to its 31 m square footprint in the map data."""
    b = IB("Safdarjung's Tomb")
    b.box(-62, 62, -0.2, 0.15, -62, 62, "lawn")
    for s in (-1, 1):
        b.box(-1.4, 1.4, 0.15, 0.3, s * 31, s * 62, "water")
        b.box(s * 31, s * 62, 0.15, 0.3, -1.4, 1.4, "water")
    b.prism(D.chamfer_square(58, 6), 0, 5.0, "redstone")
    square_walls(b, 29, 29, 0, 5.0, lambda o, t, n, w: recess(b, o, t, n, w - 14, 4.6, 2.2, 2.6, 0.8, "redstone", "redstone_dk", 0.2, bays=9))
    b.prism(D.chamfer_square(59, 6.2), 5.0, 5.5, "buffstone")
    top = 19.0
    b.box(-15.5, 15.5, 5.5, top, -15.5, 15.5, "buffstone")

    def face(o, t, n, w):
        recess(b, o, t, n, 9.6, top - 5.5 + 0.6, 6.6, 8.4, 1.6, "buffstone", "redstone_dk", 0.22)
        for s in (-6.6, 6.6):
            for y in (0.0, 6.8):
                recess(b, o + t * s + Vector((0, y, 0)), t, n, 3.0, 6.2, 1.9, 3.6, 0.5, "buffstone", "redstone_dk", 0.2)
    square_walls(b, 15.5, 15.5, 5.5, top, face)
    b.box(-15.9, 15.9, top, top + 0.8, -15.9, 15.9, "marble")
    for ax, az in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        cx, cz = ax * 15.5, az * 15.5
        b.lathe(cx, cz, [(2.6, 5.5), (2.6, top + 2.0)], 8, "buffstone", cap=True)
        b.chhatri(cx, top + 2.0, cz, 2.2, 6.0, "buffstone", "marble", posts=8)
    b.lathe(0, 0, [(8.6, top + 0.8), (8.6, top + 4.8), (9.2, top + 4.8), (9.2, top + 5.4)], 24, "buffstone", cap=False)
    b.dome(0, top + 5.4, 0, 9.2, 6.4, "marble", seg=24, rows=8, onion=0.34, finial=2.4)
    return b.finish()


def bangla_sahib():
    """Gurdwara Bangla Sahib: a white marble hall crowned by a gilded onion dome
    with small gilded kiosks at its corners, sized to its footprint in the map data
    (53 m by 47 m), and the Nishan Sahib flagpole before it."""
    b = IB("Gurdwara Bangla Sahib")
    b.box(-30, 30, -0.2, 0.15, -27, 34, "paving")
    b.box(-25, 25, 0, 1.4, -22, 22, "marble")
    b.box(-23, 23, 1.4, 12.5, -20, 20, "white")
    for ax in (-1, 1):
        recess(b, (ax * 23, 1.4, 0), (0, 0, 1), (ax, 0, 0), 30, 9.0, 3.0, 5.2, 0.8, "white", "marble", 0.3, bays=7)
    for az in (-1, 1):
        recess(b, (0, 1.4, az * 20), (1, 0, 0), (0, 0, az), 36, 9.0, 3.0, 5.2, 0.8, "white", "marble", 0.3, bays=8)
    b.box(-23.6, 23.6, 12.5, 13.3, -20.6, 20.6, "marble")
    for ax, az in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        b.chhatri(ax * 20.5, 13.3, az * 17.5, 2.4, 6.4, "white", "gold", posts=6)
    for ax, az in ((0, -1), (1, 0), (0, 1), (-1, 0)):
        b.chhatri(ax * 13, 13.3, az * 11, 1.5, 4.4, "white", "gold", posts=6)
    b.box(-10, 10, 13.3, 16.5, -10, 10, "white")
    b.lathe(0, 0, [(7.4, 16.5), (7.4, 19.0), (8.0, 19.0), (8.0, 19.6)], 24, "white", cap=False)
    b.dome(0, 19.6, 0, 8.0, 7.6, "gold", seg=24, rows=9, onion=0.42, finial=2.8)
    # the Nishan Sahib, in front of the main door
    b.lathe(0, 30.0, [(0.5, 0.15), (0.32, 32.0), (0.0, 33.5)], 8, "gold")
    b.box(-0.05, 0.05, 27.0, 31.0, 30.0, 34.0, "saffron")
    return b.finish()


def bangalore_palace():
    """Bangalore Palace (1887): a Tudor-revival palace of grey granite with
    crenellated towers, turrets and steep slate roofs, sized to its footprint in the
    map data (about 85 m by 92 m), front to +z."""
    b = IB("Bangalore Palace")
    b.box(-55, 55, -0.2, 0.15, -52, 62, "lawn")
    ranges = [(-40, 40, 24, 42), (-42, -24, -40, 24), (24, 42, -40, 24), (-24, 24, -40, -24)]
    for x0, x1, z0, z1 in ranges:
        b.box(x0, x1, 0, 13.0, z0, z1, "palace")
        for y in (0.6, 6.4):
            b.box(x0 - 0.15, x1 + 0.15, y + 1.4, y + 4.4, z0 - 0.15, z1 + 0.15, "palace_dk")
            b.box(x0 - 0.25, x1 + 0.25, y + 4.4, y + 5.0, z0 - 0.25, z1 + 0.25, "palace")
        along_x = (x1 - x0) >= (z1 - z0)
        gable(b, x0 + 0.6, x1 - 0.6, z0 + 0.6, z1 - 0.6, 13.0, 19.0, "slate_roof", along_x)
    # the front: a gabled central bay between two great crenellated towers
    b.box(-9, 9, 0, 16.0, 40, 47, "palace")
    gable(b, -9.5, 9.5, 40, 47.5, 16.0, 22.5, "slate_roof", along_x=False)
    b.box(-3.2, 3.2, 0, 6.0, 46.9, 47.2, "palace_dk")
    for sx in (-1, 1):
        cx = sx * 16
        b.box(cx - 5, cx + 5, 0, 21.0, 38, 48, "palace")
        b.box(cx - 5.3, cx + 5.3, 21.0, 21.6, 37.7, 48.3, "palace_dk")
        battlements(b, cx - 5.3, cx + 5.3, 37.7, 48.3, 21.6, "palace")
        for y in (4.0, 9.5, 15.0):
            b.box(cx - 1.6, cx + 1.6, y, y + 3.0, 47.9, 48.2, "palace_dk")
    # corner towers with battlements, and round turrets with conical roofs
    for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        cx, cz = sx * 40, sz * 38
        b.box(cx - 5, cx + 5, 0, 18.0, cz - 5, cz + 5, "palace")
        battlements(b, cx - 5.3, cx + 5.3, cz - 5.3, cz + 5.3, 18.0, "palace")
        tx, tz = cx - sx * 6.5, cz + sz * 1.0
        b.lathe(tx, tz, [(2.4, 0), (2.4, 19.0), (2.8, 19.0), (2.8, 19.6)], 14, "palace", cap=False)
        b.lathe(tx, tz, [(2.9, 19.6), (0.0, 26.0)], 14, "slate_roof", cap=False)
    for sx in (-1, 1):
        b.lathe(sx * 9.5, 40, [(2.0, 16.0), (2.0, 19.5), (2.4, 19.5), (0.0, 25.6)], 12, "slate_roof", cap=False)
    return b.finish()


def st_marys_basilica():
    """St Mary's Basilica (1882), Shivajinagar: a Gothic church with a cruciform
    plan matching its 39 m by 33 m footprint in the map data, and a front tower
    whose spire rises to about 49 m."""
    b = IB("St Mary's Basilica")
    b.box(-24, 24, -0.2, 0.15, -20, 20, "paving")
    b.box(-14, 22, 0, 13.0, -7, 7, "basilica")
    gable(b, -14, 22.5, -7.6, 7.6, 13.0, 20.0, "slate_roof", along_x=True)
    b.box(2, 12, 0, 13.0, -16.5, 16.5, "basilica")
    gable(b, 1.4, 12.6, -16.8, 16.8, 13.0, 20.0, "slate_roof", along_x=False)
    for z in (-7.05, 7.05):
        for i in range(7):
            x = -11 + i * 4.6
            if 1 < x < 13:
                continue
            b.box(x - 0.8, x + 0.8, 4.0, 10.5, z - 0.12, z + 0.12, "slate_roof")
    for x in (-14.2, 22.2):
        b.box(x - 0.2, x + 0.2, 1.0, 11.0, -4.0, 4.0, "basilica")
    # the front tower and spire, at the west end
    b.box(-22, -14, 0, 26.0, -4, 4, "basilica")
    b.box(-22.4, -13.6, 25.5, 26.5, -4.4, 4.4, "basilica")
    for sx in (-1, 1):
        for sz in (-1, 1):
            shikhar(b, -18 + sx * 3.6, 26.5, sz * 3.6, 0.6, 4.0, "basilica", finial_mat="basilica", seg=6)
    b.box(-21.6, -14.4, 16.0, 22.0, -3.75, 3.75, "slate_roof")
    b.lathe(-18, 0, [(3.6, 26.5), (0.25, 47.5), (0.0, 49.0)], 8, "basilica", cap=False)
    b.box(-18.1, -17.9, 47.0, 50.0, -0.1, 0.1, "gold")
    b.box(-18.1, -17.9, 48.6, 48.8, -0.8, 0.8, "gold")
    return b.finish()


# ============================ Delhi and Bengaluru (added) ============================

def flat_box(b, a, c, w, y0, y1, mat):
    """A wall piece from plan point a to c, w thick, as a prism."""
    ax, az = a
    cx, cz = c
    dx, dz = cx - ax, cz - az
    L = math.hypot(dx, dz) or 1
    nx, nz = -dz / L * w / 2, dx / L * w / 2
    b.prism([(ax + nx, az + nz), (cx + nx, cz + nz), (cx - nx, cz - nz), (ax - nx, az - nz)], y0, y1, mat)


def merlons(b, a, c, out, y, mat, h=1.5, step=3.4, w=1.7, t=0.8):
    """Battlements along the outer edge of a wall top from a to c; out is the offset
    (x, z) from the wall's centre line to its outer face."""
    ax, az = a
    cx, cz = c
    dx, dz = cx - ax, cz - az
    L = math.hypot(dx, dz)
    ux, uz = dx / L, dz / L
    ol = math.hypot(*out)
    vx, vz = out[0] / ol, out[1] / ol
    n = max(1, int(L // step))
    for i in range(n):
        s = (i + 0.5) * L / n
        px, pz = ax + ux * s + out[0], az + uz * s + out[1]
        b.prism([(px - ux * w / 2, pz - uz * w / 2), (px + ux * w / 2, pz + uz * w / 2),
                 (px + ux * w / 2 - vx * t, pz + uz * w / 2 - vz * t), (px - ux * w / 2 - vx * t, pz - uz * w / 2 - vz * t)], y, y + h, mat)


def mughal_gate(b, o, t, n, W, D, H, chhatris=7):
    """A Shahjahani gatehouse: a block W wide and D deep with a tall pointed arch in
    its outer face, octagonal towers at the corners crowned by domed chhatris, and a
    row of small white chhatris along the parapet between them."""
    o, t, n = Vector((o[0], 0, o[1])), Vector(t).normalized(), Vector(n).normalized()
    up = Vector((0, 1, 0))
    P = lambda s, d, y=0.0: o + t * s + n * d + up * y
    rec = 3.0
    plan = [P(-W / 2, -D / 2), P(W / 2, -D / 2), P(W / 2, D / 2 - rec - 0.2), P(-W / 2, D / 2 - rec - 0.2)]
    b.prism([(p.x, p.z) for p in plan], 0, H, "redstone")
    face = P(0, D / 2)
    b.arched_wall(face, t, n, W, H, W * 0.28, H * 0.5, rec, "redstone", "redstone_dk", pointed=0.32, segs=10)
    for sgn in (-1, 1):  # close the sides of the face
        e0, e1 = P(sgn * W / 2, D / 2 - rec - 0.2), P(sgn * W / 2, D / 2)
        b.poly([e0, e1, e1 + up * H, e0 + up * H], "redstone", t * sgn)
    # panels of white marble inlay framing the arch
    for sgn in (-1, 1):
        for k, y in enumerate((H * 0.2, H * 0.55)):
            p0 = P(sgn * W * 0.32, D / 2 + 0.05, y)
            b.poly([p0 - t * 2.2, p0 + t * 2.2, p0 + t * 2.2 + up * H * 0.22, p0 - t * 2.2 + up * H * 0.22], "redstone_dk", n)
    b.poly([P(-W * 0.2, D / 2 + 0.05, H * 0.86), P(W * 0.2, D / 2 + 0.05, H * 0.86), P(W * 0.2, D / 2 + 0.05, H * 0.95), P(-W * 0.2, D / 2 + 0.05, H * 0.95)], "marble", n)
    # parapet with battlements
    for d0, d1 in ((D / 2 - 0.8, D / 2), (-D / 2, -D / 2 + 0.8)):
        q = [P(-W / 2, d0), P(W / 2, d0), P(W / 2, d1), P(-W / 2, d1)]
        b.prism([(p.x, p.z) for p in q], H, H + 1.2, "redstone")
    # octagonal towers at the four corners, each with a chhatri
    for sgn in (-1, 1):
        for dd, big in ((D / 2 - 1.0, True), (-D / 2 + 1.0, False)):
            c = P(sgn * (W / 2 + 1.5), dd)
            r = 4.6 if big else 3.6
            top = H + (5.0 if big else 3.0)
            b.lathe(c.x, c.z, [(r, 0), (r, top), (r + 0.5, top), (r + 0.5, top + 0.8)], 8, "redstone", cap=True)
            b.chhatri(c.x, top + 0.8, c.z, r * 0.8, r * 2.3, "redstone", "marble", posts=6, seg=8, fin=0)
    # the row of small chhatris over the arch, and the flag
    for i in range(chhatris):
        s = -W * 0.36 + W * 0.72 * i / (chhatris - 1)
        c = P(s, D / 2 - 1.6)
        b.chhatri(c.x, H + 1.2, c.z, 1.35, 4.4, "marble", "marble", posts=6, seg=8, fin=0)
    return P


def flag(b, x, y, z, h=14.0, w=6.0):
    b.lathe(x, z, [(0.18, y), (0.1, y + h), (0.0, y + h + 0.3)], 6, "white", cap=False)
    fh = w * 2 / 3
    for k, m in enumerate(("saffron", "white", "flag_green")):
        y1 = y + h - k * fh / 3
        b.poly([(x, y1 - fh / 3, z), (x + w, y1 - fh / 3, z), (x + w, y1, z), (x, y1, z)], m, (0, 0, 1))
        b.poly([(x, y1 - fh / 3, z - 0.02), (x + w, y1 - fh / 3, z - 0.02), (x + w, y1, z - 0.02), (x, y1, z - 0.02)], m, (0, 0, -1))


def marble_pavilion(b, x0, x1, z0, z1, h, bays, front=(-1, 0, 0), corners=True, mat="marble"):
    """A Shahjahani pavilion of white marble: a plinth, an arcade of engrailed arches
    on its front, a flat roof with a parapet and a chhatri at each corner."""
    b.box(x0 - 1.5, x1 + 1.5, 0, 1.2, z0 - 1.5, z1 + 1.5, mat)
    fx, _, fz = front
    if fx:
        xf = x0 if fx < 0 else x1
        b.box(x0 + (2.4 if fx < 0 else 0), x1 - (2.4 if fx > 0 else 0), 1.2, h, z0, z1, mat)
        b.arcade((xf, 1.2, (z0 + z1) / 2), (0, 0, 1), (fx, 0, 0), z1 - z0, h - 1.2, bays, (z1 - z0) / bays * 0.62, (h - 1.2) * 0.58, 2.4, mat, "redstone_dk", pointed=0.18)
    else:
        zf = z0 if fz < 0 else z1
        b.box(x0, x1, 1.2, h, z0 + (2.4 if fz < 0 else 0), z1 - (2.4 if fz > 0 else 0), mat)
        b.arcade(((x0 + x1) / 2, 1.2, zf), (1, 0, 0), (0, 0, fz), x1 - x0, h - 1.2, bays, (x1 - x0) / bays * 0.62, (h - 1.2) * 0.58, 2.4, mat, "redstone_dk", pointed=0.18)
    b.box(x0 - 0.3, x1 + 0.3, h, h + 0.9, z0 - 0.3, z1 + 0.3, mat)
    if corners:
        for cx in (x0 + 1.8, x1 - 1.8):
            for cz in (z0 + 1.8, z1 - 1.8):
                b.chhatri(cx, h + 0.9, cz, 1.7, 5.4, mat, "marble", posts=6, seg=8, fin=0)


def red_fort():
    """Red Fort (1639-48). The walls follow their outline in the map data: 2.4 km
    round an irregular octagon, 22 m high on the city side and lower toward the old
    river bank, with round bastions, battlements and chhatris. Lahori Gate (the
    model's origin, where the flag flies) and Delhi Gate each stand behind
    Aurangzeb's barbican; inside are the red Diwan-i-Aam and the white marble
    pavilions along the east wall, each where its footprint in the data is."""
    b = IB("Red Fort")
    ox, oz = -222.5, 33.5  # Lahori Gate, in the map data's frame round 28.6562 N, 77.2410 E
    L = lambda x, z: (x - ox, z - oz)
    # wall line, clockwise from the north side of Lahori Gate, with heights
    ring = [(-231, 9), (-207, -296), (-123, -376), (-62, -473), (10, -481), (198, -355), (275, -267),
            (268, -60), (258, 150), (237, 383), (152, 460), (-60, 446), (-104, 443), (-177, 438), (-252, 355), (-232, 58)]
    gaps = {(-60, 446)}  # Delhi Gate stands between these two
    hts = [22, 22, 22, 22, 20, 18, 16, 16, 16, 17, 17, 17, 17, 19, 21]
    for i in range(len(ring) - 1):
        a, c = ring[i], ring[i + 1]
        if a in gaps:
            continue
        h = hts[i]
        a2, c2 = L(*a), L(*c)
        flat_box(b, a2, c2, 9.0, 0, h, "redstone")
        # outward is to the left of the clockwise walk (x east, z south)
        dx, dz = c2[0] - a2[0], c2[1] - a2[1]
        l = math.hypot(dx, dz)
        out = (dz / l * 4.5, -dx / l * 4.5)
        merlons(b, a2, c2, out, h, "redstone", h=1.8, step=6.0, w=2.8)
        # a string course of white stone near the top, as on the real walls
        flat_box(b, (a2[0] + out[0] * 1.02, a2[1] + out[1] * 1.02), (c2[0] + out[0] * 1.02, c2[1] + out[1] * 1.02), 0.3, h - 3.2, h - 2.6, "buffstone")
    # round bastions at the corners and along the city side, with chhatris on the big ones
    for i, p in enumerate(ring[1:-1], 1):
        if p in gaps or ring[i - 1] in gaps and False:
            continue
        x, z = L(*p)
        h = hts[min(i, len(hts) - 1)] + 2.0
        big = p in ((-207, -296), (10, -481), (275, -267), (237, 383), (-252, 355), (-62, -473))
        r = 9.0 if big else 7.0
        b.lathe(x, z, [(r + 1.2, 0), (r, h * 0.3), (r, h), (r + 0.4, h), (r + 0.4, h + 1.2)], 14, "redstone", cap=True)
        if big:
            b.chhatri(x, h + 1.2, z, 3.6, 9.5, "redstone", "marble", posts=6, seg=8, fin=0)
    # extra towers along the long city-side walls
    for a, c in (((-231, 9), (-207, -296)), ((-252, 355), (-232, 58)), ((-177, 438), (-252, 355))):
        for f in (0.33, 0.66):
            x, z = L(a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f)
            b.lathe(x, z, [(7.0, 0), (6.4, 8), (6.4, 23.5), (6.8, 23.5), (6.8, 24.7)], 12, "redstone", cap=True)
    # Lahori Gate (its footprint: 23 m deep, 49 m wide), facing west, with the flag
    mughal_gate(b, L(-222.5, 33.5), (0, 0, -1), (-1, 0, 0), 46, 23, 22, chhatris=7)
    flag(b, *(lambda p: (p[0] - 3, 25.0, p[1]))(L(-222.5, 33.5)), h=16.0, w=6.0)
    # Aurangzeb's barbican in front of it (outline from the map data)
    barb = [(-250, 14), (-260, 13), (-262, 48), (-234, 49), (-235, 66), (-281, 66), (-281, -5), (-250, -4), (-232, -3), (-232, 15)]
    bl = [L(*p) for p in barb]
    for i in range(len(bl)):
        a, c = bl[i], bl[(i + 1) % len(bl)]
        if math.hypot(c[0] - a[0], c[1] - a[1]) < 4:
            continue
        flat_box(b, a, c, 3.0, 0, 15.0, "redstone")
    # Delhi Gate (footprint 46 m by 16 m), facing south, and its barbican
    mughal_gate(b, L(-82, 439), (1, 0, 0), (0, 0, 1), 40, 16, 20, chhatris=5)
    db = [(-122, 495), (-115, 468), (-113, 448), (-101, 448), (-100, 482), (-66, 482), (-66, 448), (-50, 448), (-52, 500), (-120, 499)]
    dl = [L(*p) for p in db]
    for i in range(len(dl)):
        a, c = dl[i], dl[(i + 1) % len(dl)]
        flat_box(b, a, c, 3.0, 0, 14.0, "redstone")
    # stone elephants either side of Delhi Gate
    for sx in (-1, 1):
        x, z = L(-82 + sx * 11, 452)
        b.box(x - 1.4, x + 1.4, 0, 1.2, z - 3, z + 3, "redstone")
        b.box(x - 1.1, x + 1.1, 1.2, 3.6, z - 2.4, z + 2.0, "buffstone")
    # Diwan-i-Aam (footprint 34 m by 54 m), its arcade of nine arches facing west
    x0, z0 = L(118, 26)
    x1, z1 = L(146, 80)
    b.box(x0 - 3, x1 + 1, 0, 1.4, z0 - 2, z1 + 2, "redstone")
    b.box(x0 + 2.6, x1, 1.4, 11.5, z0, z1, "redstone")
    b.arcade((x0, 1.4, (z0 + z1) / 2), (0, 0, 1), (-1, 0, 0), z1 - z0, 10.1, 9, 3.9, 5.6, 2.6, "redstone", "redstone_dk", pointed=0.18)
    for zz in (z0, z1):
        b.arcade(((x0 + x1) / 2, 1.4, zz), (1, 0, 0), (0, 0, -1 if zz == z0 else 1), x1 - x0, 10.1, 3, 5.0, 5.6, 2.6, "redstone", "redstone_dk", pointed=0.18)
    b.box(x0 - 0.3, x1 + 0.3, 11.5, 12.6, z0 - 0.3, z1 + 0.3, "redstone")
    for zz in (z0 + 1.6, z1 - 1.6):
        b.chhatri(x0 + 1.6, 12.6, zz, 1.8, 5.6, "redstone", "marble", posts=6, seg=8, fin=0)
    # the white marble pavilions on the east wall, each on its footprint in the map data
    for (bx0, bx1, bz0, bz1), h, bays, corners in (
        ((226, 265, -78, -56), 11.5, 5, True),   # Diwan-i-Khas
        ((240, 263, -45, -15), 9.0, 5, True),    # Khas Mahal
        ((239, 268, -3, 17), 8.5, 3, False),     # Tasbih Khana and Khwabgah
        ((234, 260, 32, 82), 9.0, 7, False),     # Rang Mahal
        ((222, 251, 170, 200), 9.0, 5, True),    # Mumtaz Mahal
    ):
        a0 = L(bx0, bz0)
        a1 = L(bx1, bz1)
        marble_pavilion(b, a0[0], a1[0], a0[1], a1[1], h, bays, (-1, 0, 0), corners)
    # Moti Masjid: a small white mosque with three bulbous domes
    a0, a1 = L(199, -79), L(219, -64)
    b.box(a0[0], a1[0], 0, 9.0, a0[1], a1[1], "marble")
    for k in (-1, 0, 1):
        cz = (a0[1] + a1[1]) / 2 + k * 4.6
        b.lathe(a1[0] - 4.5, cz, [(2.2, 9.0), (2.2, 10.0)], 12, "marble", cap=True)
        b.dome(a1[0] - 4.5, 10.0, cz, 2.2, 3.6, "marble", seg=12, rows=5, onion=0.35, finial=1.6)
    # Shah Burj, the emperor's octagonal tower at the north-east corner
    x, z = L(267, -255)
    b.lathe(x, z, [(7.5, 0), (7.5, 19.0), (8.0, 19.0), (8.0, 20.0)], 8, "marble", cap=True)
    b.chhatri(x, 20.0, z, 3.4, 8.0, "marble", "marble", posts=6, seg=8, fin=0)
    # the lawns of the inner courts and the moat (dry now) along the city side
    return b.finish()


def new_parliament():
    """The new Parliament House (2023): a triangular building, its corners cut, on
    its outline in the map data, four storeys of red and buff Rajasthan sandstone.
    The Lok Sabha and Rajya Sabha chambers rise from two wings and a hall from the
    third; the central Constitution Hall carries the 6.5 m national emblem, the
    four lions, at 39.6 m."""
    b = IB("New Parliament House")
    # outline relative to 28.6171 N, 77.2100 E; the model is centred on the triangle
    ox, oz = -3.0, 1.0
    L = lambda x, z: (x - ox, z - oz)
    out = [L(*p) for p in ((-62, -77), (-30, -97), (104, -16), (100, 28), (-30, 93), (-67, 75))]
    b.box(-135, 135, -0.25, 0.05, -125, 125, "lawn")
    # plinth, red sandstone ground floor, buff upper floors, cornice
    def ring(scale, y0, y1, mat):
        cx = sum(p[0] for p in out) / 6
        cz = sum(p[1] for p in out) / 6
        b.prism([(cx + (x - cx) * scale, cz + (z - cz) * scale) for x, z in out], y0, y1, mat)
    ring(1.03, 0, 1.6, "redstone")
    ring(1.0, 1.6, 6.5, "redstone")
    ring(0.995, 6.5, 17.0, "rb_windows")
    ring(1.01, 17.0, 18.4, "redstone")
    # the two chambers (their footprints in the data) under shallow domed roofs
    for lobe in (((-36, -36), (-32, -47), (-18, -59), (-3, -60), (11, -56), (19, -45), (-32, -19)),
                 ((-34, 16), (12, 47), (3, 56), (-9, 60), (-25, 56), (-34, 48), (-40, 32), (-39, 24))):
        pts = [L(*p) for p in lobe]
        b.prism(pts, 18.4, 23.5, "buffstone")
        cx = sum(p[0] for p in pts) / len(pts)
        cz = sum(p[1] for p in pts) / len(pts)
        inner = [(cx + (x - cx) * 0.78, cz + (z - cz) * 0.78) for x, z in pts]
        b.prism(inner, 23.5, 25.0, "redstone")
        b.dome(cx, 25.0, cz, 11.0, 3.6, "dome_copper", seg=16, rows=4)
    # the third wing's hall round its open court
    hexa = [L(*p) for p in ((26, -16), (53, -29), (77, -13), (76, 15), (47, 29), (24, 15))]
    b.prism(hexa, 18.4, 22.0, "buffstone")
    # the Constitution Hall at the centre: a triangular drum with a stepped roof
    tri = [L(*p) for p in ((-20, -18), (24, 3), (-20, 22))]
    cx = sum(p[0] for p in tri) / 3
    cz = sum(p[1] for p in tri) / 3
    b.prism(tri, 18.4, 28.5, "rb_windows")
    b.prism([(cx + (x - cx) * 1.06, cz + (z - cz) * 1.06) for x, z in tri], 28.5, 29.6, "redstone")
    b.prism([(cx + (x - cx) * 0.7, cz + (z - cz) * 0.7) for x, z in tri], 29.6, 31.6, "buffstone")
    b.prism([(cx + (x - cx) * 0.4, cz + (z - cz) * 0.4) for x, z in tri], 31.6, 33.1, "redstone")
    # the national emblem: four lions back to back on a drum with the wheel
    b.lathe(cx, cz, [(1.9, 33.1), (1.9, 34.4), (1.6, 34.4), (1.6, 35.0)], 16, "dome_copper", cap=True)
    for k in range(4):
        a = TAU * k / 4 + 0.3
        dx, dz = math.cos(a), math.sin(a)
        px, pz = cx + dx * 0.75, cz + dz * 0.75
        b.box(px - 0.55, px + 0.55, 35.0, 37.6, pz - 0.55, pz + 0.55, "dome_copper")
        b.box(px + dx * 0.55 - 0.45, px + dx * 0.55 + 0.45, 37.0, 39.0, pz + dz * 0.55 - 0.45, pz + dz * 0.55 + 0.45, "dome_copper")
    b.lathe(cx, cz, [(0.9, 37.6), (0.9, 39.6), (0.0, 39.6)], 10, "dome_copper", cap=False)
    # entrance porches on the three faces
    for (x, z), (nx, nz) in ((L(-64, 0), (-1, 0)), (L(102, 6), (1, 0)), (L(-46, -87), (-0.53, -0.85))):
        b.box(x - 6 + nx * 3, x + 6 + nx * 3, 0, 12.0, z - 6 + nz * 3, z + 6 + nz * 3, "buffstone")
    return b.finish()


def chinnaswamy():
    """M. Chinnaswamy Stadium (1969), on its outline in the map data: a near-round
    ground about 145 m across inside stands that reach out to about 110 m from the
    centre, the upper tiers under white cantilevered roofs carrying solar panels,
    and floodlight masts round the rim."""
    b = IB("Chinnaswamy Stadium")
    seg = 48
    rf, r1, r2 = 72.0, 82.0, 106.0
    # the outfield and the pitch square
    b.lathe(0, 0, [(rf, 0.05), (rf, 0.15)], seg, "lawn", cap=True)
    b.box(-2.5, 2.5, 0.15, 0.25, -11, 11, "sand")
    # boundary wall and the stands: a raked bowl from the boundary out to the rim
    prof = [(rf, 0.0), (rf, 1.4), (rf + 1.0, 1.4), (r1, 6.0), (r1 + 4.0, 6.0), (r2 - 4.0, 21.0), (r2, 21.0), (r2, 0.0)]
    ring = [(math.cos(TAU * s / seg), math.sin(TAU * s / seg)) for s in range(seg)]
    for k in range(len(prof) - 1):
        (ra, ya), (rb, yb) = prof[k], prof[k + 1]
        mat = "concrete" if k in (0, 1, 2, 6) else "seats"
        for s in range(seg):
            a, c = ring[s], ring[(s + 1) % seg]
            P = [(a[0] * ra, ya, a[1] * ra), (c[0] * ra, ya, c[1] * ra), (c[0] * rb, yb, c[1] * rb), (a[0] * rb, yb, a[1] * rb)]
            mx, mz = (a[0] + c[0]) / 2, (a[1] + c[1]) / 2
            # normal of the profile segment: into and up the bowl, or out of the outer wall
            dy, dr = yb - ya, rb - ra
            b.poly(P, mat, (-dy * mx, dr, -dy * mz))
    # the roof over the upper tier: cantilevered from the rim, in sections with gaps between stands
    roofs = [(-0.35, 0.95), (1.25, 2.3), (2.6, 3.55), (3.85, 4.7), (5.0, 5.75)]
    for a0, a1 in roofs:
        n = max(3, int((a1 - a0) / (TAU / seg)))
        for i in range(n):
            t0 = a0 + (a1 - a0) * i / n
            t1 = a0 + (a1 - a0) * (i + 1) / n
            c0, s0, c1, s1 = math.cos(t0), math.sin(t0), math.cos(t1), math.sin(t1)
            yo, yi = 31.0, 33.5
            ro, ri = r2 + 1.0, r1 + 6.0
            top = [(c0 * ro, yo, s0 * ro), (c1 * ro, yo, s1 * ro), (c1 * ri, yi, s1 * ri), (c0 * ri, yi, s0 * ri)]
            b.poly(top, "roof_white", (0, 1, 0))
            b.poly([(x, y - 0.6, z) for x, y, z in top], "roof_white", (0, -1, 0))
            # solar panels on the roof
            pan = [(c0 * (ro - 2), yo + 0.25 + 0.1, s0 * (ro - 2)), (c1 * (ro - 2), yo + 0.25 + 0.1, s1 * (ro - 2)),
                   (c1 * (ri + 3), yi + 0.25 - 0.05, s1 * (ri + 3)), (c0 * (ri + 3), yi + 0.25 - 0.05, s0 * (ri + 3))]
            b.poly(pan, "solar", (0, 1, 0))
            # rear columns holding the cantilever
            if i % 2 == 0:
                b.lathe(c0 * (r2 - 1), s0 * (r2 - 1), [(0.6, 21.0), (0.6, 31.0)], 6, "roof_white", cap=False)
            # the outer face of the upper storey under the roof
            b.poly([(c0 * r2, 21.0, s0 * r2), (c1 * r2, 21.0, s1 * r2), (c1 * r2, 31.0, s1 * r2), (c0 * r2, 31.0, s0 * r2)], "concrete", (c0 + c1, 0, s0 + s1))
    # the pavilion block on the west side, below the roof, with its glass boxes
    b.box(-r2 + 2, -r1 + 2, 6.0, 21.0, -24, 24, "glass_blue")
    # floodlight masts round the rim
    for k in range(6):
        a = TAU * (k + 0.5) / 6
        x, z = math.cos(a) * (r2 + 6), math.sin(a) * (r2 + 6)
        b.lathe(x, z, [(1.4, 0), (0.7, 58.0)], 8, "concrete", cap=True)
        tx, tz = -math.sin(a), math.cos(a)
        rx, rz = -math.cos(a) * 1.2, -math.sin(a) * 1.2
        b.poly([(x - tx * 6 + rx, 56.0, z - tz * 6 + rz), (x + tx * 6 + rx, 56.0, z + tz * 6 + rz),
                (x + tx * 6 + rx, 64.0, z + tz * 6 + rz), (x - tx * 6 + rx, 64.0, z - tz * 6 + rz)], "led", (-math.cos(a), 0.2, -math.sin(a)))
        b.poly([(x - tx * 6, 56.0, z - tz * 6), (x + tx * 6, 56.0, z + tz * 6),
                (x + tx * 6, 64.0, z + tz * 6), (x - tx * 6, 64.0, z - tz * 6)], "concrete", (math.cos(a), 0, math.sin(a)))
    return b.finish()


# ============================ Dubai (added) ============================

def ub_tower():
    """UB Tower, UB City (2008): the 123 m tower of the UB City complex, its
    star-shaped plan taken from its outline in the map data, a reflective glass
    shaft on a granite base, closed by a tapering metal crown and a short finial."""
    b = IB("UB City")
    ring = [(11.4, -10.0), (21.7, -5.3), (21.2, -4.0), (16.4, 6.5), (18.2, 11.2), (13.9, 12.2), (14.7, 23.2),
            (5.2, 18.5), (-7.8, 23.2), (-12.8, 12.0), (-25.1, 6.7), (-22.3, 1.0), (-24.1, 0.2), (-16.6, -16.5),
            (-13.3, -15.0), (-10.8, -20.0), (-5.1, -17.5), (5.2, -12.8), (9.7, -13.8)]
    # the outline as drawn runs clockwise seen from above in three's axes: flip it
    area = sum(ring[i][0] * ring[(i + 1) % len(ring)][1] - ring[(i + 1) % len(ring)][0] * ring[i][1] for i in range(len(ring)))
    if area > 0:
        ring = ring[::-1]
    cx = sum(p[0] for p in ring) / len(ring)
    cz = sum(p[1] for p in ring) / len(ring)
    b.prism(ring, 0, 14.0, "granite")
    b.prism(ring, 14.0, 104.0, "et_glass")
    b.prism([(cx + (x - cx) * 1.02, cz + (z - cz) * 1.02) for x, z in ring], 104.0, 106.0, "granite")
    # the crown: the plan drawn in toward a point in two steps
    lv = [(1.0, 106.0), (0.62, 113.0), (0.2, 118.5)]
    for (k0, y0), (k1, y1) in zip(lv, lv[1:]):
        for i in range(len(ring)):
            a, c = ring[i], ring[(i + 1) % len(ring)]
            pa0 = (cx + (a[0] - cx) * k0, cz + (a[1] - cz) * k0)
            pc0 = (cx + (c[0] - cx) * k0, cz + (c[1] - cz) * k0)
            pa1 = (cx + (a[0] - cx) * k1, cz + (a[1] - cz) * k1)
            pc1 = (cx + (c[0] - cx) * k1, cz + (c[1] - cz) * k1)
            mx, mz = (a[0] + c[0]) / 2 - cx, (a[1] + c[1]) / 2 - cz
            b.poly([(pa0[0], y0, pa0[1]), (pc0[0], y0, pc0[1]), (pc1[0], y1, pc1[1]), (pa1[0], y1, pa1[1])], "et_alu", (mx, 0.6, mz))
    k, y = lv[-1]
    b.poly([(cx + (x - cx) * k, y, cz + (z - cz) * k) for x, z in ring], "et_alu", (0, 1, 0))
    b.lathe(cx, cz, [(1.2, y - 0.5), (0.6, y + 2.5), (0.0, 123.0)], 8, "et_alu", cap=False)
    return b.finish()


def quad_faces(b, x0, x1, y0, y1, z0, z1, mats):
    """Faces of a box, each with its own material (None leaves that face out).
    mats: dict with keys front (+z), back (-z), east (+x), west (-x), top, bottom."""
    f = mats.get
    if f("front"):
        b.poly([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], f("front"), (0, 0, 1))
    if f("back"):
        b.poly([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], f("back"), (0, 0, -1))
    if f("east"):
        b.poly([(x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0)], f("east"), (1, 0, 0))
    if f("west"):
        b.poly([(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)], f("west"), (-1, 0, 0))
    if f("top"):
        b.poly([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], f("top"), (0, 1, 0))
    if f("bottom"):
        b.poly([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], f("bottom"), (0, -1, 0))


def dubai_frame():
    """Dubai Frame (2018), Zabeel Park. 150.2 m tall and 93 m wide (a golden-ratio
    rectangle), 15 m deep as its footprint in the map data has it: two 9 m towers
    joined at the top by the Sky Deck bridge (with a glass floor looking down
    150 m) and at the foot by the low gallery that holds the museum, framing a
    75 m opening. The broad faces are gold panels cut with the Expo 2020 ring
    pattern (drawn by the game's shader); the narrow sides and the bridge's
    underside are glass."""
    b = IB("Dubai Frame")
    W, H, Dp = 93.0, 150.24, 15.0
    hw, hd, pw = W / 2, Dp / 2, 9.0
    top0 = H - 10.5  # underside of the Sky Deck
    low1 = 8.0       # roof of the ground-floor gallery
    G, Gl = "frame_gold", "frame_glass"
    # plaza in the park, a lawn round it
    b.box(-95, 95, -0.25, 0.05, -45, 45, "lawn_dk")
    b.box(-62, 62, 0.05, 0.18, -22, 22, "paving")
    for sx in (-1, 1):
        x0, x1 = sorted((sx * hw, sx * (hw - pw)))
        xo = x0 if sx < 0 else x1  # outer side
        xi = x1 if sx < 0 else x0  # inner side
        for y0, y1 in ((0, low1), (low1, top0), (top0, H)):
            quad_faces(b, x0, x1, y0, y1, -hd, hd, {"front": G, "back": G})
        # outer glass side, the full height
        o = (sx, 0, 0)
        b.poly([(xo, 0, -hd), (xo, 0, hd), (xo, H, hd), (xo, H, -hd)], Gl, o)
        # inner glass side, inside the opening only
        b.poly([(xi, low1, -hd), (xi, low1, hd), (xi, top0, hd), (xi, top0, -hd)], Gl, (-sx, 0, 0))
        b.poly([(x0, H, -hd), (x1, H, -hd), (x1, H, hd), (x0, H, hd)], G, (0, 1, 0))
    xa, xb = -hw + pw, hw - pw
    # the Sky Deck bridge: gold faces, glass floor, gold roof
    quad_faces(b, xa, xb, top0, H, -hd, hd, {"front": G, "back": G, "top": G, "bottom": Gl})
    # the gallery at the foot (the museum is mostly below ground)
    quad_faces(b, xa, xb, 0, low1, -hd, hd, {"front": G, "back": G, "top": Gl})
    # gold trim standing proud round the outer edge of each broad face, as on the real panels
    t, s = 0.35, 0.9
    for sz in (-1, 1):
        z0, z1 = sorted((sz * hd, sz * (hd + t)))
        n = {"front": G, "back": G, "top": G, "east": G, "west": G, "bottom": G}
        quad_faces(b, -hw, -hw + s, 0, H, z0, z1, n)
        quad_faces(b, hw - s, hw, 0, H, z0, z1, n)
        quad_faces(b, -hw + s, hw - s, H - s, H, z0, z1, n)
        quad_faces(b, xa - s, xa, low1, top0, z0, z1, n)
        quad_faces(b, xb, xb + s, low1, top0, z0, z1, n)
        quad_faces(b, xa - s, xb + s, top0, top0 + s, z0, z1, n)
        quad_faces(b, xa - s, xb + s, low1 - s, low1, z0, z1, n)
    return b.finish()


def emirates_towers():
    """Emirates Towers (2000), Sheikh Zayed Road: the 355 m Office Tower (east)
    and the 309 m Jumeirah Emirates Towers hotel (west), two triangular towers
    whose roofs slope up to a point topped by a needle, clad in silver aluminium
    and reflective glass, joined by the low Boulevard. Both triangles are the
    towers' own outlines in the map data; the complex's other outlines there
    carry the towers' heights by mistake and are cleared."""
    b = IB("Emirates Towers")

    def tower(tri, roof, apex_y, tip):
        # tri: three corners (x, z); the first is the apex the roof rises to
        P, Q, R = tri
        cx = (P[0] + Q[0] + R[0]) / 3
        cz = (P[1] + Q[1] + R[1]) / 3
        b.poly([(x, 0.2, z) for x, z in tri], "et_alu", (0, -1, 0))
        ys = {0: apex_y, 1: roof, 2: roof}
        for i in range(3):
            a, c = tri[i], tri[(i + 1) % 3]
            mx, mz = (a[0] + c[0]) / 2 - cx, (a[1] + c[1]) / 2 - cz
            b.poly([(a[0], 0, a[1]), (c[0], 0, c[1]), (c[0], ys[(i + 1) % 3], c[1]), (a[0], ys[i], a[1])], "et_glass", (mx, 0, mz))
        # the sloping roof
        b.poly([(P[0], apex_y, P[1]), (Q[0], roof, Q[1]), (R[0], roof, R[1])], "et_alu", (0, 1, 0))
        # aluminium strips up each corner
        for i, (x, z) in enumerate(tri):
            dx, dz = x - cx, z - cz
            l = math.hypot(dx, dz)
            ux, uz = dx / l, dz / l
            top = ys[i]
            b.lathe(x - ux * 0.6, z - uz * 0.6, [(1.6, 0), (1.6, top + 0.5)], 6, "et_alu", cap=True)
        # the needle at the apex
        b.lathe(P[0] - (P[0] - cx) * 0.06, P[1] - (P[1] - cz) * 0.06,
                [(1.4, apex_y - 2), (0.9, apex_y + (tip - apex_y) * 0.4), (0.25, tip - 1), (0.0, tip)], 8, "et_alu", cap=False)

    # corners from the map data, relative to the complex (25.2176 N, 55.2830 E)
    tower([(64, 29), (91, -18), (37, -17)], 248.0, 332.0, 355.0)    # Office Tower, apex to the south
    tower([(-62, -29), (-37, 19), (-91, 16)], 220.0, 292.0, 309.0)  # hotel, apex to the north
    # three-storey terraced podiums round each tower and the two-storey Boulevard between them
    for tri in (((64, 29), (91, -18), (37, -17)), ((-62, -29), (-37, 19), (-91, 16))):
        cx = sum(p[0] for p in tri) / 3
        cz = sum(p[1] for p in tri) / 3
        big = [(cx + (x - cx) * 1.45, cz + (z - cz) * 1.45) for x, z in tri]
        b.prism(big, 0, 12.5, "stone")
    b.prism([(-40, -14), (40, -22), (44, 8), (-36, 16)], 0, 10.0, "stone")
    b.box(-36, 40, 10.0, 11.0, -12, 6, "et_glass")
    # gardens and pools round the base
    b.box(-130, 130, -0.25, 0.05, -95, 95, "lawn_dk")
    return b.finish()



# ---------- Real outlines saved from the map data (scripts/footprints.ts) ----------
import json as _json
_FP_CACHE = {}


def outline(name, k=1.0, i=0):
    """The building's outline from the map data, in metres about its centroid,
    wound counter-clockwise seen from above, scaled by k toward the centre."""
    if CITY not in _FP_CACHE:
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), f"{CITY}-footprints.json")
        _FP_CACHE[CITY] = _json.load(open(path)) if os.path.exists(path) else {}
    ring = [tuple(p) for p in _FP_CACHE[CITY][name]["outlines"][i]["ring"]]
    area = sum(ring[j][0] * ring[(j + 1) % len(ring)][1] - ring[(j + 1) % len(ring)][0] * ring[j][1] for j in range(len(ring)))
    if area > 0:
        ring = ring[::-1]
    return [(x * k, z * k) for x, z in ring]


def scaled(plan, k):
    return [(x * k, z * k) for x, z in plan]


def corner_piers(b, plan, y0, y1, r, mat, k1=1.0):
    for x, z in plan:
        b.tube((x, y0, z), (x * k1, y1, z * k1), r, r, 4, mat, caps=False)


def marina_101():
    """Marina 101 (2017), 425 m to its tip, top floor 371 m: the tallest tower in
    Dubai Marina. A square plan set diagonally on its plot, silver glass between
    light piers that run up each corner, closed by an open crown that draws the
    four corners in to a short mast."""
    b = IB("Marina 101")
    foot = outline("Marina 101")
    b.prism(foot, 0, 14, "paving")
    shaft = scaled(foot, 0.74)
    b.prism(shaft, 14, 362, "et_glass", "white", rows=24)
    corner_piers(b, scaled(foot, 0.76), 14, 362, 1.4, "white")
    b.prism(scaled(foot, 0.66), 362, 371, "white")
    b.loft([(scaled(foot, 0.67), 366), (scaled(foot, 0.67), 368)], "led", False)
    # the crown: four corner ribs leaning in to a ring, glass between
    top = scaled(foot, 0.3)
    for (x0, z0), (x1, z1) in zip(scaled(foot, 0.66), top):
        b.tube((x0, 371, z0), (x1, 404, z1), 1.6, 1.0, 6, "white")
    b.loft([(scaled(foot, 0.62), 371), (scaled(foot, 0.3), 404)], "et_glass", True, False, "white")
    b.loft([(scaled(foot, 0.32), 403), (scaled(foot, 0.32), 405)], "led", False)
    b.tube((0, 404, 0), (0, 425, 0), 2.2, 0.35, 8, "bk_steel")
    b.parts.append(["cyl", 0, 0, 22, 0, 425])
    return b.finish()


def marina_23():
    """23 Marina (2012), 392.8 m: the residential tower with a private pool on
    every duplex. Grey glass in a white grid up to its top floor at 313 m, then a
    tall ribbed crown, a pointed dome held by four corner turrets, to its finial."""
    b = IB("23 Marina")
    foot = outline("23 Marina")
    b.prism(foot, 0, 12, "paving")
    b.prism(scaled(foot, 0.82), 12, 313, "et_glass", "white", rows=22)
    corner_piers(b, scaled(foot, 0.84), 12, 313, 1.3, "white")
    b.prism(scaled(foot, 0.86), 313, 318, "white")
    b.loft([(scaled(foot, 0.87), 315), (scaled(foot, 0.87), 317)], "led", False)
    # four turrets at the corners of the crown (the outline's sharpest corners)
    pl = scaled(foot, 0.62)
    cs = sorted(pl, key=lambda p: -(p[0] ** 2 + p[1] ** 2))[:4]
    for x, z in cs:
        b.lathe(x, z, [(3.0, 318), (3.0, 342), (2.2, 346), (0.0, 352)], 8, "white")
    # the ribbed pointed dome
    r = 17.0
    prof = []
    for i in range(9):
        a = (math.pi / 2) * i / 8
        prof.append((r * math.cos(a) ** 0.85, 318 + 52 * math.sin(a) ** 1.35))
    star = [((1.0 if s % 2 == 0 else 0.9) * math.cos(TAU * s / 16), (1.0 if s % 2 == 0 else 0.9) * math.sin(TAU * s / 16)) for s in range(16)]
    b.lathe(0, 0, prof, 16, "white", plan=star, cap=False)
    b.lathe(0, 0, [(1.8, 369), (1.2, 376), (0.25, 392.8)], 8, "bk_steel")
    b.parts.append(["cyl", 0, 0, 24, 0, 392.8])
    return b.finish()


def elite_residence():
    """Elite Residence (2012), 380.5 m: blue glass held by white piers, its top
    stepping in twice to a crown of four arches that carry a gilded sphere and
    its spike."""
    b = IB("Elite Residence")
    foot = outline("Elite Residence")
    b.prism(foot, 0, 10, "paving")
    b.prism(scaled(foot, 0.86), 10, 318, "glass_blue", "stone", rows=22)
    corner_piers(b, scaled(foot, 0.88), 10, 318, 1.2, "stone")
    b.prism(scaled(foot, 0.72), 318, 336, "glass_blue", "stone", rows=2)
    b.prism(scaled(foot, 0.56), 336, 346, "stone")
    b.loft([(scaled(foot, 0.57), 341), (scaled(foot, 0.57), 343)], "led", False)
    pl = scaled(foot, 0.46)
    for x, z in pl:  # four legs rising to meet under the sphere
        b.tube((x, 346, z), (x * 0.25, 362, z * 0.25), 1.5, 1.0, 6, "stone")
    b.ellipsoid((0, 364, 0), (7.5, 7.5, 7.5), "gold", 14, 8)
    b.tube((0, 370, 0), (0, 380.5, 0), 1.0, 0.2, 8, "gold")
    b.parts.append(["cyl", 0, 0, 22, 0, 380.5])
    return b.finish()


def marina_torch():
    """The Marina Torch (2011), 352 m to its spire, top floor 300 m: a square
    tower of warm bronze glass whose top flares out like the head of a torch and
    lights up at night, under a tall spire."""
    b = IB("The Marina Torch")
    foot = outline("The Marina Torch")
    b.prism(foot, 0, 10, "paving")
    b.prism(scaled(foot, 0.7), 10, 292, "glass_bronze", "stone", rows=22)
    corner_piers(b, scaled(foot, 0.71), 10, 292, 1.2, "stone")
    # the torch head: the plan opens out, a band of light, then an open crown
    b.loft([(scaled(foot, 0.7), 292), (scaled(foot, 0.8), 304), (scaled(foot, 0.8), 310)], "glass_bronze", True, False, "stone")
    b.loft([(scaled(foot, 0.81), 304), (scaled(foot, 0.81), 309)], "led", False)
    for (x, z) in scaled(foot, 0.78):
        b.tube((x, 310, z), (x * 0.45, 328, z * 0.45), 1.3, 0.9, 6, "stone")
    b.loft([(scaled(foot, 0.47), 326), (scaled(foot, 0.47), 329)], "led", False)
    b.tube((0, 310, 0), (0, 352, 0), 2.0, 0.3, 8, "bk_steel")
    b.parts.append(["cyl", 0, 0, 22, 0, 352])
    return b.finish()



def address_downtown():
    """The Address Downtown (2008), 306 m, on the Burj Lake beside the Burj
    Khalifa. Its outline in the map data is the hotel's low podium running west
    with the tower's curved plan at its east end; the tower rises in glass with
    pale stone fins and its top is cut back in a long slope to a blade-like
    crown. The model's origin is the tower (ADDRESS_TOWER from the outline), so
    the game's collider stands on the tower, not the podium."""
    b = IB("Address Downtown")
    raw = [tuple(p) for p in outline("Address Downtown")]
    full = [tuple(p) for p in _FP_CACHE[CITY]["Address Downtown"]["outlines"][0]["ring"]]
    lobe = full[8:28]
    cx = sum(p[0] for p in lobe) / len(lobe)
    cz = sum(p[1] for p in lobe) / len(lobe)
    foot = [(x - cx, z - cz) for x, z in raw]
    lobe = [(x - cx, z - cz) for x, z in lobe]
    area = sum(lobe[j][0] * lobe[(j + 1) % len(lobe)][1] - lobe[(j + 1) % len(lobe)][0] * lobe[j][1] for j in range(len(lobe)))
    if area > 0:
        lobe = lobe[::-1]
    b.prism(foot, 0, 22, "stone", "paving")
    inset = [(x * 0.9, z * 0.9) for x, z in lobe]
    b.prism(inset, 22, 236, "et_glass", "stone", rows=18)
    # the sloped top: each level pulls the plan in toward its far (east) edge
    far = max(inset, key=lambda p: p[0])
    rings = []
    for k, y in [(1.0, 236), (0.78, 256), (0.55, 274), (0.33, 290), (0.14, 300)]:
        rings.append(([(far[0] + (x - far[0]) * k, far[1] + (z - far[1]) * k) for x, z in inset], y))
    b.loft(rings, "et_glass", True, False, "stone")
    b.tube((far[0] - 2, 300, far[1]), (far[0] - 2, 306, far[1]), 1.6, 0.3, 6, "stone")
    b.loft([([(x * 0.91, z * 0.91) for x, z in lobe], 233), ([(x * 0.91, z * 0.91) for x, z in lobe], 235)], "led", False)
    b.parts.append(["cyl", 0, 0, 30, 0, 306])
    print("Address Downtown tower offset from outline centroid (x east, z south):", round(cx, 2), round(cz, 2))
    return b.finish()


def secretariat(name, dome_x):
    """North and South Block (1931), Herbert Baker's Secretariat on Raisina Hill:
    four storeys, red Dholpur sandstone at the ground floor and buff above, round
    open courts, and a central dome on a tower 60 m to its top (the map data's
    height). The plan is the map outline."""
    b = IB(name)
    plan = [(x - dome_x, z) for x, z in outline(name)]  # origin at the dome
    dome_x = 0.0
    b.prism(plan, -0.2, 8.0, "redstone", top="buffstone")
    b.prism(scaled(plan, 1.006), 8.0, 8.8, "buffstone")
    b.prism(plan, 8.8, 23.0, "rb_windows", rows=3)
    b.prism(scaled(plan, 1.01), 23.0, 23.6, "buffstone")  # the chhajja
    b.prism(scaled(plan, 0.997), 23.6, 25.0, "buffstone")
    # the central tower, its colonnaded drum and the dome
    w = 13.0
    b.box(dome_x - w, dome_x + w, 25.0, 37.0, -w, w, "buffstone")
    b.box(dome_x - w - 0.8, dome_x + w + 0.8, 37.0, 37.8, -w - 0.8, w + 0.8, "buffstone")
    b.lathe(dome_x, 0, [(10.6, 37.8), (10.6, 44.5)], 32, "buffstone", cap=False)
    for i in range(16):
        a = TAU * i / 16
        b.lathe(dome_x + 11.6 * math.cos(a), 11.6 * math.sin(a), [(0.55, 37.8), (0.5, 44.0)], 8, "buffstone")
    b.lathe(dome_x, 0, [(12.4, 44.0), (12.4, 45.0), (10.6, 45.2)], 32, "buffstone", cap=False)
    b.dome(dome_x, 45.2, 0, 10.6, 10.4, "buffstone", seg=32, rows=10)
    b.lathe(dome_x, 0, [(1.6, 55.4), (1.6, 57.6), (0.0, 58.4)], 10, "buffstone")
    b.lathe(dome_x, 0, [(0.12, 58.4), (0.12, 60.0)], 6, "gold")
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.chhatri(dome_x + sx * (w - 2.6), 37.8, sz * (w - 2.6), 2.4, 6.5, "buffstone", "buffstone", posts=6)
    return b.finish()


def north_block():
    return secretariat("North Block", -25.0)


def south_block():
    return secretariat("South Block", -24.0)


def offset_ring(ring, d):
    """The ring moved d metres outward (negative: inward) along each corner's bisector.
    The ring has positive area in x/z (the map's own winding)."""
    n = len(ring)
    out = []
    for i in range(n):
        (ax, az), (bx, bz), (cx, cz) = ring[i - 1], ring[i], ring[(i + 1) % n]
        e1 = (bx - ax, bz - az)
        e2 = (cx - bx, cz - bz)
        l1 = math.hypot(*e1) or 1.0
        l2 = math.hypot(*e2) or 1.0
        # outward normals of a counter-clockwise ring (seen from above, x east, z south)
        n1 = (e1[1] / l1, -e1[0] / l1)
        n2 = (e2[1] / l2, -e2[0] / l2)
        mx, mz = n1[0] + n2[0], n1[1] + n2[1]
        ml = math.hypot(mx, mz)
        if ml < 1e-6:
            out.append((bx + n1[0] * d, bz + n1[1] * d))
            continue
        k = d * min(1.6, 2.0 / ml) / ml  # miter, limited at sharp corners
        out.append((bx + mx * k, bz + mz * k))
    return out


def self_crossing(r):
    """True if any two edges of the ring cross (an inset that folded over itself)."""
    n = len(r)
    def cross(p, q, a, b):
        d = lambda u, v, w: (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])
        return d(p, q, a) * d(p, q, b) < 0 and d(a, b, p) * d(a, b, q) < 0
    for i in range(n):
        for j in range(i + 2, n):
            if i == 0 and j == n - 1:
                continue
            if cross(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n]):
                return True
    return False


def simplify_ring(r, tol=0.8):
    """Drops corners that bend the outline by less than tol metres (Douglas-Peucker on a closed ring)."""
    def dp(pts):
        if len(pts) < 3:
            return pts
        (ax, az), (bx, bz) = pts[0], pts[-1]
        L = math.hypot(bx - ax, bz - az) or 1e-9
        best, bi = 0.0, 0
        for i in range(1, len(pts) - 1):
            d = abs((bx - ax) * (az - pts[i][1]) - (ax - pts[i][0]) * (bz - az)) / L
            if d > best:
                best, bi = d, i
        if best <= tol:
            return [pts[0], pts[-1]]
        return dp(pts[: bi + 1])[:-1] + dp(pts[bi:])
    far = max(range(len(r)), key=lambda i: (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2)
    out = dp(r[: far + 1])[:-1] + dp(r[far:] + [r[0]])[:-1]
    return out if len(out) >= 3 else r


def ring_area(r):
    return sum(r[j][0] * r[(j + 1) % len(r)][1] - r[(j + 1) % len(r)][0] * r[j][1] for j in range(len(r))) / 2


def connaught_place():
    """Connaught Place (1933): two rings of two-storey white blocks round Central
    Park, with an open colonnade on the ground floor. Each block is its outline
    and height from the map data; the 63 m flag stands at the centre of the park."""
    b = IB("Connaught Place")
    for o in _FP_CACHE.setdefault(CITY, _json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), f"{CITY}-footprints.json"))))["Connaught Place"]["outlines"]:
        ring = [tuple(p) for p in o["ring"]]
        cx = sum(p[0] for p in ring) / len(ring)
        cz = sum(p[1] for p in ring) / len(ring)
        if o["h"] > 25 or math.hypot(cx, cz) >= 318:
            continue  # the taller buildings stay as the map has them
        ring = simplify_ring(ring)
        if ring_area(ring) < 0:
            ring = ring[::-1]
        a = abs(ring_area(ring))
        h = max(9.0, float(o["h"]))
        arc = 5.6
        if a > 900:
            # the shaded back of the colonnade, the columns in front of it, and the
            # first floor carried over them
            b.prism(ring, -0.2, arc, "cp_shade")
            n = len(ring)
            for i in range(n):
                (ax, az), (bx, bz) = ring[i], ring[(i + 1) % n]
                L = math.hypot(bx - ax, bz - az)
                if L < 6:
                    continue
                nx, nz = (bz - az) / L, -(bx - ax) / L
                k = max(1, int(L / 4.6))
                for j in range(1, k):
                    t = j / k
                    x, z = ax + (bx - ax) * t + nx * 0.7, az + (bz - az) * t + nz * 0.7
                    b.box(x - 0.45, x + 0.45, 0, arc, z - 0.45, z + 0.45, "white")
            up = offset_ring(ring, 0.0)
            b.prism(up, arc, h - 1.0, "white", top="paving", bottom=True)
        else:
            up = ring
            b.prism(ring, -0.2, h - 1.0, "white", top="paving")
        b.prism(offset_ring(up, 0.0), h - 1.0, h - 0.5, "white")
        b.prism(up, h - 0.5, h + 0.4, "white", top="paving")
    # Central Park: the lawn, a paved circle and the flag at its centre
    b.lathe(0, 0, [(134.0, 0.05), (0.0, 0.05)], 64, "lawn", cap=False, smooth=False)
    b.lathe(0, 0, [(22.0, 0.12), (0.0, 0.12)], 32, "paving", cap=False, smooth=False)
    flag(b, 0, 0.12, 0, h=63.0, w=27.0)
    return b.finish()


def st_marks():
    """St Mark's Cathedral (1812) at the west end of MG Road: a cream English
    Baroque church after St Paul's, a cross in plan (the map outline) with a
    rounded chancel, and a dome on a drum over the crossing."""
    b = IB("St Mark's Cathedral")
    plan = outline("St Mark's Cathedral")
    b.prism(plan, -0.2, 0.8, "palace", top="basilica")
    b.prism(plan, 0.8, 11.4, "basilica", top="paving", rows=2)
    b.prism(plan, 11.4, 12.6, "white", top="paving")
    cx, cz = 11.0, 1.2
    b.box(cx - 5.4, cx + 5.4, 12.6, 14.0, cz - 5.4, cz + 5.4, "white")
    b.lathe(cx, cz, [(4.6, 14.0), (4.6, 17.0), (5.0, 17.0), (5.0, 17.5), (4.4, 17.6)], 24, "basilica", cap=False)
    b.dome(cx, 17.6, cz, 4.4, 4.6, "white", seg=24, rows=8)
    b.lathe(cx, cz, [(0.9, 22.0), (0.9, 23.4), (0.0, 24.4)], 8, "white")
    # the west porch's pediment
    b.poly([(-26.8, 11.4, -6.6), (-26.8, 11.4, 2.2), (-26.8, 14.2, -2.2)], "basilica", (-1, 0, 0))
    return b.finish()


BUILDERS = {
    "delhi": [india_gate, qutub_minar, humayun_tomb, jama_masjid, lotus_temple, rashtrapati_bhavan, parliament_house,
              signature_bridge, akshardham, safdarjung_tomb, bangla_sahib, red_fort, new_parliament,
              north_block, south_block, connaught_place],
    "bengaluru": [vidhana_soudha, high_court, bangalore_palace, st_marys_basilica, chinnaswamy, ub_tower, st_marks],
    "dubai": [D.burj_khalifa, D.burj_al_arab, D.ain_dubai, D.cayan, D.princess, D.atlantis, D.museum, D.marriott,
              dubai_frame, emirates_towers, marina_101, marina_23, elite_residence, marina_torch, address_downtown],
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
