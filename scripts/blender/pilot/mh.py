# Reads the CC0 MakeHuman base mesh, targets and default skeleton (data only, no MakeHuman code)
# and builds original characters for Meter 404 in Blender.
import os, json, math
import numpy as np

MH = os.environ.get('MHDATA', 'makehuman/makehuman/data')
_tcache = {}

def load_obj():
    vs, fs, groups, uvs, fuv = [], [], [], [], []
    g = None
    with open(f"{MH}/3dobjs/base.obj") as f:
        for ln in f:
            if ln.startswith('v '):
                vs.append([float(x) for x in ln.split()[1:4]])
            elif ln.startswith('vt '):
                uvs.append([float(x) for x in ln.split()[1:3]])
            elif ln.startswith('g '):
                g = ln.split()[1].strip()
            elif ln.startswith('f '):
                parts = ln.split()[1:]
                fs.append([int(p.split('/')[0]) - 1 for p in parts])
                fuv.append([int(p.split('/')[1]) - 1 if '/' in p and p.split('/')[1] else -1 for p in parts])
                groups.append(g)
    return np.array(vs, dtype=np.float64), fs, groups, np.array(uvs), fuv

def target(path):
    if path in _tcache: return _tcache[path]
    idx, d = [], []
    full = path if path.startswith('/') else f"{MH}/targets/{path}"
    with open(full) as f:
        for ln in f:
            if not ln.strip() or ln.startswith('#'): continue
            p = ln.split(); idx.append(int(p[0])); d.append([float(p[1]), float(p[2]), float(p[3])])
    t = (np.array(idx, dtype=np.int64), np.array(d, dtype=np.float64))
    _tcache[path] = t
    return t

def apply(V, path, w):
    if abs(w) < 1e-6: return
    full = path if path.startswith('/') else f"{MH}/targets/{path}"
    if not os.path.exists(full):
        print('missing target', path); return
    i, d = target(path)
    if len(i) == 0: return
    V[i] += w*d

def macro_weights(gender, age, muscle, weight):
    """gender 0 female..1 male; age 0..1 (0.5 = 25 y, 1 = 90 y); muscle/weight 0..1 (0.5 average)"""
    G = {'female': 1 - gender, 'male': gender}
    if age < 0.1875: A = {'baby': 1 - age/0.1875, 'child': age/0.1875}
    elif age < 0.5: A = {'child': 1 - (age-0.1875)/0.3125, 'young': (age-0.1875)/0.3125}
    else: A = {'young': 1 - (age-0.5)/0.5, 'old': (age-0.5)/0.5}
    M = {'minmuscle': max(0, 1 - muscle*2), 'averagemuscle': 1 - abs(muscle-0.5)*2, 'maxmuscle': max(0, muscle*2 - 1)}
    W = {'minweight': max(0, 1 - weight*2), 'averageweight': 1 - abs(weight-0.5)*2, 'maxweight': max(0, weight*2 - 1)}
    return G, A, M, W

def build_coords(spec):
    """spec: dict(gender, age, muscle, weight, race={'african':..,'asian':..,'caucasian':..}, details={target: w})"""
    V0, fs, groups, uvs, fuv = load_obj()
    V = V0.copy()
    G, A, M, W = macro_weights(spec['gender'], spec['age'], spec['muscle'], spec['weight'])
    race = spec['race']
    for r, rw in race.items():
        for g, gw in G.items():
            for a, aw in A.items():
                apply(V, f"macrodetails/{r}-{g}-{a}.target", rw*gw*aw)
    for g, gw in G.items():
        for a, aw in A.items():
            for m, mw in M.items():
                for w, ww in W.items():
                    apply(V, f"macrodetails/universal-{g}-{a}-{m}-{w}.target", gw*aw*mw*ww)
    for t, w in spec.get('details', {}).items():
        apply(V, t, w)
    return V0, V, fs, groups, uvs, fuv

def expression_deltas(spec, names):
    """per-unit expression deltas mixed by race (dict name -> (idx, delta))"""
    out = {}
    for n in names:
        acc = None
        for r, rw in spec['race'].items():
            p = f"{MH}/targets/expression/units/{r}/{n}.target"
            if not os.path.exists(p) or rw < 1e-6: continue
            i, d = target(p)
            if len(i) == 0: continue
            if acc is None: acc = {}
            for k, dv in zip(i.tolist(), d):
                acc[k] = acc.get(k, 0) + rw*dv
        if acc:
            ks = np.array(list(acc.keys())); ds = np.array([acc[k] for k in ks])
            out[n] = (ks, ds)
    return out

def skeleton(V):
    d = json.load(open(f"{MH}/rigs/default.mhskel"))
    joints = {}
    for jn, vidx in d['joints'].items():
        joints[jn] = V[vidx].mean(axis=0)
    bones = {}
    for bn, b in d['bones'].items():
        bones[bn] = dict(head=joints[b['head']], tail=joints[b['tail']], parent=b['parent'])
    w = json.load(open(f"{MH}/rigs/{d.get('weights_file', 'default_weights.mhw')}"))
    return bones, w['weights']

EXPR_UNITS = ['mouth-open', 'mouth-pursing', 'mouth-protusion', 'mouth-retraction', 'mouth-compression', 'mouth-eversion',
              'mouth-corner-puller', 'mouth-depression', 'mouth-elevation', 'mouth-parling', 'mouth-upward-retraction',
              'mouth-depression-retraction', 'mouth-part-later',
              'eye-left-closure', 'eye-right-closure', 'eye-left-slit', 'eye-right-slit', 'eye-left-opened-up', 'eye-right-opened-up',
              'eyebrows-left-up', 'eyebrows-right-up', 'eyebrows-left-down', 'eyebrows-right-down',
              'eyebrows-left-inner-up', 'eyebrows-right-inner-up', 'eyebrows-left-extern-up', 'eyebrows-right-extern-up',
              'nose-left-dilatation', 'nose-right-dilatation', 'nose-left-elevation', 'nose-right-elevation', 'nose-compression',
              'neck-platysma', 'cheek-left-up', 'cheek-right-up', 'cheek-left-puff', 'cheek-right-puff']
