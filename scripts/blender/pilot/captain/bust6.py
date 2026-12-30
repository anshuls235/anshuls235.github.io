"""bust6.py VIEWER.html OUT : the captain's head out of the viewer file made from his own bust (v6).
The viewer holds the bust ready for the web: mesh, strands, pictures, and where his eyes and mouth are. This keeps the head and
neck, runs the neck on down under his shirt, wipes every piece of the pictures the head does not use, and writes one small file
(head.bin: a line of JSON, then the numbers) and three pictures. The viewer file is his and stays out of the repository."""
import sys, os, re, json, base64, io, gzip, numpy as np
from PIL import Image, ImageDraw, ImageFilter
src, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
A = {k: base64.b64decode(v.split(',', 1)[1]) for k, v in json.loads(re.search(r'window\.ASSETS=(\{.*?\})</script>', open(src, errors='replace').read(), re.S).group(1)).items()}
j = json.loads(A['scan.json']); b = A['scan.bin']; n, s = j['verts'], j['strands']; at = 0
def take(t, c, w):
    global at; a = np.frombuffer(b, t, c * w, at).reshape(-1, w); at += a.nbytes; return a
P, N, UV, M = take('<i2', n, 4), take('i1', n, 4), take('<u2', n, 2), take('u1', n, 4)          # M: skin, hair, cloth, how far it goes with the head
sr, sn, sd, sc, ss = take('<i2', s, 4), take('i1', s, 4), take('i1', s, 4), take('u1', s, 4), take('u1', s, 4); T = take('<u2', j['nidx'] // 3, 3).astype(int)[:j['n0'] // 3]
UNIT = .45 / 32767; y = P[:, 1] * UNIT
keep = (M[T][:, :, 2] < 100).all(1) & (y[T] > .13).all(1); T = T[keep]
# one piece only: the head with its neck
par = np.arange(n)
def root(i):
    while par[i] != i: par[i] = par[par[i]]; i = par[i]
    return i
key = {}                                            # seams in the picture split vertices that stand in one place
for i in np.unique(T): k = tuple(P[i, :3]); par[root(i)] = root(key.setdefault(k, i))
for a, c, d in T: par[root(a)] = root(c); par[root(c)] = root(d)
r = np.array([root(i) for i in T[:, 0]]); T = T[r == np.bincount(r).argmax()]
same = {}; first = np.arange(n)
for i in np.unique(T): first[i] = same.setdefault(tuple(P[i, :3]), i)
# the open rim of the neck, carried 6 cm down and a little in, so it stands inside his collar however he turns
edge = {}
for t in T:
    for a, c in ((0, 1), (1, 2), (2, 0)): edge.setdefault(frozenset((first[t[a]], first[t[c]])), []).append((t[a], t[c]))
rim = [e[0] for e in edge.values() if len(e) == 1 and all(y[k] < .24 for k in e[0])]; print('rim edges', len(rim), 'heights', y[[a for a, _ in rim]].min().round(3), y[[a for a, _ in rim]].max().round(3))
mid = np.mean([P[a, :3] for a, _ in rim], 0); low = {}; aP, aN, aU, aM, aT = [], [], [], [], []
def under(i):
    if i not in low:
        low[i] = n + len(aP); q = P[i].copy().astype(int); q[0] = mid[0] + (q[0] - mid[0]) * .78; q[2] = mid[2] + (q[2] - mid[2]) * .78; q[1] = int(.112 / UNIT); aP.append(q); aN.append(N[i]); aU.append(UV[i]); aM.append([255, 0, 0, 0])
    return low[i]
for a, c in rim: aT += [[c, a, under(a)], [c, under(a), under(c)]]
# the neckband of his shirt, lying on his neck: low in front, high behind
K, R8, BAND = 72, 8, (.166, .023); neck = np.vstack([P[np.unique(T), :3] * UNIT] + [(P[i, :3] * (1 - t) + aP[k - n][:3] * t)[None] * UNIT for i, k in low.items() for t in np.linspace(.05, .95, 12)]); c0 = np.array([mid[0], mid[2]]) * UNIT; neck = neck[(neck[:, 1] > .12) & (neck[:, 1] < .235)]; ring = []
for k in range(K):
    a = 2 * np.pi * k / K; o = np.array([np.sin(a), np.cos(a)]); h = BAND[0] - BAND[1] * np.cos(a); q = neck[np.abs(neck[:, 1] - h) < .007]; f = (q[:, [0, 2]] - c0); g = f @ o / np.linalg.norm(f, axis=1); ring.append((h, np.median(np.linalg.norm(f, axis=1)[g > np.cos(.14)])))
ring = np.array(ring); ring[:, 1] = np.real(np.fft.ifft(np.fft.fft(ring[:, 1]) * (np.minimum(np.arange(K), K - np.arange(K)) <= 5)))   # an even round
at0 = n + len(aP)
for k, (h, rr) in enumerate(ring):
    a = 2 * np.pi * k / K; o = np.array([np.sin(a), 0, np.cos(a)])
    for e in range(R8): b = 2 * np.pi * e / R8; q = np.array([c0[0], h, c0[1]]) + o * (rr + .0020 + .0030 * np.cos(b)) + np.array([0, .0105, 0]) * np.sin(b) + o * -.0022 * np.sin(b); aP.append([*(q / UNIT).round(), 0]); aN.append([*((o * np.cos(b) + np.array([0, 1, 0]) * np.sin(b) * .5) / np.hypot(np.cos(b), .5 * np.sin(b)) * 127).round(), 0]); aU.append([0, 0]); aM.append([0, 0, 255, 0])
for k in range(K):
    for e in range(R8): q = [at0 + k * R8 + e, at0 + (k + 1) % K * R8 + e, at0 + (k + 1) % K * R8 + (e + 1) % R8, at0 + k * R8 + (e + 1) % R8]; aT += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]
