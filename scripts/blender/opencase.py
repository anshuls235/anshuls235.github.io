"""Hard-shell suitcases that open on the belt, for the flagship case studies
in section 03 ("What I built").

Run with Blender's Python (bpy 5.x):
  python scripts/blender/opencase.py OUT_DIR [desk|phone|belt|all] [STYLE ...] [--samples N]

Every picture is taken straight down through one orthographic camera, so the
page can lay them over each other and fold the lid open with a CSS 3D turn
about the hinge:

  <style>-<layout>-base.png   the bottom half lying open side up, with its
                              wheels, handle and contact shadow (MARGIN of
                              room around the footprint)
  <style>-<layout>-lid.png    the lid's outside, exactly the footprint
  <style>-<layout>-in.png     the lid's lining, exactly the footprint
  belt-top.png                one seamless tile of a flat rubber belt seen
                              from above, with its steel side rails

Layouts: "desk" halves stand upright (hinge on the base's left side, the lid
opens to the left); "phone" halves lie wide (hinge on the base's top side,
the lid opens upward).
"""
import bpy, math, os, sys
from mathutils import Vector

ARGS = sys.argv[1:]
OUT = ARGS[0] if ARGS else "/tmp/opencase"
WHAT = ARGS[1] if len(ARGS) > 1 else "all"
SAMPLES = int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 96
SCALE = float(ARGS[ARGS.index("--scale") + 1]) if "--scale" in ARGS else 1.0
BASE_ONLY = "--base-only" in ARGS  # re-render just the open bottom halves
os.makedirs(OUT, exist_ok=True)

# Reuse the hall's materials and helpers from the baggage script.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
_argv = sys.argv
sys.argv = [_argv[0], OUT]
import baggage as B  # noqa: E402
sys.argv = _argv

LAYOUT = {
    # footprint (w, h) in metres, pixels per metre, which way the case's length runs
    "desk": ((0.44, 0.55), 2000, "Y"),
    "phone": ((0.60, 0.52), 1500, "X"),
}
DEPTH = 0.11     # one half, outside
WALL = 0.014     # shell wall
MARGIN = 0.10    # room around the base for wheels, handle and shadow (the
                 # grab handle stands 0.064 past the footprint; 0.06 cut it off)
STYLES = {
    # shell colour, finish, lining colour
    "alu": ((0.80, 0.78, 0.74, 1), "alu", (0.026, 0.028, 0.03, 1)),
    "teal": ((0.012, 0.075, 0.08, 1), "poly", (0.010, 0.028, 0.030, 1)),
    "graphite": ((0.035, 0.038, 0.042, 1), "pp", (0.024, 0.034, 0.040, 1)),
}


def scene():
    sc = B.reset()
    sc.cycles.samples = SAMPLES
    sc.view_settings.exposure = -0.1
    w = sc.world.node_tree.nodes["Background"]
    w.inputs[0].default_value = (0.2, 0.23, 0.25, 1); w.inputs[1].default_value = 0.35

    def area(name, loc, size, energy, color):
        d = bpy.data.lights.new(name, "AREA"); d.size = size; d.energy = energy; d.color = color
        o = bpy.data.objects.new(name, d); bpy.context.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).normalized().to_track_quat("-Z", "Y").to_euler()
    area("key", (-0.9, 1.1, 2.2), 3.2, 260, (1.0, 0.95, 0.88))
    area("fill", (1.4, -0.6, 1.6), 2.4, 70, (0.75, 0.92, 1.0))
    area("top", (0.3, 0.5, 3.0), 4.0, 35, (1, 1, 1))
    return sc


def camera(w, h, ppm):
    c = bpy.data.cameras.new("cam"); c.type = "ORTHO"
    o = bpy.data.objects.new("cam", c); bpy.context.collection.objects.link(o)
    o.location = (0, 0, 5); o.rotation_euler = (0, 0, 0)
    c.ortho_scale = max(w, h); c.clip_end = 20
    sc = bpy.context.scene; sc.camera = o
    sc.render.resolution_x = round(w * ppm * SCALE); sc.render.resolution_y = round(h * ppm * SCALE)
    sc.render.resolution_percentage = 100


