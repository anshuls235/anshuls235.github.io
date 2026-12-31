"""The night runway at the end of the page, rendered: wet asphalt, worn paint, real lamps,
and the real skyline of Dubai behind it (public/assets/sky/dubai/skyline.bin and
landmarks.glb), seen from the airport side. Two pictures from one camera, lamps off and
lamps on, and the paper plane on its own; src/film/runway.ts lays them over each other.

    python3 scripts/blender/runway.py OUT dark|lit|plane [WIDTH] [SAMPLES]
    python3 scripts/blender/runway.py OUT finish          haze, glare, grain and the web files

Needs bpy, numpy and Pillow. X is right, Y is down the runway, Z up, in metres, and the
camera matches the numbers at the top of runway.ts."""
import math, os, struct, sys, json
import numpy as np
OUT, WHAT = sys.argv[1], sys.argv[2]
RW = int(sys.argv[3]) if len(sys.argv) > 3 else 2400
SPP = int(sys.argv[4]) if len(sys.argv) > 4 else 96
VW, VH, HORIZON, EYE, F, HALF, END = 1600, 560, 260, 12, 750, 22.5, 2300
RH = round(RW * VH / VW)
FAR = F * 7600 / VW          # where the Burj stands, so that 7.6 km fills the picture
DEEP = .62                  # depth of the city, squeezed as a long lens does
TALL = 1.36                  # a long lens and a warm night lift the skyline a little
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')

