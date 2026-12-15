"""Baggage-claim belt and suitcases for the portfolio's hold (section 03).

Run with Blender's Python (bpy 5.x):
  python scripts/blender/baggage.py OUT_DIR [belt|cases|all] [--samples N]

Everything is built in real metres and rendered with Cycles through one
orthographic camera that looks down at the belt at ELEV degrees, so the belt
strip and every suitcase share the same scale and can be laid over each other
in the page. Screen height on that camera: v = z*cos(ELEV) + y*sin(ELEV).

Outputs (PNG, converted to WebP by the build step):
  belt.png      one seamless tile of the belt, TILE_SLATS slats wide
  case-<k>.png  one suitcase standing on the belt, its contact shadow included,
                transparent everywhere else
  baggage.json  px per metre and where the belt and each handle sit in the art
"""
import bpy, bmesh, math, json, os, sys
from mathutils import Vector

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/bag"
WHAT = sys.argv[2] if len(sys.argv) > 2 else "all"
SAMPLES = int(sys.argv[sys.argv.index("--samples") + 1]) if "--samples" in sys.argv else 160
os.makedirs(OUT, exist_ok=True)

ELEV = math.radians(22)
PPM = 1400              # pixels per metre in the art
PITCH = 0.25            # slat pitch along the belt
TILE_SLATS = 4
BELT_Z = 0.42           # top of the slats
BELT_D = 0.92           # belt depth (front to back)
CASE_Y = 0.46           # where the cases stand on the belt (depth)
V_LO, V_HI = 0.38, 1.30 # vertical window of every case image (screen metres)
BELT_V = (0.16, 0.80)   # vertical window of the belt tile
CASE_W = 0.66           # width window of every case image


def v_of(y, z):
    return z * math.cos(ELEV) + y * math.sin(ELEV)


# ---------------------------------------------------------------- scene
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.cycles.max_bounces = 8
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Punchy"
    sc.view_settings.exposure = -0.35
    sc.render.threads_mode = "AUTO"
    w = bpy.data.worlds.new("terminal")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.16, 0.19, 0.21, 1)
    bg.inputs[1].default_value = 0.22
    return sc


def lights():
    # Long strip lights run the length of the hall, so the belt lights the
    # same at every slat and the tile repeats without a seam.
    def strip(name, y, z, energy, color, size_y=0.5):
        d = bpy.data.lights.new(name, "AREA")
        d.shape = "RECTANGLE"; d.size = 60; d.size_y = size_y
        d.energy = energy; d.color = color
        o = bpy.data.objects.new(name, d)
        bpy.context.collection.objects.link(o)
        o.location = (0, y, z)
        o.rotation_euler = (math.atan2(CASE_Y - y, z - 0.8) * -1 if False else 0, 0, 0)
        # aim at the belt
        tgt = Vector((0, CASE_Y, 0.8)); dirv = (tgt - o.location).normalized()
        o.rotation_euler = dirv.to_track_quat("-Z", "Y").to_euler()
        return o
    strip("ceiling", 0.4, 4.2, 2200, (0.93, 0.97, 1.0), 1.2)
    strip("front", -2.6, 2.4, 650, (1.0, 0.93, 0.84), 0.8)
    strip("rim", 3.0, 2.6, 260, (0.62, 0.95, 0.88), 0.5)


def camera(cx, v_lo, v_hi, width):
    c = bpy.data.cameras.new("cam")
    c.type = "ORTHO"
    o = bpy.data.objects.new("cam", c)
    bpy.context.collection.objects.link(o)
    bpy.context.scene.camera = o
    o.rotation_euler = (math.pi / 2 - ELEV, 0, 0)
    fwd = Vector((0, math.cos(ELEV), -math.sin(ELEV)))
    up = Vector((0, math.sin(ELEV), math.cos(ELEV)))
    vc = (v_lo + v_hi) / 2
    o.location = Vector((cx, 0, 0)) + up * vc - fwd * 12
    h = v_hi - v_lo
    c.ortho_scale = max(width, h)
    c.clip_end = 40
    sc = bpy.context.scene
    sc.render.resolution_x = round(width * PPM)
    sc.render.resolution_y = round(h * PPM)
    sc.render.resolution_percentage = 100
    return o