# ---------------------------------------------------------------- materials
def m_shell(color, finish, run):
    """The shell's outside: grooved aluminium, ribbed polycarbonate or pebbled
    polypropylene. Grooves and ribs run along the case's length (run)."""
    across = "X" if run == "Y" else "Y"

    def b(nt, bsdf):
        co = nt.nodes.new("ShaderNodeTexCoord").outputs["Object"]
        wear = B.edge_wear(nt, 1.0)
        dirt = B.noise(nt, co, 6, 8, 0.65)
        base = B.ramp(nt, dirt, [(0.3, tuple(c * 0.93 for c in color[:3]) + (1,)), (0.75, color)])
        scr = nt.nodes.new("ShaderNodeTexWave"); scr.wave_type = "BANDS"
        scr.inputs["Scale"].default_value = 3; scr.inputs["Distortion"].default_value = 18; scr.inputs["Detail"].default_value = 6
        nt.links.new(co, scr.inputs["Vector"])
        scratches = B.ramp(nt, scr.outputs["Fac"], [(0.0, (0, 0, 0, 1)), (0.02, (1, 1, 1, 1)), (0.05, (0, 0, 0, 1))])
        scratches = B.math_node(nt, "MULTIPLY", scratches, B.math_node(nt, "GREATER_THAN", B.noise(nt, co, 12, 3, 0.5), 0.66))
        if finish == "alu":
            base = B.mix(nt, base, (0.9, 0.89, 0.86, 1), B.math_node(nt, "MULTIPLY", wear, 0.3))
            nt.links.new(base, bsdf.inputs["Base Color"])
            bsdf.inputs["Metallic"].default_value = 1.0
            nt.links.new(B.math_node(nt, "ADD", B.math_node(nt, "MULTIPLY", dirt, 0.1), 0.2), bsdf.inputs["Roughness"])
            g = nt.nodes.new("ShaderNodeTexWave"); g.wave_type = "BANDS"; g.bands_direction = across
            g.inputs["Scale"].default_value = 24; g.wave_profile = "SIN"
            nt.links.new(co, g.inputs["Vector"])
            B.bump(nt, bsdf, B.math_node(nt, "ADD", g.outputs["Fac"], B.math_node(nt, "MULTIPLY", scratches, 0.08)), 0.6, 0.006)
        else:
            dull = B.mix(nt, base, (0.4, 0.41, 0.4, 1), B.math_node(nt, "MULTIPLY", wear, 0.3))
            dull = B.mix(nt, dull, (0.5, 0.52, 0.5, 1), B.math_node(nt, "MULTIPLY", scratches, 0.1))
            nt.links.new(dull, bsdf.inputs["Base Color"])
            nt.links.new(B.math_node(nt, "ADD", B.math_node(nt, "MULTIPLY", wear, 0.3), 0.26 if finish == "poly" else 0.5), bsdf.inputs["Roughness"])
            bsdf.inputs["Coat Weight"].default_value = 0.38 if finish == "poly" else 0.0
            bsdf.inputs["Coat Roughness"].default_value = 0.1
            if finish == "poly":
                r = nt.nodes.new("ShaderNodeTexWave"); r.wave_type = "BANDS"; r.bands_direction = across
                r.inputs["Scale"].default_value = 9; r.wave_profile = "TRI"
                nt.links.new(co, r.inputs["Vector"])
                rb = B.ramp(nt, r.outputs["Fac"], [(0.0, (0, 0, 0, 1)), (0.22, (1, 1, 1, 1)), (0.78, (1, 1, 1, 1)), (1.0, (0, 0, 0, 1))])
                B.bump(nt, bsdf, B.math_node(nt, "ADD", rb, B.math_node(nt, "MULTIPLY", scratches, 0.15)), 0.8, 0.008)
            else:
                v = nt.nodes.new("ShaderNodeTexVoronoi"); v.inputs["Scale"].default_value = 380
                nt.links.new(co, v.inputs["Vector"])
                B.bump(nt, bsdf, v.outputs["Distance"], 0.3, 0.0008)
    return B.node_mat(f"shell-{finish}", b)


