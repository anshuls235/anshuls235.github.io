"""physique.py in.glb out.glb : bring the captain's body to his own build. He is 180 cm, and three photos of him standing in a T-shirt, measured in
head heights below his chin, give: level shoulders, 1.74 heads across 0.3 below the chin and 2.0 at 0.6; arms reaching 2.3 at the elbow; a chest
and a waist both about 1.33; forearms 0.3 thick. A jacket adds about 0.08. Only places move; bones, weights and the turn stay as they were."""
import sys, json, struct, gzip, numpy as np
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
src, out = sys.argv[1:3]; d = bytearray(open(src, 'rb').read()); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); base = 20 + n + 8
KIND = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}; MOST = {'i1': 127, 'u1': 255, '<i2': 32767, '<u2': 65535}
def view(i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; k = KIND[a['componentType']]; c = WIDE[a['type']]; s = np.dtype(k).itemsize
    return np.ndarray((a['count'], c), k, d, base + v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride') or s * c, s)), (MOST[k] if a.get('normalized') else 1), a
node = next(o for o in j['nodes'] if o.get('name') == 'body' and 'mesh' in o); at = j['meshes'][node['mesh']]['primitives'][0]['attributes']; skin = j['skins'][node['skin']]; names = [j['nodes'][i]['name'] for i in skin['joints']]
raw, most, acc = view(at['POSITION']); ib = np.array(view(skin['inverseBindMatrices'])[0], float).reshape(-1, 4, 4).transpose(0, 2, 1); bind = np.linalg.inv(ib); U = np.linalg.norm(bind[0][:3, 0]) # the mesh's own unit, in a metre
B = {k: m[:3, 3] / U for k, m in zip(names, bind)}; V = raw / most / U; J = np.array(view(at['JOINTS_0'])[0]); w, wm, _ = view(at['WEIGHTS_0']); W = w / wm
share = lambda *p: sum(W[:, c] * np.isin(J[:, c], [i for i, k in enumerate(names) if k.startswith(p)]) for c in range(4))
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
P = V.copy(); side = np.sign(V[:, 0]); arm = share('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal'); x, y, z = V.T
high = ss(.60, .665, y); arm = arm * (1 - high) + ss(.115, .205, np.abs(x)) * high * (arm > -1) # over the shoulder one runs softly into the other
# the trunk: a straighter waist and broader, more level shoulders
tall = [-.2, .18, .27, .36, .42, .50, .58, .66, .76]; across = np.interp(y, tall, [1, 1, 1.03, 1.08, 1.08, 1.04, 1.04, 1.05, 1.05]); deep = np.interp(y, tall, [1, 1, 1, .98, .95, .92, .92, .95, 1]); mz = np.interp(y, tall, [-.13] * 9) + B['spine01'][2] * 0
trunk = np.stack([x * across, y, mz + (z - mz) * deep], 1)
# the arms go out with the shoulder and are unmoved at the wrist
OUT = .010 # how much further out his shoulder stands, in metres
limb = V.copy(); near = np.full(len(V), 9.)
for s, sg in (('L', 1), ('R', -1)):
    S, E, H = B['upperarm01.' + s], B['lowerarm01.' + s], B['wrist.' + s]
    SLEEVE = [0, .1, .3, .5, .8, 1., 1.3, 1.5, 1.7, 1.82, 1.92, 2.] # shoulder 0, elbow 1, wrist 2. His bare upper arm is 9 to 10 cm wide and his forearm 8: a jacket hangs a little outside that
    FULL = [1.03, 1.08, 1.20, 1.26, 1.27, 1.25, 1.31, 1.34, 1.28, 1.12, 1.06, 1.05]
    for a, b, o in ((S, E, 0), (E, H, 1)):
        t0, t1 = (0, .55) if o == 0 else (.55, 1); u = (b - a) / np.linalg.norm(b - a); t = np.clip((V - a) @ u / np.linalg.norm(b - a), 0, 1); foot = a + np.outer(t, b - a); r = np.linalg.norm(V - foot, axis=1); hit = (side == sg) & (r < near); near[hit] = r[hit]
        q = foot + (V - foot) * np.interp(o + t, SLEEVE, FULL)[:, None]; q[:, 0] += sg * OUT * (1 - ss(0, 1, t0 + (t1 - t0) * t)); limb[hit] = q[hit]
hand = share('wrist', 'finger', 'metacarpal'); limb = limb * (1 - hand[:, None]) + V * hand[:, None]; P = trunk * (1 - arm[:, None]) + limb * arm[:, None]
# his hands: pink nails, darker and redder knuckles, a paler inside, and skin that is never one colour
col, cm, _ = view(at['COLOR_0']); C = col / cm; Nn, nm_, _ = view(at['NORMAL']); Nn = Nn[:, :3] / nm_; Nn = Nn / (np.linalg.norm(Nn, axis=1, keepdims=True) + 1e-9); own = (hand > .5) & (C[:, 0] > .12) & (C[:, 0] > C[:, 1] * 1.6); tint = np.ones((len(V), 3)) * [.90, .83, .76] # the tone of his face
for s in 'LR':
    F = {f: [B[f'finger{f}-{k}.{s}'] for k in (1, 2, 3)] for f in range(1, 6)}; back = sum(q[1] - (q[0] + q[2]) / 2 for f, q in F.items() if f > 1); back /= np.linalg.norm(back); mine = own & (side == (1 if s == 'L' else -1)); face = Nn @ back; tint[mine] *= 1 + ss(.1, -.7, face[mine])[:, None] * [.10, .16, .16]
    for f, q in F.items():
        u = q[2] - q[1]; long = np.linalg.norm(u); u = u / long; me = mine & np.isin(J[np.arange(len(V)), W.argmax(1)], [names.index(f'finger{f}-3.{s}')]); t = (V - q[2]) @ u; tip = t[me].max()
        b = back - u * (back @ u); b /= np.linalg.norm(b); across = np.cross(b, u); m = q[2]; h = (V - m) @ across; wide = np.abs(h[me & (t > tip * .4)]).max()
        nail = me * ss(.30, .42, t / tip) * (1 - ss(.90, .97, t / tip)) * (1 - ss(.55, .75, np.abs(h) / wide)) * ss(.35, .6, Nn @ b); tint += nail[:, None] * (np.array([1.16, 1.42, 1.50]) - 1)
        for k in (q[1], q[2], *([q[0]] if f > 1 else [])): dd = np.linalg.norm(V - k, axis=1); tint -= (mine * np.exp(-(dd / .012) ** 2) * ss(0, .6, face))[:, None] * [.10, .20, .20]
grain = sum(np.sin(V @ v * 60 + i) for i, v in enumerate(np.random.default_rng(3).normal(0, 3, (6, 3)))) / 6; tint *= 1 + (grain * .05)[:, None] * [1, 1.3, 1.3]
new = np.where(own[:, None], C[:, :3] * tint, C[:, :3]); col[:, :3] = np.round(np.clip(new, 0, 1) * cm)
ax = np.abs(x); P[:, 1] += np.interp(ax, [.080, .100, .118, .140, .160, .186, .202, .214, .226, .26, .33], [0, -.004, -.006, -.001, .003, .005, .002, -.002, -.005, -.003, 0]) * ss(.52, .66, y)   # the shoulder line of his photos: down from the neck, square at the end
# the collar stands lower, so his jaw is free
r = np.hypot(x, z - B['neck01'][2]); up = (1 - ss(.088, .108, r)) * (1 - arm); P[:, 1] -= up * np.maximum(0, y - .69) * .5
# the piece his collar grows from lay on his shoulders as a loose flap: bring its rim down onto the jacket, so the shoulder is one surface
tri = np.array(view(j['meshes'][node['mesh']]['primitives'][0]['indices'])[0]).reshape(-1, 3).astype(int); _, weld = np.unique(np.round(V / 2e-4).astype(int), axis=0, return_inverse=True); weld = weld.ravel(); e2 = weld[np.vstack([tri[:, :2], tri[:, 1:]])]; lab = connected_components(coo_matrix((np.ones(len(e2)), e2.T), shape=(weld.max() + 1,) * 2))[1]
piece = lab[weld]; navy = (C[:, 2] > C[:, 0] * 3) & (C[:, 0] < .05) & (y > .3); jacket = piece == np.bincount(piece[navy & (y < .6)]).argmax(); flap = piece == np.bincount(piece[navy & (y > .74)]).argmax()
def rim(which):
    f = weld[tri[which[tri[:, 0]]]]; e = np.sort(np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); u, k = np.unique(e, axis=0, return_counts=True); return np.isin(weld, u[k == 1]) & which
near2 = lambda a, b: np.array([(lambda q: (q.argmin(), q.min()))(((b - p) ** 2).sum(1)) for p in a]); r = np.hypot(x, z - B['neck01'][2]); outer = np.where(rim(flap) & (r > .085))[0]; hem = np.where(rim(jacket) & (y > .55) & (r < .22))[0]; to = near2(P[outer], P[hem]); go = P[hem[to[:, 0].astype(int)]] - P[outer]; print('flap', flap.sum(), 'jacket', jacket.sum(), 'rims', len(outer), len(hem), 'moved up to %.1f mm' % (np.linalg.norm(go, axis=1).max() * 1000))
mine = np.where(flap & (y < .735))[0]; nr = near2(P[mine], P[outer]); i = nr[:, 0].astype(int); fade = np.clip(1 - np.sqrt(nr[:, 1]) / .045, 0, 1) ** 1.5; P[mine] += go[i] * fade[:, None]; P[mine, 1] -= .0035 * fade
nraw, nmost, _ = view(at['NORMAL']); face_n = nraw[:, :3] / nmost; best = hem[to[i, 0].astype(int)]; nn = face_n[mine] * (1 - fade[:, None]) - face_n[best] * fade[:, None]; nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9; nraw[mine, :3] = np.round(nn * nmost)
# and iron out the corners the two pieces leave at the shoulder's end
group = np.where(jacket | flap)[0]; ids = weld.copy(); ids[outer] = weld[hem[to[:, 0].astype(int)]]; e3 = ids[np.vstack([tri[:, :2], tri[:, 1:]])[np.isin(np.vstack([tri[:, 0], tri[:, 1]]).ravel(), group)]]; K = ids.max() + 1; A = coo_matrix((np.ones(2 * len(e3)), (np.r_[e3[:, 0], e3[:, 1]], np.r_[e3[:, 1], e3[:, 0]])), shape=(K, K)).tocsr(); deg = np.asarray(A.sum(1)).ravel() + 1e-9
cnt = np.bincount(ids[group], minlength=K) + 1e-9; Q = np.stack([np.bincount(ids[group], P[group, c], K) / cnt for c in range(3)], 1); Q0 = Q.copy(); soft = np.bincount(ids[group], (ss(.10, .125, r) * ss(.60, .64, y) * (1 - ss(.205, .235, np.abs(x))))[group], K) / cnt
for _ in range(14): Q += (soft * .5)[:, None] * (A @ Q / deg[:, None] - Q)
P[group] += (Q - Q0)[ids[group]]
# sewn: every point of the jacket's edge goes onto the line of the yoke's rim and hangs from the same bones, so no gap can open however he turns
fe = weld[tri[flap[tri[:, 0]]]]; ee = np.sort(np.vstack([fe[:, [0, 1]], fe[:, [1, 2]], fe[:, [2, 0]]]), 1); uu, kk = np.unique(ee, axis=0, return_counts=True); first = np.full(weld.max() + 1, -1); first[weld[outer]] = outer; seam = first[uu[kk == 1]]; seam = seam[(seam >= 0).all(1)]
jv, _, _ = view(at['JOINTS_0']); wv, _, _ = view(at['WEIGHTS_0']); jv[outer] = jv[hem[to[:, 0].astype(int)]]; wv[outer] = wv[hem[to[:, 0].astype(int)]]; same_ = {}
for q in outer: same_.setdefault(weld[q], q); jv[q] = jv[same_[weld[q]]]; wv[q] = wv[same_[weld[q]]]; P[q] = P[same_[weld[q]]]
a_, b_ = P[seam[:, 0]], P[seam[:, 1]]; hem_all = np.where(rim(jacket) & (y > .55) & (r < .24))[0]; sew = np.zeros((len(hem_all), 3)); far = np.zeros(len(hem_all)); full = lambda q: np.bincount(jv[q], wv[q].astype(float), len(names)) / wv[q].sum()
for n_, q in enumerate(hem_all):
    t_ = np.clip(((P[q] - a_) * (b_ - a_)).sum(1) / (((b_ - a_) ** 2).sum(1) + 1e-12), 0, 1); foot_ = a_ + t_[:, None] * (b_ - a_); dd = np.linalg.norm(foot_ - P[q], axis=1); m_ = dd.argmin(); far[n_] = dd[m_]; k_ = 1 - ss(.026, .036, dd[m_]); inn = np.array([-foot_[m_][0], 0, B['neck01'][2] - foot_[m_][2]]); sew[n_] = (foot_[m_] + inn / np.linalg.norm(inn) * .003 - P[q]) * k_ # and 3 mm past it
    if k_ > .5: mix_ = full(seam[m_, 0]) * (1 - t_[m_]) + full(seam[m_, 1]) * t_[m_]; top_ = np.argsort(-mix_)[:4]; w_ = np.round(mix_[top_] / mix_[top_].sum() * wm).astype(int); w_[0] += int(wm) - w_.sum(); jv[q] = top_; wv[q] = w_
print('sewn', len(hem_all), 'points to', len(seam), 'edges, moved up to %.1f mm' % (np.linalg.norm(sew, axis=1).max() * 1000))
nr = near2(P[(by_ := np.where(jacket & (y > .5) & (r < .28))[0])], P[hem_all]); fd = np.clip(1 - np.sqrt(nr[:, 1]) / .035, 0, 1) ** 1.3; P[by_] += sew[nr[:, 0].astype(int)] * fd[:, None]
# and the jacket's edge meets its zip
band = np.where((np.abs(C[:, 0] - .012) < .004) & (np.abs(C[:, 2] - .02) < .004) & (np.abs(x) < .07) & (y > .15) & (z > -.09))[0]; lip = np.where(rim(jacket) & (np.abs(x) < .1) & (y > .48) & (z > -.06))[0]; h = near2(P[lip], P[band]); pull = P[band[h[:, 0].astype(int)]] - P[lip]; pull *= np.clip(1 - .002 / (np.sqrt(h[:, 1]) + 1e-9), 0, 1)[:, None] * (1 - ss(.010, .018, np.sqrt(h[:, 1])))[:, None]; print('zip band', len(band), 'lip', len(lip), 'gap up to %.1f mm' % (np.sqrt(h[:, 1].max()) * 1000))
by = np.where(jacket & (np.abs(x) < .14) & (y > .42) & (z > -.08))[0]; h = near2(P[by], P[lip]); P[by] += pull[h[:, 0].astype(int)] * (np.clip(1 - np.sqrt(h[:, 1]) / .035, 0, 1) ** 1.5)[:, None]
# his T-shirt stays behind the jacket's edge
vest = (np.abs(C[:, 0] - .012) < .004) & (np.abs(C[:, 1] - .015) < .004) & (np.abs(C[:, 2] - .03) < .006) & (y > .15) & (np.abs(x) < .12) & (z > -.09); P[vest, 2] -= ((.004 + .016 * ss(.022, .05, np.abs(x))) * ss(.45, .55, y))[vest]; print('vest', vest.sum())
# his arms: the bone from shoulder to elbow was 4 cm short for a man of 180 cm. Everything past it moves out, the bones with it, and the elbow gets its point
LONG = .040; ib_raw, _, _ = view(skin['inverseBindMatrices']); newbind = bind.copy(); shift = np.zeros_like(V); point = np.zeros_like(V)
for s_, sg in (('L', 1), ('R', -1)):
    S, E, H = B['upperarm01.' + s_], B['lowerarm01.' + s_], B['wrist.' + s_]; L = np.linalg.norm(E - S); u = (E - S) / L; f = (H - E) / np.linalg.norm(H - E); on = side == sg
    past = share('lowerarm', 'wrist', 'finger', 'metacarpal'); t = np.clip((P - S) @ u / L, 0, 1); shift[on] += (np.maximum(t, past) * arm)[on, None] * u * LONG
    back = u - f; back /= np.linalg.norm(back); tip = E + back * .052; g = np.exp(-(np.linalg.norm(P - tip, axis=1) / .038) ** 2); point[on] += (g * arm)[on, None] * back * .010
    for i, k in enumerate(names):
        if not k.endswith('.' + s_): continue
        if k.startswith('upperarm02'): newbind[i][:3, 3] += u * LONG * U * np.linalg.norm(B[k] - S) / L
        elif k.startswith(('lowerarm', 'wrist', 'finger', 'metacarpal')): newbind[i][:3, 3] += u * LONG * U
    grow = 1 + LONG / L
    for i, o_ in enumerate(j['nodes']):
        if o_.get('name') in ('upperarm02.' + s_, 'lowerarm01.' + s_):
            o_['translation'] = [v * grow for v in o_['translation']]
            for a_ in j['animations']:
                for c in a_['channels']:
                    if c['target']['node'] == i and c['target']['path'] == 'translation': tr = view(a_['samplers'][c['sampler']]['output'])[0]; tr[:] = tr * grow
P += shift + point; ib_raw[:] = np.linalg.inv(newbind).transpose(0, 2, 1).reshape(-1, 16)
# light on the new sleeve: its own directions again
sl = group[(arm[group] > .25)]; keep = np.isin(ids, ids[sl]); f3 = ids[tri]; ok = keep[tri].any(1); n3 = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]); n3 = np.where(np.isin(tri, group).all(1)[:, None], n3, 0); acc_n = np.stack([np.bincount(f3[ok].ravel(), np.repeat(n3[ok, c], 3), K) for c in range(3)], 1); acc_n /= np.linalg.norm(acc_n, axis=1, keepdims=True) + 1e-12
old = nraw[sl, :3] / nmost; new_n = acc_n[ids[sl]]; same = np.sign((old * new_n).sum(1))[:, None]; mixn = ss(.25, .6, arm[sl])[:, None]; nn = old * (1 - mixn) + new_n * same * mixn; nraw[sl, :3] = np.round(nn / (np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9) * nmost)
# one light across the seam: near it, both pieces share the directions of the cloth around them
zone = group[(P[group, 1] > .60) & (np.hypot(P[group, 0], P[group, 2] - B['neck01'][2]) < .25)]; gap_ = np.sqrt(near2(P[zone], P[outer])[:, 1]); nz = nraw[zone, :3] / nmost; nz *= np.sign(((P[zone] - [0, .58, B['neck01'][2]]) * nz).sum(1) + 1e-9)[:, None]; tidy = np.where((gap_ < .028) & (np.hypot(P[zone, 0], P[zone, 2] - B['neck01'][2]) > .10))[0]; done = nz.copy()
for q in tidy: w_ = np.exp(-((P[zone] - P[zone[q]]) ** 2).sum(1) / .011 ** 2); m_ = (w_[:, None] * nz).sum(0); m_ /= np.linalg.norm(m_) + 1e-9; f_ = 1 - ss(.010, .028, gap_[q]); v_ = nz[q] * (1 - f_) + m_ * f_; done[q] = v_ / (np.linalg.norm(v_) + 1e-9)
wind = np.stack([np.bincount(tri.ravel(), np.repeat(n3[:, c], 3), len(P)) for c in range(3)], 1)[zone]; done *= np.sign((done * wind).sum(1) + 1e-15)[:, None]; nraw[zone[tidy], :3] = np.round(done[tidy] * nmost) # the yoke is wound inside out
raw[:] = np.round(np.clip(P * U, -1, 1) * most).astype(raw.dtype); q = raw / most; acc['min'], acc['max'] = [float(v) for v in raw.min(0)], [float(v) for v in raw.max(0)]
h = json.dumps(j, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); body = bytes(d[base:]); g = struct.pack('<4sII', b'glTF', 2, 28 + len(h) + len(body)) + struct.pack('<I4s', len(h), b'JSON') + h + struct.pack('<I4s', len(body), b'BIN\0') + body
open(out, 'wb').write(g); open(out + '.gz', 'wb').write(gzip.compress(g, 9, mtime=0)); top = (y > .55) & (y < .72); print('across the shoulders %.1f cm, was %.1f' % (np.ptp(P[top, 0]) * 100, np.ptp(V[top, 0]) * 100), 'glb', len(g) // 1024, 'KB')