# ---------------------------------------------------------------- helpers
def node_mat(name, build):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    build(nt, bsdf)
    return m


PERIOD = None  # set while rendering the belt tile: texture x wraps every PERIOD metres


def tex_coord(nt):
    if PERIOD is None:
        return nt.nodes.new("ShaderNodeTexCoord").outputs["Object"]
    # World position with x folded onto a circle, so every texture repeats
    # exactly once per tile and the strip tiles without a seam.
    g = nt.nodes.new("ShaderNodeNewGeometry")
    sp = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(g.outputs["Position"], sp.inputs[0])
    th = math_node(nt, "MULTIPLY", sp.outputs[0], 2 * math.pi / PERIOD)
    R = PERIOD / (2 * math.pi)
    cx = math_node(nt, "MULTIPLY", math_node(nt, "COSINE", th), R)
    sx = math_node(nt, "MULTIPLY", math_node(nt, "SINE", th), R)
    cb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(cx, cb.inputs[0]); nt.links.new(sx, cb.inputs[1])
    nt.links.new(math_node(nt, "ADD", sp.outputs[2], math_node(nt, "MULTIPLY", sp.outputs[1], 1.7)), cb.inputs[2])
    return cb.outputs[0]


def noise(nt, vec, scale, detail=6, rough=0.55):
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = rough
    nt.links.new(vec, n.inputs["Vector"])
    return n.outputs["Fac"]


def ramp(nt, fac, stops):
    r = nt.nodes.new("ShaderNodeValToRGB")
    els = r.color_ramp.elements
    els[0].position, els[0].color = stops[0][0], stops[0][1]
    els[1].position, els[1].color = stops[-1][0], stops[-1][1]
    for p, c in stops[1:-1]:
        e = els.new(p); e.color = c
    nt.links.new(fac, r.inputs[0])
    return r.outputs[0]


def mix(nt, a, b, fac, blend="MIX"):
    m = nt.nodes.new("ShaderNodeMix")
    m.data_type = "RGBA"; m.blend_type = blend
    if isinstance(fac, float):
        m.inputs[0].default_value = fac
    else:
        nt.links.new(fac, m.inputs[0])
    for i, v in ((6, a), (7, b)):
        if isinstance(v, tuple):
            m.inputs[i].default_value = v
        else:
            nt.links.new(v, m.inputs[i])
    return m.outputs[2]


def bump(nt, bsdf, height, strength, distance=0.002):
    b = nt.nodes.new("ShaderNodeBump")
    b.inputs["Strength"].default_value = strength
    b.inputs["Distance"].default_value = distance
    nt.links.new(height, b.inputs["Height"])
    nt.links.new(b.outputs[0], bsdf.inputs["Normal"])
    return b


def math_node(nt, op, a, b=None):
    m = nt.nodes.new("ShaderNodeMath"); m.operation = op
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            m.inputs[i].default_value = v
        else:
            nt.links.new(v, m.inputs[i])
    return m.outputs[0]


def edge_wear(nt, amount=1.0):
    """0 on flat faces, toward 1 on worn edges (Cycles pointiness + noise)."""
    # Where a small bevel's normal departs from the true normal, we are on
    # an edge: that is where cases get knocked.
    g = nt.nodes.new("ShaderNodeNewGeometry")
    bv = nt.nodes.new("ShaderNodeBevel"); bv.samples = 8; bv.inputs["Radius"].default_value = 0.012
    dp = nt.nodes.new("ShaderNodeVectorMath"); dp.operation = "DOT_PRODUCT"
    nt.links.new(bv.outputs[0], dp.inputs[0]); nt.links.new(g.outputs["Normal"], dp.inputs[1])
    p = ramp(nt, dp.outputs["Value"], [(0.9, (1, 1, 1, 1)), (0.985, (0, 0, 0, 1))])
    n = noise(nt, tex_coord(nt), 38, 8, 0.6)
    k = math_node(nt, "MULTIPLY", p, math_node(nt, "GREATER_THAN", n, 0.47))
    return math_node(nt, "MULTIPLY", k, amount)