def m_lining(color):
    """A woven polyester lining with a soft diamond quilt."""
    def b(nt, bsdf):
        co = nt.nodes.new("ShaderNodeTexCoord").outputs["Object"]
        w1 = nt.nodes.new("ShaderNodeTexWave"); w1.bands_direction = "X"; w1.inputs["Scale"].default_value = 260
        w2 = nt.nodes.new("ShaderNodeTexWave"); w2.bands_direction = "Y"; w2.inputs["Scale"].default_value = 260
        for w in (w1, w2):
            nt.links.new(co, w.inputs["Vector"])
        weave = B.math_node(nt, "MULTIPLY", w1.outputs["Fac"], w2.outputs["Fac"])
        # diamond quilting: two diagonal band sets, stitched lines where they peak
        q = []
        for ang in (45, -45):
            mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Rotation"].default_value = (0, 0, math.radians(ang))
            nt.links.new(co, mp.inputs["Vector"])
            wv = nt.nodes.new("ShaderNodeTexWave"); wv.bands_direction = "X"; wv.wave_profile = "SIN"
            wv.inputs["Scale"].default_value = 5.5
            nt.links.new(mp.outputs[0], wv.inputs["Vector"])
            q.append(wv.outputs["Fac"])
        quilt = B.math_node(nt, "MINIMUM", q[0], q[1])
        n = B.noise(nt, co, 5, 6, 0.6)
        base = B.ramp(nt, n, [(0.3, tuple(c * 0.82 for c in color[:3]) + (1,)), (0.7, color)])
        base = B.mix(nt, base, tuple(c * 0.7 for c in color[:3]) + (1,), B.ramp(nt, quilt, [(0.0, (1, 1, 1, 1)), (0.06, (0, 0, 0, 1))]))
        nt.links.new(base, bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.78
        bsdf.inputs["Sheen Weight"].default_value = 0.1
        bsdf.inputs["Sheen Tint"].default_value = (0.5, 0.6, 0.62, 1)
        h = B.math_node(nt, "ADD", B.math_node(nt, "MULTIPLY", weave, 0.25), B.math_node(nt, "POWER", quilt, 0.35))
        B.bump(nt, bsdf, h, 0.25, 0.003)
    return B.node_mat("lining", b)


def m_zip():
    def b(nt, bsdf):
        co = nt.nodes.new("ShaderNodeTexCoord").outputs["Object"]
        v = nt.nodes.new("ShaderNodeTexVoronoi"); v.inputs["Scale"].default_value = 900
        nt.links.new(co, v.inputs["Vector"])
        bsdf.inputs["Base Color"].default_value = (0.012, 0.012, 0.013, 1)
        bsdf.inputs["Roughness"].default_value = 0.55
        bsdf.inputs["Sheen Weight"].default_value = 0.2
        B.bump(nt, bsdf, v.outputs["Distance"], 0.6, 0.0008)
    return B.node_mat("zip", b)


# ---------------------------------------------------------------- geometry
def cut(target, cutter):
    m = target.modifiers.new("cut", "BOOLEAN"); m.operation = "DIFFERENCE"; m.object = cutter
    m.solver = "EXACT"; m.material_mode = "TRANSFER"
    cutter.hide_render = True; cutter.display_type = "WIRE"


def half(W, H, shell, lining, zipm, hollow=True):
    """One half lying with its open side up (or, hollow=False, its outside up)."""
    o = B.box("shell", (W, H, DEPTH), (0, 0, DEPTH / 2), shell, bevel=0.034, segs=10)
    if not hollow:
        # a raised panel moulded into the lid
        B.box("panel", (W - 0.09, H - 0.09, 0.008), (0, 0, DEPTH - 0.001), shell, bevel=0.0035, segs=4)
        return o
    c = B.box("hollow", (W - 2 * WALL, H - 2 * WALL, DEPTH), (0, 0, WALL + DEPTH / 2 + 0.004), lining, bevel=0.022, segs=8)
    cut(o, c)
    # the zipper tape round the rim
    z = B.box("zip", (W - 0.012, H - 0.012, 0.005), (0, 0, DEPTH + 0.0015), zipm, bevel=0.03, segs=8)
    zc = B.box("zipcut", (W - 2 * WALL + 0.003, H - 2 * WALL + 0.003, 0.04), (0, 0, DEPTH), zipm, bevel=0.02, segs=6)
    cut(z, zc)
    return o


def base_bits(W, H, run, shell):
    """Wheels at one end, the handle housing and grab handle at the other,
    so they stick out past the footprint the way they do on a real case."""
    plastic = B.m_flat("plastic", (0.018, 0.019, 0.02, 1), 0.45)
    # unit vector along the length, from wheel end to handle end
    along = Vector((0, 1, 0)) if run == "Y" else Vector((1, 0, 0))
    across = Vector((1, 0, 0)) if run == "Y" else Vector((0, 1, 0))
    L = H if run == "Y" else W
    S = W if run == "Y" else H
    rot = 0 if run == "Y" else math.pi / 2
    for k in (-1, 1):
        p = along * (-L / 2 - 0.012) + across * (k * (S / 2 - 0.06))
        B.box(f"wh{k}", (0.07, 0.05, 0.05), (p.x, p.y, 0.035), plastic, bevel=0.016, rot=(0, 0, rot))
        for j in (-1, 1):
            q = p - along * 0.03 + across * (j * 0.013)
            B.cyl(f"wheel{k}{j}", 0.026, 0.016, (q.x, q.y, 0.03), plastic, rot=(0, math.pi / 2, rot), verts=24, bevel=0.004)
    top = along * (L / 2 + 0.008)
    B.box("housing", (0.27, 0.03, 0.035), (top.x, top.y, 0.04), plastic, bevel=0.012, rot=(0, 0, rot))
    h = along * (L / 2 + 0.03)
    for k in (-1, 1):
        a = h + across * (k * 0.075)
        B.box(f"mount{k}", (0.028, 0.03, 0.03), (a.x, a.y, DEPTH * 0.55), plastic, bevel=0.008, rot=(0, 0, rot))
    pts = [h + across * (-0.075) + along * 0.0, h + across * (-0.05) + along * 0.022, h + across * 0.05 + along * 0.022, h + across * 0.075]
    B.tube("grab", [(p.x, p.y, DEPTH * 0.55) for p in pts], 0.011, plastic)
    # zipper pulls on the side away from the hinge
    steel = B.m_steel("X", (0.72, 0.73, 0.74, 1))
    side = across * (S / 2 - 0.004) if run == "Y" else across * (-S / 2 + 0.004)
    for k in (-1, 1):
        p = side + along * (k * 0.022)
        B.box(f"pull{k}", (0.012, 0.045, 0.006) if run == "Y" else (0.045, 0.012, 0.006), (p.x, p.y, DEPTH + 0.006), steel, bevel=0.003)


def catcher(W, H):
    c = B.box("catcher", (W + 1, H + 1, 0.002), (0, 0, -0.001), B.m_flat("c", (0.03, 0.03, 0.03, 1), 0.7))
    c.is_shadow_catcher = True


def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def render_style(style, layout):
    (W, H), ppm, run = LAYOUT[layout]
    color, finish, lin = STYLES[style]
    # 1. the bottom half, open, with its bits and its shadow
    scene()
    half(W, H, m_shell(color, finish, run), m_lining(lin), m_zip())
    base_bits(W, H, run, None)
    catcher(W, H)
    camera(W + 2 * MARGIN, H + 2 * MARGIN, ppm)
    render(os.path.join(OUT, f"{style}-{layout}-base.png"))
    if BASE_ONLY:
        return
    # 2. the lid's outside, footprint only
    scene()
    half(W, H, m_shell(color, finish, run), None, None, hollow=False)
    camera(W, H, ppm)
    render(os.path.join(OUT, f"{style}-{layout}-lid.png"))
    # 3. the lid's lining, footprint only
    scene()
    half(W, H, m_shell(color, finish, run), m_lining(lin), m_zip())
    camera(W, H, ppm)
    render(os.path.join(OUT, f"{style}-{layout}-in.png"))


def render_belt():
    """A flat ribbed rubber belt seen from above, x repeating every TILE."""
    TILE, BW = 0.5, 0.9
    sc = scene()
    B.PERIOD = TILE
    rub = B.m_rubber()
    steel = B.m_steel("X")
    span = TILE * 5
    B.box("belt", (span, BW, 0.02), (0, 0, -0.01), rub, bevel=0.002)
    # moulded cross ribs every 5 cm
    n = int(span / 0.05)
    for i in range(n):
        x = -span / 2 + (i + 0.5) * 0.05
        B.box(f"rib{i}", (0.008, BW - 0.04, 0.004), (x, 0, 0.001), rub, bevel=0.0015, segs=2)
    for k in (-1, 1):
        B.box(f"rail{k}", (span, 0.06, 0.05), (0, k * (BW / 2 + 0.025), 0.01), steel, bevel=0.01, segs=3)
    camera(TILE, BW + 0.13, 1000)
    render(os.path.join(OUT, "belt-top.png"))
    B.PERIOD = None


if __name__ == "__main__":
    picks = [a for a in ARGS[2:] if a in STYLES] or list(STYLES)
    if WHAT in ("belt", "all"):
        render_belt()
    for layout in (["desk", "phone"] if WHAT == "all" else [WHAT] if WHAT in LAYOUT else []):
        for s in picks:
            render_style(s, layout)