if WHAT != 'finish':
    import bpy
    from mathutils import Vector as V
    rnd = np.random.default_rng(8)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene

    class Mat:
        def __init__(s, name):
            s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.nt = s.m.node_tree; s.b = s.nt.nodes['Principled BSDF']
        def n(s, t, **k):
            x = s.nt.nodes.new(t)
            for a, b in k.items(): setattr(x, a, b)
            return x
        def l(s, a, b): s.nt.links.new(a, b)
        def pos(s): return s.n('ShaderNodeNewGeometry').outputs['Position']
        def noise(s, scale, detail=4, rough=.55, stretch=(1, 1, 1)):
            mp = s.n('ShaderNodeMapping'); s.l(s.pos(), mp.inputs[0]); mp.inputs['Scale'].default_value = stretch
            x = s.n('ShaderNodeTexNoise'); s.l(mp.outputs[0], x.inputs['Vector']); x.inputs['Scale'].default_value = scale; x.inputs['Detail'].default_value = detail; x.inputs['Roughness'].default_value = rough
            return x.outputs[0]
        def ramp(s, x, a, b, lo=0., hi=1.):
            r = s.n('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'); s.l(x, r.inputs[0])
            for i, v in enumerate((a, b, lo, hi)): r.inputs[i + 1].default_value = v
            return r.outputs[0]
        def math(s, op, a, b):
            x = s.n('ShaderNodeMath', operation=op)
            for i, v in enumerate((a, b)):
                if isinstance(v, (int, float)): x.inputs[i].default_value = v
                else: s.l(v, x.inputs[i])
            return x.outputs[0]
        def mix(s, f, a, b):
            x = s.n('ShaderNodeMix', data_type='RGBA')
            for i, v in ((0, f), (6, a), (7, b)):
                if isinstance(v, tuple): x.inputs[i].default_value = (*v, 1)
                elif isinstance(v, (int, float)): x.inputs[i].default_value = v
                else: s.l(v, x.inputs[i])
            return x.outputs[2]
        def set(s, k, v):
            i = s.b.inputs[k]
            if isinstance(v, tuple): i.default_value = (*v, 1)
            elif isinstance(v, (int, float)): i.default_value = v
            else: s.l(v, i)
        def bump(s, h, d):
            x = s.n('ShaderNodeBump'); s.l(h, x.inputs['Height']); x.inputs['Distance'].default_value = d; s.l(x.outputs[0], s.b.inputs['Normal'])

    def mesh(name, vs, fs, mat, smooth=False):
        me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); me.materials.append(mat); me.update()
        if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o
    def quads(name, rects, mat, z):
        vs, fs = [], []
        for x0, x1, y0, y1 in rects:
            b = len(vs); vs += [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]; fs.append((b, b + 1, b + 2, b + 3))
        return mesh(name, vs, fs, mat)
    def glow(name, col, k):
        m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = k; return m
    def dots(name, at, mat, grow=.00095, least=.19):
        """Round lamps, never smaller than about a pixel, so far ones stay steady."""
        vs, fs = [], []
        for x, y, z in at:
            r = max(least, y * grow); b = len(vs)
            for i, (a, e) in enumerate([(0, 1.57)] + [(k * math.pi / 4, .5) for k in range(8)] + [(k * math.pi / 4, -.5) for k in range(8)] + [(0, -1.57)]):
                vs.append((x + r * math.cos(e) * math.cos(a), y + r * math.cos(e) * math.sin(a), z + r * math.sin(e)))
            for k in range(8):
                q = (k + 1) % 8; fs += [(b, b + 1 + k, b + 1 + q), (b + 1 + k, b + 9 + k, b + 9 + q, b + 1 + q), (b + 17, b + 9 + q, b + 9 + k)]
        return mesh(name, vs, fs, mat, True)

    # the sky: the last blue overhead, the city's amber low down, thin cloud catching it
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']; N = nt.nodes.new; L = nt.links.new
    tc = N('ShaderNodeTexCoord'); sp = N('ShaderNodeSeparateXYZ'); L(tc.outputs['Generated'], sp.inputs[0])
    r = N('ShaderNodeValToRGB'); L(sp.outputs['Z'], r.inputs[0]); e = r.color_ramp.elements
    e[0].position = 0; e[0].color = (.36, .175, .085, 1); e[1].position = 1; e[1].color = (.003, .006, .012, 1)
    for p, c in ((.035, (.235, .125, .075)), (.09, (.092, .068, .062)), (.17, (.034, .038, .050)), (.32, (.012, .020, .032))): x = e.new(p); x.color = (*c, 1)
    mp = N('ShaderNodeMapping'); L(tc.outputs['Generated'], mp.inputs[0]); mp.inputs['Scale'].default_value = (2.2, 2.2, 17)
    cl = N('ShaderNodeTexNoise'); L(mp.outputs[0], cl.inputs[0]); cl.inputs['Scale'].default_value = 2.1; cl.inputs['Detail'].default_value = 7; cl.inputs['Roughness'].default_value = .62
    mr = N('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'; L(cl.outputs[0], mr.inputs[0]); mr.inputs[1].default_value = .47; mr.inputs[2].default_value = .74
    ad = N('ShaderNodeMix'); ad.data_type = 'RGBA'; ad.blend_type = 'ADD'; L(mr.outputs[0], ad.inputs[0]); L(r.outputs[0], ad.inputs[6])
    r2 = N('ShaderNodeValToRGB'); L(sp.outputs['Z'], r2.inputs[0]); f = r2.color_ramp.elements; f[0].color = (.20, .10, .055, 1); f[1].position = .42; f[1].color = (.010, .012, .016, 1); L(r2.outputs[0], ad.inputs[7])
    L(ad.outputs[2], bg.inputs[0]); bg.inputs[1].default_value = 1.

    # asphalt after rain: aggregate, sealed cracks, rubber where wheels land, and puddles that mirror the lamps
    a = Mat('asphalt'); grit = a.noise(34, 3, .7); big = a.noise(.16, 5, .6); lanes = a.noise(.9, 3, .5, (1, .03, 1))
    px = a.n('ShaderNodeSeparateXYZ'); a.l(a.pos(), px.inputs[0]); ax = a.math('ABSOLUTE', px.outputs['X'], 0)
    rubber = a.math('MULTIPLY', a.ramp(a.math('ABSOLUTE', a.math('SUBTRACT', ax, 3.6), 0), 3.4, .4), a.math('MULTIPLY', a.ramp(lanes, .38, .62), a.math('MULTIPLY', a.ramp(px.outputs['Y'], 90, 260), a.ramp(px.outputs['Y'], 1100, 500))))
    c = a.mix(a.ramp(grit, .3, .7), (.020, .021, .023), (.060, .061, .063)); c = a.mix(a.ramp(big, .35, .68), c, a.mix(.5, c, (.018, .019, .021))); c = a.mix(a.math('MULTIPLY', rubber, .85), c, (.007, .007, .008))
    joint = a.n('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE'); a.l(a.pos(), joint.inputs['Vector']); joint.inputs['Scale'].default_value = .11; crack = a.ramp(joint.outputs[0], .006, .002)
    c = a.mix(a.math('MULTIPLY', crack, .7), c, (.006, .006, .007)); a.set('Base Color', c)
    wet = a.ramp(a.noise(.21, 6, .62, (1, .55, 1)), .40, .68); a.set('Roughness', a.math('ADD', a.math('MULTIPLY', a.math('SUBTRACT', 1., wet), .34), .085)); a.set('Specular IOR Level', .55)
    a.bump(a.math('MULTIPLY', grit, a.math('SUBTRACT', 1.05, wet)), .010)
    land = Mat('land'); c = land.mix(land.ramp(land.noise(.12, 6), .35, .65), (.075, .062, .045), (.15, .12, .08)); c = land.mix(land.ramp(land.noise(1.7, 5, .7), .5, .66), c, (.045, .055, .030)); land.set('Base Color', c); land.set('Roughness', .95); land.bump(land.noise(3, 6, .7), .25)
    quads('land', [(-4000, 4000, -60, 2660)], land.m, -.06); quads('apron', [(-4000, 4000, 2660, 9000)], land.m, -.05)
    quads('shoulder', [(-HALF - 7.5, HALF + 7.5, -30, END + 60)], a.m, -.02); quads('strip', [(-HALF, HALF, -30, END)], a.m, 0)
    # a taxiway joining from the left, and one far off to the right
    mesh('taxi', [(-HALF, 118, .0), (-HALF, 176, .0), (-60, 196, .0), (-400, 196, .0), (-400, 170, .0), (-62, 170, .0)], [(0, 5, 4, 3, 2, 1)], a.m)
    quads('taxi2', [(HALF, 420, 690, 716)], a.m, 0)
    p = Mat('paint'); worn = p.ramp(p.noise(5, 6, .72), .36, .60); streak = p.ramp(p.noise(1.1, 4, .6, (1, .05, 1)), .30, .62); keep = p.math('MULTIPLY', worn, p.math('ADD', p.math('MULTIPLY', streak, .6), .4))
    p.set('Base Color', p.mix(keep, (.05, .05, .05), (.62, .60, .55))); p.set('Roughness', p.math('ADD', p.math('MULTIPLY', p.ramp(p.noise(.21, 6, .62, (1, .55, 1)), .60, .43), .32), .10)); p.bump(p.noise(34, 3, .7), .006)
    marks = []
    for i in range(6):
        for s in (-1, 1): x = s * (3 + i * 3.2); marks.append((x - .95, x + .95, 46, 74))
    z = 92
    while z < 1500: marks.append((-.5, .5, z, z + 30)); z += 50
    for s in (-1, 1): marks += [(s * 21 - .45, s * 21 + .45, 31, 2200), (s * 9 - 2.6, s * 9 + 2.6, 330, 385)]
    quads('paint', marks, p.m, .008)
    y_ = Mat('yellow'); y_.set('Base Color', (.55, .36, .04)); y_.set('Roughness', .4); mesh('lead', [(-60, 182.6, .008), (-400, 182.6, .008), (-400, 183.1, .008), (-60, 183.1, .008)], [(0, 1, 2, 3)][:1], y_.m)

    # lamps
    lit = WHAT == 'lit'
    if lit:
        rows = []; z = 40
        while z < END: rows.append(z); z *= 1 + min(.34, 14 / z + .055)
        near = [y for y in range(40, END, 60)]
        dots('edge', [(s * (HALF + 1), y, .45) for y in near if y < END - 700 for s in (-1, 1)], glow('edge', (1, .84, .58), 190))
        dots('edgefar', [(s * (HALF + 1), y, .45) for y in near if y >= END - 700 for s in (-1, 1)], glow('edgefar', (1, .55, .16), 95))
        dots('centre', [(0, y, .03) for y in range(90, END, 15)], glow('centre', (.86, 1, .95), 42), .00055, .055)
        dots('touch', [(s * (9 + k * 1.5), y, .03) for y in range(120, 900, 30) for s in (-1, 1) for k in range(3)], glow('touch', (1, .95, .84), 30), .0005, .055)
        dots('blue', [(x, y, .4) for x, y in [(-HALF - 6, 112), (-46, 160), (-62, 164)] + [(-62 - 24 * k, 165) for k in range(14)] + [(-62 - 24 * k, 201) for k in range(14)] + [(HALF + 6 + 26 * k, 686) for k in range(14)] + [(HALF + 6 + 26 * k, 720) for k in range(14)]], glow('blue', (.10, .28, 1), 90), .0009, .12)
        dots('green', [(x, 40, .04) for x in np.arange(-21, 21.1, 3)], glow('green', (.12, 1, .42), 60), .0009, .13)
        dots('red', [(x, END, .3) for x in np.arange(-21, 21.1, 3)], glow('red', (1, .06, .03), 60), .0007)
        dots('papiw', [(-46, 260, .9), (-41, 260, .9)], glow('papiw', (1, .93, .8), 240), .0016); dots('papir', [(-36, 260, .9), (-31, 260, .9)], glow('papir', (1, .07, .03), 200), .0016)
    # the housings stand there either way
    h = Mat('housing'); h.set('Base Color', (.12, .10, .05)); h.set('Roughness', .5); vs, fs = [], []
    for y in range(40, 700, 60):
        for s in (-1, 1):
            b = len(vs); x = s * (HALF + 1)
            for zz, rr in ((0, .16), (.10, .12), (.30, .06), (.34, .13)): vs += [(x + rr * math.cos(k * math.pi / 4), y + rr * math.sin(k * math.pi / 4), zz) for k in range(8)]
            for q in range(3): fs += [(b + q * 8 + k, b + q * 8 + (k + 1) % 8, b + q * 8 + 8 + (k + 1) % 8, b + q * 8 + 8 + k) for k in range(8)]
    mesh('housing', vs, fs, h.m)

    if WHAT != 'plane':
        # the city: every building of 20 m and more, turned to face the airport, windows lit by the room
        raw = open(f'{ROOT}/public/assets/sky/dubai/skyline.bin', 'rb').read(); n = struct.unpack_from('<I', raw, 4)[0]
        ix = json.load(open(f'{ROOT}/public/assets/sky/dubai/index.json')); burj = next(q for q in ix['landmarks'] if q['name'] == 'Burj Khalifa'); k = math.sqrt(.5)
        put = lambda x, z: ((x - burj['x']) * -k + (z - burj['z']) * -k, ((x - burj['x']) * -k + (z - burj['z']) * k) * DEEP + FAR)
        vs, fs, uv, tint = [], [], [], []
        for i in range(n):
            o = 8 + i * 24; cx, cz, ang = struct.unpack_from('<fff', raw, o); bw, bd, bh = (q / 10 for q in struct.unpack_from('<HHH', raw, o + 12)); style = raw[o + 18] & 3
            X, Y = put(cx, cz)
            if not 2900 < Y < 7600 or abs(X) > Y * 1.12 or any(math.hypot(cx - q['x'], cz - q['z']) < q['radius'] * .8 for q in ix['landmarks']): continue
            ca, sa = math.cos(ang), math.sin(ang); b = len(vs); H = bh * TALL
            cor = [put(cx + lx * ca - lz * sa, cz + lx * sa + lz * ca) for lx, lz in ((-bw / 2, -bd / 2), (bw / 2, -bd / 2), (bw / 2, bd / 2), (-bw / 2, bd / 2))]
            vs += [(*q, 0) for q in cor] + [(*q, H) for q in cor]
            seed = rnd.random()
            for q in range(4): fs.append((b + q, b + (q + 1) % 4, b + 4 + (q + 1) % 4, b + 4 + q)); ln = bw if q % 2 == 0 else bd; u0 = seed * 900 + q * 77; uv += [(u0, 0), (u0 + ln, 0), (u0 + ln, H), (u0, H)]; tint += [(seed, (style + .5) / 4, rnd.random(), 1)] * 4
            fs.append((b + 4, b + 5, b + 6, b + 7)); uv += [(-9, -9)] * 4; tint += [(seed, 0, 0, 1)] * 4
        t = Mat('tower'); uvn = t.n('ShaderNodeUVMap'); uvn.uv_map = 'w'; att = t.n('ShaderNodeVertexColor'); att.layer_name = 't'; tt = t.n('ShaderNodeSeparateColor'); t.l(att.outputs[0], tt.inputs[0])
        su = t.n('ShaderNodeSeparateXYZ'); t.l(uvn.outputs[0], su.inputs[0])
        cu, cv = t.math('DIVIDE', su.outputs['X'], 7.5), t.math('DIVIDE', su.outputs['Y'], 7.0)   # two floors to a cell: finer would be less than a pixel
        cell = t.n('ShaderNodeCombineXYZ'); t.l(t.math('FLOOR', cu, 0), cell.inputs[0]); t.l(t.math('FLOOR', cv, 0), cell.inputs[1]); t.l(tt.outputs[0], cell.inputs[2])
        wn = t.n('ShaderNodeTexWhiteNoise'); t.l(cell.outputs[0], wn.inputs['Vector']); clump = t.n('ShaderNodeTexNoise'); t.l(cell.outputs[0], clump.inputs['Vector']); clump.inputs['Scale'].default_value = .23
        share = t.math('ADD', t.math('MULTIPLY', tt.outputs[2], .26), .04); onn = t.math('GREATER_THAN', t.math('ADD', t.math('MULTIPLY', share, 1), t.math('MULTIPLY', t.math('SUBTRACT', clump.outputs[0], .5), .8)), wn.outputs[0])
        inside = t.math('MULTIPLY', t.math('MULTIPLY', t.math('GREATER_THAN', t.math('FRACT', cu, 0), .16), t.math('GREATER_THAN', t.math('FRACT', cv, 0), .30)), t.math('GREATER_THAN', su.outputs['Y'], 0))
        two = t.n('ShaderNodeTexWhiteNoise', noise_dimensions='4D'); t.l(cell.outputs[0], two.inputs['Vector']); two.inputs['W'].default_value = 3.3
        warm = t.mix(t.ramp(two.outputs[0], .35, .9), (1, .56, .24), (1, .84, .62)); cool = t.mix(tt.outputs[1], warm, t.mix(.55, warm, (.72, .90, 1)))
        t.set('Emission Color', cool); t.set('Emission Strength', t.math('MULTIPLY', t.math('MULTIPLY', onn, inside), t.math('ADD', t.math('MULTIPLY', two.outputs[0], .9), .14)))
        t.set('Base Color', t.mix(tt.outputs[0], (.05, .07, .09), (.16, .14, .12))); t.set('Roughness', .35)
        me = bpy.data.meshes.new('city'); me.from_pydata(vs, [], fs); me.materials.append(t.m); l = me.uv_layers.new(name='w'); l.data.foreach_set('uv', np.array(uv, np.float32).ravel()); q = me.color_attributes.new('t', 'FLOAT_COLOR', 'CORNER'); q.data.foreach_set('color', np.array(tint, np.float32).ravel())
        o = bpy.data.objects.new('city', me); bpy.context.collection.objects.link(o); print('towers', len(vs) // 8)
        # the landmarks, with their own steps and spires, washed with light
        old = set(bpy.data.materials); bpy.ops.import_scene.gltf(filepath=f'{ROOT}/public/assets/sky/dubai/landmarks.glb'); LAND = {m.name for m in set(bpy.data.materials) - old}; st = Mat('marks'); st.set('Base Color', (.30, .33, .36)); st.set('Roughness', .3); st.set('Emission Color', (1, .88, .74))
        g = st.n('ShaderNodeSeparateXYZ'); st.l(st.pos(), g.inputs[0]); fl = st.math('GREATER_THAN', st.math('FRACT', st.math('DIVIDE', g.outputs['Z'], 17.), 0), .55); vn = st.noise(.09, 2); st.set('Emission Strength', st.math('ADD', st.math('MULTIPLY', st.math('MULTIPLY', fl, st.ramp(vn, .42, .66)), .55), .055))
        from mathutils import Matrix as M4
        # glTF y up came in as z up with -y ahead; bring game x, z to across, away
        turn = M4(((-k, k, 0, burj['x'] * k + burj['z'] * k), (-k * DEEP, -k * DEEP, 0, (burj['x'] * k - burj['z'] * k) * DEEP + FAR), (0, 0, TALL, 0), (0, 0, 0, 1)))
        for q in ix['landmarks']:
            o = bpy.data.objects.get(q['name'])
            if o: o.matrix_world = turn @ M4.Translation((q['x'], -q['z'], 0)) @ o.matrix_world
        bpy.context.view_layer.update()
        for o in bpy.data.objects:
            if o.type == 'MESH' and any(m and m.name in LAND for m in o.data.materials):
                for i in range(len(o.data.materials)): o.data.materials[i] = st.m
        dots('beacon', [(0, FAR, 828 * TALL + 6)], glow('b', (1, .08, .04), 40), .0012)
        # the airfield's own far edge: a low line of hangars, a tower, streetlights
        far = [((rnd.random() - .5) * 5200, 2560 + rnd.random() * 90, 5 + rnd.random() * 9) for _ in range(230)]
        dots('street', far, glow('street', (1, .62, .28), 7), .0007); hv = Mat('hangar'); hv.set('Base Color', (.05, .05, .055)); hv.set('Roughness', .8)
        for _ in range(46): x = (rnd.random() - .5) * 5000; ww = 30 + rnd.random() * 90; hh = 9 + rnd.random() * 17; yy = 2600 + rnd.random() * 60; mesh('hangar', [(x, yy, 0), (x + ww, yy, 0), (x + ww, yy, hh), (x, yy, hh)], [(0, 1, 2, 3)], hv.m)
    cam = bpy.data.cameras.new('c'); cam.sensor_width = 36; cam.lens = 36 * F / VW; cam.shift_y = -(VH / 2 - HORIZON) / VW; cam.clip_end = 30000; cam.clip_start = .5
    o = bpy.data.objects.new('c', cam); o.location = (0, 0, EYE); o.rotation_euler = (math.pi / 2, 0, 0); bpy.context.collection.objects.link(o); sc.camera = o
    sc.render.engine = 'CYCLES'; sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 4; sc.cycles.sample_clamp_indirect = 6; sc.render.resolution_x, sc.render.resolution_y = RW, RH
    sc.view_settings.view_transform = 'Raw'; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '16'
    if WHAT == 'plane':
        # the folded sheet, close, in the light of the same runway
        for q in list(bpy.data.objects):
            if q.type == 'MESH': q.visible_camera = False
        pap = Mat('paper'); pap.set('Base Color', (.82, .80, .74)); pap.set('Roughness', .85); pap.set('Transmission Weight', 0.); pap.bump(pap.noise(9, 4), .01); zc = 1.35; Y = 44
        s_ = 4.35; pts = [(0, 2.0, .22), (-1.0, -1.35, .52), (-.13, -1.35, .42), (0, -1.35, -.12), (.13, -1.35, .42), (1.0, -1.35, .52)]
        ob = mesh('plane', [(x * s_, Y + y * s_, zc + z * s_) for x, y, z in pts], [(0, 2, 1), (0, 3, 2), (0, 4, 3), (0, 5, 4)], pap.m); so = ob.modifiers.new('s', 'SOLIDIFY'); so.thickness = .03
        for x, col, en in ((-24, (1, .84, .6), 5200), (24, (1, .84, .6), 5200)):
            d = bpy.data.lights.new('k', 'AREA'); d.energy = en; d.size = 5; d.color = col; q = bpy.data.objects.new('k', d); q.location = (x, 30, 3.2); q.rotation_euler = (V((0, Y, 2.5)) - q.location).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(q)
        d = bpy.data.lights.new('b', 'AREA'); d.energy = 5200; d.size = 9; d.color = (.55, .72, 1); q = bpy.data.objects.new('b', d); q.location = (0, 26, 17); q.rotation_euler = (V((0, Y, 2)) - q.location).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(q)
        sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'
    sc.view_layers[0].use_pass_z = True; sc.render.filepath = os.path.abspath(f'{OUT}/{WHAT}.exr'); bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath); a = np.empty(RW * RH * 4, np.float32); im.pixels.foreach_get(a); np.save(f'{OUT}/{WHAT}.npy', a.reshape(RH, RW, 4)[::-1]); print('done', WHAT)

if WHAT == 'finish':
    from PIL import Image
    from scipy.ndimage import gaussian_filter
    web = f'{ROOT}/public/assets/film/runway'; os.makedirs(web, exist_ok=True)
    grain = np.random.default_rng(3)
    def tone(c):
        c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14); return np.clip(c, 0, 1) ** (1 / 2.2)
    for name in ('dark', 'lit'):
        a = np.nan_to_num(np.load(f'{OUT}/{name}.npy')[..., :3].astype(np.float32)); h, w = a.shape[:2]; k = w / VW
        # the lens: light spills round every lamp, tight and then wide; the city's own glow hangs in the warm air
        hot = np.minimum(np.maximum(a - .55, 0), 14); spill = sum(q * np.stack([gaussian_filter(hot[..., c], r * k) for c in range(3)], -1) for q, r in ((.34, 1.1), (.17, 3.4), (.11, 10), (.07, 32), (.035, 90)))
        y = (np.arange(h) / k - HORIZON)[:, None, None]; air = np.where(y < 0, np.exp(y / 62), np.exp(-y / 26)) * np.array([.105, .058, .034], np.float32)
        mist = np.where(y > 0, np.exp(-y / 34), 0) * .55
        a = a * (1 - mist * .5) + air + spill + mist * np.array([.030, .026, .026], np.float32)
        img = tone(a * 1.35); img += (grain.random(img.shape[:2])[..., None] - .5) * .012
        im = Image.fromarray((np.clip(img, 0, 1) * 255 + .5).astype(np.uint8))
        im.resize((2000, 700), Image.LANCZOS).save(f'{web}/{name}.webp', quality=74, method=6)
        im.crop((round(w * .3), 0, round(w * .7), h)).resize((960, 840), Image.LANCZOS).save(f'{web}/{name}-phone.webp', quality=70, method=6)
    a = np.nan_to_num(np.load(f'{OUT}/plane.npy').astype(np.float32)); al = np.clip(a[..., 3:], 0, 1); rgb = tone(a[..., :3] / np.maximum(al, 1e-3) * 1.1)
    ys, xs = np.where(al[..., 0] > .02); box = (xs.min() - 6, ys.min() - 6, xs.max() + 7, ys.max() + 7); k = a.shape[1] / VW
    im = Image.fromarray((np.concatenate([rgb, al], -1) * 255 + .5).astype(np.uint8), 'RGBA').crop(box); im.save(f'{web}/plane.webp', quality=86, method=6)
    print('plane box in the picture:', [round(q / k, 1) for q in box])
    for q in sorted(os.listdir(web)): print(q, os.path.getsize(f'{web}/{q}') // 1024, 'KB')