def box(name, size, loc, mat, bevel=0.0, segs=4, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x *= size[0]; v.co.y *= size[1]; v.co.z *= size[2]
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.location = loc; o.rotation_euler = rot
    if bevel:
        m = o.modifiers.new("bevel", "BEVEL")
        m.width = bevel; m.segments = segs; m.limit_method = "NONE"
        m.harden_normals = False
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    return o


def cyl(name, r, depth, loc, mat, rot=(0, 0, 0), verts=32, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name
    o.data.materials.append(mat)
    if bevel:
        m = o.modifiers.new("bevel", "BEVEL"); m.width = bevel; m.segments = 3; m.limit_method = "ANGLE"
    bpy.ops.object.shade_smooth()
    return o


def tube(name, pts, radius, mat, res=12):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"; cu.bevel_depth = radius; cu.bevel_resolution = res // 3; cu.use_fill_caps = True
    sp = cu.splines.new("BEZIER"); sp.bezier_points.add(len(pts) - 1)
    for bp, p in zip(sp.bezier_points, pts):
        bp.co = p; bp.handle_left_type = bp.handle_right_type = "AUTO"
    o = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(o)
    cu.materials.append(mat)
    return o


# ---------------------------------------------------------------- belt
def m_rubber():
    def b(nt, bsdf):
        co = tex_coord(nt)
        n = noise(nt, co, 3.2, 8, 0.62)
        fine = noise(nt, co, 260, 4, 0.5)
        col = ramp(nt, n, [(0.3, (0.010, 0.011, 0.012, 1)), (0.7, (0.024, 0.025, 0.026, 1))])
        # pale scuffs where bags slide
        sc = noise(nt, co, 9, 10, 0.75)
        scuff = ramp(nt, sc, [(0.58, (0, 0, 0, 1)), (0.7, (1, 1, 1, 1))])
        col = mix(nt, col, (0.07, 0.07, 0.068, 1), math_node(nt, "MULTIPLY", scuff, 0.5))
        nt.links.new(col, bsdf.inputs["Base Color"])
        rough = ramp(nt, sc, [(0.5, (0.93, 0, 0, 1)), (0.75, (0.75, 0, 0, 1))])
        nt.links.new(rough, bsdf.inputs["Roughness"])
        bsdf.inputs["Specular IOR Level"].default_value = 0.25
        # moulded ribs across each plate, running front to back
        rib = nt.nodes.new("ShaderNodeTexWave"); rib.wave_type = "BANDS"; rib.bands_direction = "X"
        rib.wave_profile = "SIN"
        g = nt.nodes.new("ShaderNodeNewGeometry"); sp = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(g.outputs["Position"], sp.inputs[0])
        cb = nt.nodes.new("ShaderNodeCombineXYZ")
        nt.links.new(math_node(nt, "MULTIPLY", sp.outputs[0], 2 * math.pi / (20 * 0.025)), cb.inputs[0])
        nt.links.new(cb.outputs[0], rib.inputs["Vector"])
        rib.inputs["Scale"].default_value = 1.0
        h = math_node(nt, "ADD", math_node(nt, "MULTIPLY", rib.outputs["Fac"], 1.0), math_node(nt, "MULTIPLY", fine, 0.3))
        bump(nt, bsdf, h, 0.4, 0.0015)
    return node_mat("rubber", b)


def m_steel(brush_axis="X", tint=(0.62, 0.64, 0.65, 1)):
    def b(nt, bsdf):
        co = tex_coord(nt)
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (1, 400, 400) if brush_axis == "X" else (400, 400, 1)
        nt.links.new(co, mp.inputs["Vector"])
        streak = noise(nt, mp.outputs[0], 3, 4, 0.5)
        col = ramp(nt, streak, [(0.3, tuple(c * 0.82 for c in tint[:3]) + (1,)), (0.7, tint)])
        smudge = noise(nt, co, 4, 6, 0.6)
        col = mix(nt, col, (0.25, 0.26, 0.26, 1), math_node(nt, "MULTIPLY", ramp(nt, smudge, [(0.55, (0, 0, 0, 1)), (0.75, (1, 1, 1, 1))]), 0.4))
        nt.links.new(col, bsdf.inputs["Base Color"])
        bsdf.inputs["Metallic"].default_value = 1.0
        r = ramp(nt, smudge, [(0.4, (0.24, 0, 0, 1)), (0.8, (0.42, 0, 0, 1))])
        nt.links.new(r, bsdf.inputs["Roughness"])
        bsdf.inputs["Anisotropic"].default_value = 0.7
        bump(nt, bsdf, streak, 0.05, 0.0005)
    return node_mat("steel", b)


def m_flat(name, color, rough=0.5, metal=0.0):
    def b(nt, bsdf):
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
    return node_mat(name, b)


def build_belt(x0, x1):
    rub = m_rubber(); steel = m_steel("X"); black = m_flat("bumper", (0.012, 0.012, 0.013, 1), 0.55)
    dark = m_flat("pit", (0.006, 0.007, 0.008, 1), 0.9)
    # Overlapping slats: each plate's leading edge rests on the next one, so
    # the belt reads as a row of shingles with a soft shadow line between.
    n0, n1 = math.floor(x0 / PITCH) - 2, math.ceil(x1 / PITCH) + 2
    for i in range(n0, n1):
        x = i * PITCH + PITCH / 2
        o = box(f"slat{i}", (PITCH + 0.05, BELT_D, 0.018), (x, 0.06 + BELT_D / 2, BELT_Z - 0.012), rub, bevel=0.008, segs=4)
        o.rotation_euler = (0, math.radians(-2.2), 0)
        # rounded nose of the plate
        cyl(f"nose{i}", 0.008, BELT_D, (x + PITCH / 2 + 0.012, 0.06 + BELT_D / 2, BELT_Z - 0.008), rub, rot=(math.pi / 2, 0, 0), verts=16)
    span = (x1 - x0) + 4
    cx = (x0 + x1) / 2
    # gap under the plates, the front skirt and its rubber bumper
    box("pit", (span, BELT_D, 0.12), (cx, 0.06 + BELT_D / 2, BELT_Z - 0.09), dark)
    box("skirt", (span, 0.03, BELT_Z + 0.02), (cx, 0.0, (BELT_Z + 0.02) / 2 - 0.0), steel, bevel=0.004, segs=2)
    cyl("bumper", 0.024, span, (cx, 0.01, BELT_Z + 0.035), black, rot=(0, math.pi / 2, 0), verts=24)
    box("kick", (span, 0.05, 0.07), (cx, 0.02, 0.035), black, bevel=0.01)
    # back lip
    cyl("lip", 0.028, span, (cx, 0.06 + BELT_D + 0.02, BELT_Z + 0.04), black, rot=(0, math.pi / 2, 0), verts=24)
    box("floor", (span, 6, 0.01), (cx, -2.5, -0.005), m_flat("floor", (0.03, 0.035, 0.038, 1), 0.35))


def render_belt():
    global PERIOD
    sc = reset(); lights()
    w = TILE_SLATS * PITCH
    PERIOD = w
    build_belt(-w, 2 * w)
    camera(w / 2, BELT_V[0], BELT_V[1], w)
    sc.render.filepath = os.path.join(OUT, "belt.png")
    bpy.ops.render.render(write_still=True)
    PERIOD = None


# ---------------------------------------------------------------- cases
def m_shell(color, kind):
    """Hard shells: polycarbonate with ribs, or grooved aluminium."""
    def b(nt, bsdf):
        co = tex_coord(nt)
        wear = edge_wear(nt, 1.0)
        dirt = noise(nt, co, 6, 8, 0.65)
        base = ramp(nt, dirt, [(0.3, tuple(c * 0.94 for c in color[:3]) + (1,)), (0.75, color)])
        scr = nt.nodes.new("ShaderNodeTexWave")
        scr.wave_type = "BANDS"; scr.inputs["Scale"].default_value = 3; scr.inputs["Distortion"].default_value = 18
        scr.inputs["Detail"].default_value = 6
        nt.links.new(co, scr.inputs["Vector"])
        scratches = ramp(nt, scr.outputs["Fac"], [(0.0, (0, 0, 0, 1)), (0.02, (1, 1, 1, 1)), (0.05, (0, 0, 0, 1))])
        scratches = math_node(nt, "MULTIPLY", scratches, math_node(nt, "GREATER_THAN", noise(nt, co, 12, 3, 0.5), 0.66))
        if kind == "alu":
            base = mix(nt, base, (0.86, 0.85, 0.82, 1), math_node(nt, "MULTIPLY", wear, 0.3))
            nt.links.new(base, bsdf.inputs["Base Color"])
            bsdf.inputs["Metallic"].default_value = 1.0
            r = math_node(nt, "ADD", math_node(nt, "MULTIPLY", dirt, 0.12), 0.2)
            nt.links.new(r, bsdf.inputs["Roughness"])
            mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1, 1, 1)
            nt.links.new(co, mp.inputs["Vector"])
            grooves = nt.nodes.new("ShaderNodeTexWave")
            grooves.wave_type = "BANDS"; grooves.bands_direction = "Z"; grooves.inputs["Scale"].default_value = 26
            grooves.wave_profile = "SIN"
            nt.links.new(mp.outputs[0], grooves.inputs["Vector"])
            h = math_node(nt, "ADD", grooves.outputs["Fac"], math_node(nt, "MULTIPLY", scratches, 0.08))
            bump(nt, bsdf, h, 0.55, 0.006)
        else:
            dull = mix(nt, base, (0.4, 0.41, 0.4, 1), math_node(nt, "MULTIPLY", wear, 0.35))
            dull = mix(nt, dull, (0.5, 0.52, 0.5, 1), math_node(nt, "MULTIPLY", scratches, 0.12))
            nt.links.new(dull, bsdf.inputs["Base Color"])
            r = math_node(nt, "ADD", math_node(nt, "MULTIPLY", wear, 0.35), 0.28 if kind == "poly" else 0.5)
            nt.links.new(r, bsdf.inputs["Roughness"])
            bsdf.inputs["Coat Weight"].default_value = 0.55 if kind == "poly" else 0.0
            bsdf.inputs["Coat Roughness"].default_value = 0.12
            if kind == "poly":
                ribs = nt.nodes.new("ShaderNodeTexWave")
                ribs.wave_type = "BANDS"; ribs.bands_direction = "X"; ribs.inputs["Scale"].default_value = 3.2
                ribs.wave_profile = "TRI"
                nt.links.new(co, ribs.inputs["Vector"])
                rb = ramp(nt, ribs.outputs["Fac"], [(0.0, (0, 0, 0, 1)), (0.18, (1, 1, 1, 1)), (0.82, (1, 1, 1, 1)), (1.0, (0, 0, 0, 1))])
                bump(nt, bsdf, math_node(nt, "ADD", rb, math_node(nt, "MULTIPLY", scratches, 0.15)), 0.75, 0.01)
            else:  # pebbled polypropylene
                peb = nt.nodes.new("ShaderNodeTexVoronoi"); peb.inputs["Scale"].default_value = 420
                nt.links.new(co, peb.inputs["Vector"])
                bump(nt, bsdf, peb.outputs["Distance"], 0.25, 0.0008)
    return node_mat(f"shell-{kind}", b)


def m_leather(color):
    def b(nt, bsdf):
        co = tex_coord(nt)
        wear = edge_wear(nt, 1.0)
        n = noise(nt, co, 5, 8, 0.6)
        base = ramp(nt, n, [(0.3, tuple(c * 0.72 for c in color[:3]) + (1,)), (0.75, color)])
        base = mix(nt, base, tuple(c * 0.5 for c in color[:3]) + (1,), math_node(nt, "MULTIPLY", wear, 0.7))
        nt.links.new(base, bsdf.inputs["Base Color"])
        grain = nt.nodes.new("ShaderNodeTexVoronoi"); grain.inputs["Scale"].default_value = 260
        nt.links.new(co, grain.inputs["Vector"])
        bump(nt, bsdf, math_node(nt, "ADD", grain.outputs["Distance"], math_node(nt, "MULTIPLY", n, 0.4)), 0.35, 0.0012)
        r = math_node(nt, "ADD", math_node(nt, "MULTIPLY", n, 0.15), 0.42)
        nt.links.new(r, bsdf.inputs["Roughness"])
        bsdf.inputs["Sheen Weight"].default_value = 0.15
        bsdf.inputs["Coat Weight"].default_value = 0.12
    return node_mat("leather", b)


def m_fabric(color):
    def b(nt, bsdf):
        co = tex_coord(nt)
        mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1, 1, 1)
        nt.links.new(co, mp.inputs["Vector"])
        w1 = nt.nodes.new("ShaderNodeTexWave"); w1.bands_direction = "X"; w1.inputs["Scale"].default_value = 160
        w2 = nt.nodes.new("ShaderNodeTexWave"); w2.bands_direction = "Z"; w2.inputs["Scale"].default_value = 160
        for w in (w1, w2):
            nt.links.new(mp.outputs[0], w.inputs["Vector"])
        weave = math_node(nt, "MULTIPLY", w1.outputs["Fac"], w2.outputs["Fac"])
        n = noise(nt, co, 4, 6, 0.6)
        base = ramp(nt, n, [(0.3, tuple(c * 0.8 for c in color[:3]) + (1,)), (0.7, color)])
        base = mix(nt, base, tuple(min(1, c * 1.6) for c in color[:3]) + (1,), math_node(nt, "MULTIPLY", edge_wear(nt), 0.5))
        nt.links.new(base, bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.85
        bsdf.inputs["Sheen Weight"].default_value = 0.25
        bsdf.inputs["Sheen Tint"].default_value = (0.5, 0.55, 0.7, 1)
        bump(nt, bsdf, weave, 0.35, 0.0015)
    return node_mat("fabric", b)


PLASTIC = None


def trolley_bits(W, D, H, z0, plastic, metal):
    """Spinner wheels, telescopic handle housing, top carry handle."""
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * (W / 2 - 0.045), CASE_Y + sy * (D / 2 - 0.04)
            box(f"wh{sx}{sy}", (0.06, 0.06, 0.03), (x, y, z0 - 0.012), plastic, bevel=0.012)
            for k in (-1, 1):
                cyl(f"wheel{sx}{sy}{k}", 0.024, 0.016, (x + k * 0.012, y, z0 - 0.04), plastic, rot=(0, math.pi / 2, 0), verts=24, bevel=0.004)
    # telescopic housing, back of the top
    top = z0 + H
    for sx in (-1, 1):
        box(f"post{sx}", (0.032, 0.022, 0.012), (sx * 0.1, CASE_Y + D / 2 - 0.035, top + 0.002), plastic, bevel=0.005)
    box("grip", (0.25, 0.03, 0.022), (0, CASE_Y + D / 2 - 0.035, top + 0.012), plastic, bevel=0.009)
    # carry handle on top, centred
    for sx in (-1, 1):
        box(f"mount{sx}", (0.03, 0.04, 0.02), (sx * 0.07, CASE_Y - 0.01, top + 0.004), plastic, bevel=0.006)
    h = tube("handle", [(-0.075, CASE_Y - 0.01, top + 0.012), (-0.05, CASE_Y - 0.01, top + 0.04), (0.05, CASE_Y - 0.01, top + 0.04), (0.075, CASE_Y - 0.01, top + 0.012)], 0.011, plastic)
    return (0, CASE_Y - 0.01, top + 0.052)


def seam_band(W, D, H, z0, mat, at_y=None, thick=0.012):
    """The dark zipper band where the two shells meet."""
    o = box("seam", (W + thick, thick * 1.6, H + thick), (0, CASE_Y + (at_y or 0), z0 + H / 2), mat, bevel=0.05, segs=6)
    return o


def build_case(kind):
    """kind: alu, poly-<name>, pp-<name>, leather, fabric. Returns handle top (x,y,z)."""
    plastic = m_flat("plastic", (0.018, 0.019, 0.02, 1), 0.45)
    metal = m_steel("Z", (0.7, 0.71, 0.72, 1))
    z0 = BELT_Z + 0.07
    if kind == "alu":
        W, D, H = 0.42, 0.24, 0.56
        shell = m_shell((0.80, 0.78, 0.74, 1), "alu")
        box("body", (W, D, H), (0, CASE_Y, z0 + H / 2), shell, bevel=0.045, segs=8)
        seam_band(W, D, H, z0, m_flat("seam", (0.02, 0.02, 0.02, 1), 0.6))
        # aluminium corner caps
        for sx in (-1, 1):
            for sz in (0, 1):
                box(f"cap{sx}{sz}", (0.046, D + 0.004, 0.046), (sx * (W / 2 - 0.016), CASE_Y, z0 + sz * H + (0.016 if sz == 0 else -0.016)), m_flat("capm", (0.035, 0.036, 0.038, 1), 0.5), bevel=0.014, segs=4)
        return trolley_bits(W, D, H, z0, plastic, metal), (W, H)
    if kind.startswith("poly") or kind.startswith("pp"):
        color = {"poly-teal": (0.012, 0.075, 0.08, 1), "poly-clay": (0.30, 0.075, 0.035, 1), "pp-graphite": (0.035, 0.038, 0.042, 1), "pp-ivory": (0.55, 0.5, 0.42, 1), "poly-navy": (0.03, 0.05, 0.12, 1)}[kind]
        W, D, H = (0.44, 0.27, 0.62) if kind.startswith("pp") else (0.40, 0.24, 0.56)
        shell = m_shell(color, "poly" if kind.startswith("poly") else "pp")
        box("body", (W, D, H), (0, CASE_Y, z0 + H / 2), shell, bevel=0.06, segs=10)
        seam_band(W, D, H, z0, m_flat("seam", (0.015, 0.015, 0.016, 1), 0.7))
        return trolley_bits(W, D, H, z0, plastic, metal), (W, H)
    if kind == "leather":
        W, D, H = 0.48, 0.2, 0.44
        z0 = BELT_Z + 0.012
        lea = m_leather((0.34, 0.15, 0.06, 1))
        strap_m = m_leather((0.16, 0.07, 0.03, 1))
        brass = m_flat("brass", (0.78, 0.55, 0.24, 1), 0.3, 1.0)
        box("body", (W, D, H), (0, CASE_Y, z0 + H / 2), lea, bevel=0.022, segs=5)
        box("lidline", (W + 0.008, D + 0.008, 0.012), (0, CASE_Y, z0 + H - 0.08), strap_m, bevel=0.005)
        for sx in (-1, 1):
            # straps wrap over the top and down the front
            box(f"strapF{sx}", (0.04, 0.006, H + 0.01), (sx * 0.13, CASE_Y - D / 2 - 0.003, z0 + H / 2), strap_m, bevel=0.002)
            box(f"strapT{sx}", (0.04, D + 0.01, 0.006), (sx * 0.13, CASE_Y, z0 + H + 0.003), strap_m, bevel=0.002)
            box(f"buckle{sx}", (0.052, 0.012, 0.044), (sx * 0.13, CASE_Y - D / 2 - 0.009, z0 + H - 0.14), brass, bevel=0.004)
            box(f"lock{sx}", (0.04, 0.012, 0.03), (sx * 0.2, CASE_Y - D / 2 - 0.006, z0 + H - 0.08), brass, bevel=0.004)
            for sz in (0, 1):
                box(f"corner{sx}{sz}", (0.05, D + 0.008, 0.05), (sx * (W / 2 - 0.012), CASE_Y, z0 + sz * H + (0.012 if sz == 0 else -0.012)), brass, bevel=0.018, segs=4)
        top = z0 + H
        for sx in (-1, 1):
            box(f"loop{sx}", (0.025, 0.03, 0.022), (sx * 0.075, CASE_Y, top + 0.008), brass, bevel=0.006)
        tube("handle", [(-0.075, CASE_Y, top + 0.016), (-0.055, CASE_Y, top + 0.05), (0.055, CASE_Y, top + 0.05), (0.075, CASE_Y, top + 0.016)], 0.013, strap_m)
        return (0, CASE_Y, top + 0.064), (W, H)
    if kind == "fabric":
        W, D, H = 0.42, 0.26, 0.6
        fab = m_fabric((0.010, 0.016, 0.040, 1))
        trim = m_flat("trim", (0.01, 0.012, 0.016, 1), 0.6)
        body = box("body", (W, D, H), (0, CASE_Y, z0 + H / 2), fab, bevel=0.07, segs=8)
        # front pocket
        box("pocket", (W - 0.07, 0.03, H - 0.16), (0, CASE_Y - D / 2 - 0.004, z0 + H / 2 - 0.03), fab, bevel=0.03, segs=6)
        # piping around the edges of the front panel
        seam_band(W, D, H, z0, trim, at_y=-D / 2 + 0.03, thick=0.01)
        zp = m_steel("Z", (0.5, 0.5, 0.52, 1))
        box("pull", (0.016, 0.008, 0.05), (W / 2 - 0.08, CASE_Y - D / 2 - 0.024, z0 + H - 0.1), zp, bevel=0.003)
        return trolley_bits(W, D, H, z0, m_flat("plastic", (0.015, 0.016, 0.018, 1), 0.5), zp), (W, H)
    raise ValueError(kind)


CASES = ["alu", "poly-teal", "leather", "pp-graphite", "poly-clay", "fabric", "pp-ivory", "poly-navy"]


def render_case(kind, meta):
    sc = reset(); lights()
    # a key light from the front left gives the case some modelling
    d = bpy.data.lights.new("key", "AREA"); d.size = 1.6; d.energy = 140; d.color = (1, 0.95, 0.88)
    k = bpy.data.objects.new("key", d); bpy.context.collection.objects.link(k)
    k.location = (-1.4, -1.6, 2.0)
    k.rotation_euler = (Vector((0, CASE_Y, 0.8)) - k.location).normalized().to_track_quat("-Z", "Y").to_euler()
    catcher = box("catcher", (3, BELT_D, 0.01), (0, 0.06 + BELT_D / 2, BELT_Z - 0.005), m_flat("c", (0.03, 0.03, 0.03, 1), 0.7))
    catcher.is_shadow_catcher = True
    handle, (W, H) = build_case(kind)
    camera(0, V_LO, V_HI, CASE_W)
    sc.render.filepath = os.path.join(OUT, f"case-{kind}.png")
    bpy.ops.render.render(write_still=True)
    hx, hy, hz = handle
    meta[kind] = {"handle_v": round(v_of(hy, hz), 4), "w": W, "h": H}


if __name__ == "__main__":
    meta = {"ppm": PPM, "elev_deg": math.degrees(ELEV), "pitch": PITCH, "tile_slats": TILE_SLATS,
            "belt_v": BELT_V, "case_v": (V_LO, V_HI), "case_w": CASE_W,
            "belt_top_front_v": round(v_of(0.0, BELT_Z + 0.06), 4), "case_foot_v": round(v_of(CASE_Y, BELT_Z), 4), "cases": {}}
    which = [a for a in sys.argv[3:] if a in CASES] or None
    if WHAT in ("belt", "all"):
        render_belt()
    if WHAT in ("cases", "all"):
        for kind in (which or CASES):
            render_case(kind, meta["cases"])
    p = os.path.join(OUT, "baggage.json")
    old = json.load(open(p)) if os.path.exists(p) else {}
    old_cases = old.get("cases", {}); old_cases.update(meta["cases"]); meta["cases"] = old_cases
    json.dump(meta, open(p, "w"), indent=1)