P = np.vstack([P, np.array(aP, 'i2')]); N = np.vstack([N, aN]).astype('i1'); UV = np.vstack([UV, aU]).astype('u2'); M = np.vstack([M, np.array(aM, 'u1')]); T = np.vstack([T, aT])
u, inv = np.unique(T, return_inverse=True); T = inv.reshape(-1, 3); P, N, UV, M = P[u], N[u], UV[u], M[u]; print('verts', len(P), 'faces', len(T), 'strands', s)
order = np.random.default_rng(7).permutation(s)     # any first part of the list is an even thinning
parts = dict(pos=P[:, :3].astype('<i2'), nor=N[:, :3], uv=UV.astype('<u2'), mask=M, root=sr[order, :3].astype('<i2'), rnor=sn[order, :3], rdir=sd[order, :3], rcol=sc[order], rshp=ss[order, :2], tri=T.astype('<u2'))
W, H = (Image.open(io.BytesIO(A['color.webp'])).size); used = Image.new('L', (W, H)); d = ImageDraw.Draw(used)
for t in UV[T] / 65535.: d.polygon([(a * W, (1 - c) * H) for a, c in t], fill=255, outline=255)
used = np.asarray(used.filter(ImageFilter.MaxFilter(25))) > 0
def wiped(name, q, size=None):
    im = np.asarray(Image.open(io.BytesIO(A[name])).convert('RGB')).copy(); m = np.asarray(Image.fromarray(used).resize(im.shape[1::-1], 0)); im[~m] = im[m].mean(0); Image.fromarray(im).save(f'{out}/{size or name}', quality=q, method=6)
wiped('color.webp', 88); wiped('normal.webp', 85); open(f'{out}/face.webp', 'wb').write(A['face.webp'])
Image.open(f'{out}/color.webp').resize((1024, 1024), Image.LANCZOS).save(f'{out}/color-1024.webp', quality=86, method=6)
meta = {k: j[k] for k in ('eyes', 'mouth', 'curves')}; meta['unit'] = UNIT; meta['band'] = [float(c0[0]), float(c0[1]), *BAND]; meta['arrays'] = {}; blob = b''
for k, a in parts.items(): blob += b'\0' * (-len(blob) % 4); meta['arrays'][k] = [a.dtype.str[1:], int(a.size), int(a.shape[1]), len(blob)]; blob += a.tobytes()
h = json.dumps(meta, separators=(',', ':')).encode(); h += b' ' * (-(len(h) + 4) % 4); f = len(h).to_bytes(4, 'little') + h + blob
open(f'{out}/head.bin', 'wb').write(f); z = gzip.compress(f, 9, mtime=0); open(f'{out}/head.bin.gz', 'wb').write(z); print('head.bin', len(f) // 1024, 'KB, zipped', len(z) // 1024, {k: os.path.getsize(f'{out}/{k}') // 1024 for k in os.listdir(out)})
