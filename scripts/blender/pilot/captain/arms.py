"""arms.py pilot.glb : set how his arms go through the turn. At the start his hands stay exactly on the controls. As he comes round, each hand
goes to its place on the chair or his thigh, and the elbow stands out to the side, so the arm can be followed from shoulder to fingers."""
import sys, json, struct, gzip, numpy as np
from scipy.spatial.transform import Rotation as R, Slerp
KIND = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
file = sys.argv[1]; d = open(file, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); body = d[20 + n + 8:]
def view(i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; k = np.dtype(KIND[a['componentType']]); c = WIDE[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    x = np.ndarray((a['count'], c), k, body, o, (v.get('byteStride') or k.itemsize * c, k.itemsize)).astype(float); return x / {'<i2': 32767, 'i1': 127, 'u1': 255, '<u2': 65535}.get(KIND[a['componentType']], 1) if a.get('normalized') else x
nodes = j['nodes']; name = {o.get('name'): i for i, o in enumerate(nodes)}; mum = {c: i for i, o in enumerate(nodes) for c in o.get('children', [])}; anim = j['animations'][0]; track = {}
for c in anim['channels']:
    s = anim['samplers'][c['sampler']]; track[c['target']['node'], c['target']['path']] = (view(s['input']).ravel(), view(s['output']), s.get('interpolation', 'LINEAR'), c['sampler'])
end = max(t[0][-1] for t in track.values()); CHAIR = np.eye(4); CHAIR[:3, :3] = np.diag([-1.015, 1.015, -1.015]); CHAIR[:3, 3] = [0, -.089, .007] # his own axes to the chair's: x his right, y up, z behind him
def at(i, path, t):
    if (i, path) not in track: return np.array(nodes[i].get(path, {'rotation': [0, 0, 0, 1], 'scale': [1, 1, 1], 'translation': [0, 0, 0]}[path]), float)
    T, X, how, _ = track[i, path]; t = np.clip(t, T[0], T[-1]); k = min(np.searchsorted(T, t, 'right') - 1, len(T) - 2) if len(T) > 1 else 0
    if len(T) < 2 or how == 'STEP': return X[k if t < T[-1] else -1]
    h = (t - T[k]) / (T[k + 1] - T[k]); return Slerp([0, 1], R.from_quat(X[k:k + 2]))(h).as_quat() if path == 'rotation' else X[k] * (1 - h) + X[k + 1] * h
def local(i, t, turned={}): M = np.eye(4); M[:3, :3] = R.from_quat(turned.get(i, at(i, 'rotation', t))).as_matrix() * at(i, 'scale', t); M[:3, 3] = at(i, 'translation', t); return M
def world(i, t, turned={}): M = local(i, t, turned); return world(mum[i], t, turned) @ M if i in mum else CHAIR @ M
turn_of = lambda M: R.from_matrix(M[:3, :3] / np.linalg.norm(M[:3, :3], axis=0)); unit = lambda v: v / np.linalg.norm(v); ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def onto(a, b): # the smallest turn that brings a onto b
    a, b = unit(a), unit(b); c = np.cross(a, b); return R.from_rotvec(unit(c) * np.arctan2(np.linalg.norm(c), a @ b)) if np.linalg.norm(c) > 1e-9 else R.identity()
if '--show' in sys.argv:
    for s in 'LR': print(s, {k: world(name[k + '.' + s], end)[:3, 3].round(3).tolist() for k in ('upperarm01', 'lowerarm01', 'wrist', 'finger3-3')}, 'start', {k: world(name[k + '.' + s], 0)[:3, 3].round(3).tolist() for k in ('upperarm01', 'lowerarm01', 'wrist')})
    for k in ('upperleg02.L', 'lowerleg01.L', 'upperleg02.R', 'lowerleg01.R', 'spine01'): print(k, world(name[k], end)[:3, 3].round(3))
    print('end', end); sys.exit()
# his legs and hands as they are when he has come round, so the hands can really lie on the legs
skin = j['skins'][next(o for o in nodes if o.get('name') == 'body')['skin']]; ibm = view(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1); prim = j['meshes'][next(o for o in nodes if o.get('name') == 'body')['mesh']]['primitives'][0]; at_ = prim['attributes']
V, COL, JN, WT, TRI = view(at_['POSITION']), view(at_['COLOR_0']), view(at_['JOINTS_0']).astype(int), view(at_['WEIGHTS_0']), view(prim['indices']).astype(int).reshape(-1, 3); jn = [nodes[i]['name'] for i in skin['joints']]; main_ = np.array(jn)[JN[np.arange(len(V)), WT.argmax(1)]]
def skinned(which, turned={}): M = np.array([world(i, end, turned) @ b for i, b in zip(skin['joints'], ibm)]); return np.einsum('nk,nkij,nj->ni', WT[which], M[JN[which]], np.c_[V[which], np.ones(which.sum())])[:, :3]
leg = (COL[:, 0] < .02) & np.array([k.startswith(('upperleg', 'lowerleg', 'pelvis', 'spine05', 'root')) for k in main_]); X = np.zeros_like(V); X[leg] = skinned(leg); LEG = X[TRI[leg[TRI].all(1)]]
def ground(q):
    a, b, c = (LEG[:, i][:, [0, 2]] for i in range(3)); d = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1]); d = np.where(np.abs(d) < 1e-12, 1e-12, d)
    u = ((b[:, 1] - c[:, 1]) * (q[0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (q[2] - c[:, 1])) / d; v = ((c[:, 1] - a[:, 1]) * (q[0] - c[:, 0]) + (a[:, 0] - c[:, 0]) * (q[2] - c[:, 1])) / d; w = 1 - u - v; h = (u >= 0) & (v >= 0) & (w >= 0); return (u * LEG[:, 0, 1] + v * LEG[:, 1, 1] + w * LEG[:, 2, 1])[h].max() if h.any() else -9.
# where each arm ends up, in the chair's axes, in metres: elbow, wrist, which way the fingers point, which way the back of the hand looks
REST = {'L': dict(elbow=(-.275, .205, .005), wrist=(-.124, .126, -.185), fingers=(.02, -.20, -.97), back=(-.15, .97, -.2)),
        'R': dict(elbow=(.262, .195, .105), wrist=(.155, .132, -.115), fingers=(-.36, -.13, -.91), back=(.12, .97, -.2))}
grid = np.unique(np.r_[np.linspace(0, end, 46), end]).round(6); new = {}
for s, go in REST.items():
    b = [name[k + '.' + s] for k in ('upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist')]; mid = name['finger3-1.' + s]; side_ = [name['finger2-1.' + s], name['finger5-1.' + s]]
    P0 = {i: world(i, end) for i in (*b, mid, *side_)}; E1 = P0[b[2]][:3, 3]; W1 = P0[b[4]][:3, 3]
    def frame(fwd, up): fwd = unit(fwd); up = unit(up - fwd * (up @ fwd)); return R.from_matrix(np.stack([np.cross(up, fwd), up, fwd], 1))
    fing = P0[mid][:3, 3] - W1; across = P0[side_[0]][:3, 3] - P0[side_[1]][:3, 3]; back = np.cross(fing, across); back *= np.sign(back[1]); HAND = frame(np.array(go['fingers']), np.array(go['back'])) * frame(fing, back).inv() * turn_of(P0[b[4]])
    # the palm takes the slope of the leg under it and comes down until it touches; then each finger bends, joint by joint, until it lies on the cloth
    go['wrist'] = np.array(go['wrist'], float); palm = (COL[:, 0] > .1) & np.isin(main_, [k + '.' + s for k in ('wrist', 'finger2-1', 'finger3-1', 'finger4-1', 'finger5-1')]); at0 = skinned(palm); loc = turn_of(P0[b[4]]).inv().apply(at0 - W1); base = {f: turn_of(P0[b[4]]).inv().apply(world(name[f'finger{f}-1.{s}'], end)[:3, 3] - W1) for f in range(1, 6)}
    fwd = np.array(go['fingers'], float); fwd[1] = 0; fwd = unit(fwd)
    for _ in range(12):
        hp = [go['wrist'] + HAND.apply(base[f]) for f in (2, 3, 4)] + [go['wrist'] * 1.]; mid_ = np.mean(hp, 0); g_ = lambda dx, dz: ground(mid_ + [dx, 0, dz]); r_ = np.array([-fwd[2], 0, fwd[0]]); h1, h2 = (ground(mid_ + fwd * q) for q in (.045, -.045)); s1, s2 = (ground(mid_ + r_ * q) for q in (.022, -.022))
        along = np.clip((h1 - h2) / .09, -.6, .02) if min(h1, h2) > -5 else -.2; side_way = np.clip((s1 - s2) / .044, -.35, .35) if min(s1, s2) > -5 else 0; f_ = unit(fwd + [0, along, 0]); up_ = np.cross(f_, unit(r_ + [0, side_way, 0])); up_ *= np.sign(up_[1]); HAND = frame(f_, up_) * frame(fing, back).inv() * turn_of(P0[b[4]])
        q = go['wrist'] + HAND.apply(loc); gap = np.array([v[1] - ground(v) for v in q[::3]]); go['wrist'][1] -= np.percentile(gap, 4) * .7
    print(s, 'palm slope %.2f side %.2f' % (along, side_way), 'wrist', go['wrist'].round(3))
    fake = {b[4]: None}; HM = np.eye(4); HM[:3, :3] = HAND.as_matrix() * np.linalg.norm(P0[b[4]][:3, :3], axis=0); HM[:3, 3] = go['wrist']; ends = {}
    for f in range(1, 6):
        ch = [name[f'finger{f}-{q}.{s}'] for q in (1, 2, 3)]; M_ = HM; thick = .021 if f > 1 else .020
        for q, i in enumerate(ch):
            L_ = local(i, end); here = M_ @ L_; tip_ = np.array(nodes[ch[q + 1]]['translation']) if q < 2 else np.array(nodes[ch[2]]['translation']) * .9; Q = turn_of(here); o_ = here[:3, 3]; sc = np.linalg.norm(here[:3, 0]); d_ = Q.apply(tip_) * sc
            if q == 0 and f > 1: # fingers less spread
                flat = unit(d_ * [1, 0, 1]); off = np.arctan2(np.cross(fwd, flat)[1], fwd @ flat); Q = R.from_rotvec([0, -off * .45, 0]) * Q; d_ = Q.apply(tip_) * sc
            ax_ = unit(np.cross(d_, [0, -1, 0])); best = None
            lo_, hi_, ease_ = ((-12, 20, 8), (2, 38, 16), (2, 28, 12))[q] if f > 1 else ((-20, 20, 0), (-6, 30, 8), (0, 30, 12))[q]
            for deg in np.arange(lo_, hi_ + 1, 2.): # the angle that lays this piece on the leg, but never straighter than a hand at ease
                e_ = o_ + R.from_rotvec(ax_ * np.radians(deg)).apply(d_); gr = ground(e_); c_ = abs(e_[1] - thick - gr) + .00025 * abs(deg - ease_) if gr > -5 else .05 + .0004 * abs(deg - ease_)
                if best is None or c_ < best[0]: best = (c_, deg)
            Q = R.from_rotvec(ax_ * np.radians(best[1])) * Q; ends[i] = (turn_of(M_).inv() * Q).as_quat(); N = np.eye(4); N[:3, :3] = Q.as_matrix() * sc; N[:3, 3] = o_; M_ = N
            print(f'{f}-{q + 1}:{best[1]:.0f}', end=' ')
    print()
    hand0 = [turn_of(world(b[4], t)) for t in grid]; keep = {i: [] for i in b}
    # the hand rides over the thigh however the legs move: how far each moment has to be lifted, made smooth
    tipL = [turn_of(P0[b[4]]).inv().apply(world(name[q + '.' + s], end)[:3, 3] - W1) for q in ('finger3-1', 'finger3-3', 'finger5-3', 'finger1-3')]; lift = []
    for t, h0 in zip(grid, hand0):
        k = ss(.30, .95, t / end); w = world(b[4], t)[:3, 3] + (np.array(go['wrist']) - W1) * k; h = Slerp([0, 1], R.concatenate([h0, HAND]))(k); up_ = 0
        for leg in s:
            a0, a1 = world(name['upperleg02.' + leg], t)[:3, 3], world(name['lowerleg01.' + leg], t)[:3, 3]
            for q in [w] + [w + h.apply(o) for o in tipL]:
                r = np.clip((q - a0) @ (a1 - a0) / ((a1 - a0) @ (a1 - a0)), 0, 1); c_ = a0 + r * (a1 - a0); off = np.hypot(q[0] - c_[0], (q[2] - c_[2]) if r in (0, 1) else 0); up_ = max(up_, (c_[1] + .098 - q[1]) * (1 - ss(.06, .11, off)))
        lift.append(up_ if t > end * .45 else 0)
    lift = np.array(lift); lift[grid >= end * .97] = 0; wide_ = np.array([max(lift[max(0, q - 1):q + 2]) for q in range(len(lift))]); soft = np.array([np.average(wide_, weights=np.exp(-((np.arange(len(lift)) - q) / 2.2) ** 2)) for q in range(len(lift))]) * (1 - ss(.93, 1, grid / end)); print(s, 'lifted by up to %.1f cm' % (soft.max() * 100))
    for t, h0, over in zip(grid, hand0, soft):
        k = ss(.30, .95, t / end); M = {i: world(i, t) for i in b}; S, E, W = (M[b[q]][:3, 3] for q in (0, 2, 4)); w = W + (np.array(go['wrist']) - W1) * k + [0, over, 0]; pole = E + (np.array(go['elbow']) - E1) * k
        la, lb = np.linalg.norm(E - S), np.linalg.norm(W - E); v = w - S; D = np.linalg.norm(v); D = min(D, (la + lb) * .995); v = unit(v); w = S + v * D; a = (la * la - lb * lb + D * D) / (2 * D); h = np.sqrt(max(0, la * la - a * a)); side = pole - S; side = unit(side - v * (side @ v)); e = S + v * a + side * h
        turned = {}; up = lambda i, Q: turned.__setitem__(i, (turn_of(world(mum[i], t, turned)).inv() * Q).as_quat())
        up(b[0], onto(E - S, e - S) * turn_of(M[b[0]])); turned[b[1]] = at(b[1], 'rotation', t); q2 = turn_of(world(b[2], t, turned)); have = world(b[4], t, turned)[:3, 3] - world(b[2], t, turned)[:3, 3]; up(b[2], onto(have, w - e) * q2)
        turned[b[3]] = at(b[3], 'rotation', t); want = Slerp([0, 1], R.concatenate([h0, HAND]))(k); want = h0 if k == 0 else want
        turned[b[4]] = at(b[4], 'rotation', t); off = want * turn_of(world(b[4], t, turned)).inv(); axis = unit(w - e); twist = 2 * np.arctan2(off.as_quat()[:3] @ axis, off.as_quat()[3]); twist = (twist + np.pi) % (2 * np.pi) - np.pi
        up(b[3], R.from_rotvec(axis * twist * .6) * turn_of(world(b[3], t, turned))); up(b[4], want)
        for i in b: keep[i].append(turned[i])
        for i, q in ends.items(): keep.setdefault(i, []).append(Slerp([0, 1], R.from_quat([at(i, 'rotation', t), q]))(k).as_quat())
        if t == end: print(s, 'elbow', e.round(3), 'wrist', world(b[4], t, turned)[:3, 3].round(3), 'fingers', world(name['finger3-3.' + s], t, turned)[:3, 3].round(3), 'bend %.0f deg' % np.degrees(np.arccos(unit(S - e) @ unit(w - e))), 'twist %.0f' % np.degrees(twist))
    for i in keep:
        q = np.array(keep[i]); 
        for r in range(1, len(q)): q[r] *= 1 if q[r] @ q[r - 1] >= 0 else -1
        new[i] = q
blob = bytearray(body); blob += b'\0' * (-len(blob) % 4)
def add(x, kind):
    raw = x.astype('<f4').tobytes(); j['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(raw)}); blob.extend(raw); a = {'bufferView': len(j['bufferViews']) - 1, 'componentType': 5126, 'count': len(x), 'type': kind}
    if kind == 'SCALAR': a['min'], a['max'] = [float(x.min())], [float(x.max())]
    j['accessors'].append(a); return len(j['accessors']) - 1
clock = add(grid, 'SCALAR')
for i, q in new.items():
    s = {'input': clock, 'output': add(q, 'VEC4'), 'interpolation': 'LINEAR'}
    if (i, 'rotation') in track: anim['samplers'][track[i, 'rotation'][3]] = s
    else: anim['samplers'].append(s); anim['channels'].append({'sampler': len(anim['samplers']) - 1, 'target': {'node': i, 'path': 'rotation'}})
j['buffers'][0]['byteLength'] = len(blob); h = json.dumps(j, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); g = struct.pack('<4sII', b'glTF', 2, 28 + len(h) + len(blob)) + struct.pack('<I4s', len(h), b'JSON') + h + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob)
open(file, 'wb').write(g); open(file + '.gz', 'wb').write(gzip.compress(g, 9, mtime=0))
