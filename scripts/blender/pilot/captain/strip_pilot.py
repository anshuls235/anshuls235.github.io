"""Take the first captain's head out of pilot.glb: his skin, eyes and hair now come from captain.bin. Body, bones and the turn stay as they were.  strip_pilot.py in.glb out.glb"""
import sys, json, struct, gzip
src, out = sys.argv[1:3]; d = open(src, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); blob = d[20 + n + 8:]
GONE = {'eye0', 'eye1', 'hair', 'mane', 'head'}; dead = {i for i, o in enumerate(j['nodes']) if 'mesh' in o and o['name'] in GONE}
new = {}; nodes = []
for i, o in enumerate(j['nodes']):
    if i not in dead: new[i] = len(nodes); nodes.append(o)
for o in nodes:
    if 'children' in o:
        o['children'] = [new[c] for c in o['children'] if c in new]
        if not o['children']: del o['children']
for s in j['scenes']: s['nodes'] = [new[c] for c in s['nodes'] if c in new]
for a in j['animations']: a['channels'] = [c for c in a['channels'] if c['target'].get('node') in new]; [c['target'].update(node=new[c['target']['node']]) for c in a['channels']]
j['nodes'] = nodes
def keep(name, refs):      # renumber a list, keeping what is still pointed at
    used = sorted({o[k] for o, k in refs}); m = {u: i for i, u in enumerate(used)}
    for o, k in refs: o[k] = m[o[k]]
    j[name] = [j[name][u] for u in used]
keep('meshes', [(o, 'mesh') for o in nodes if 'mesh' in o]); keep('skins', [(o, 'skin') for o in nodes if 'skin' in o])
for s in j['skins']: s['joints'] = [new[i] for i in s['joints']]; ('skeleton' in s) and s.update(skeleton=new[s['skeleton']])
prims = [p for m in j['meshes'] for p in m['primitives']]; refs = [(p, 'indices') for p in prims if 'indices' in p] + [(p['attributes'], k) for p in prims for k in p['attributes']] + [(t, k) for p in prims for t in p.get('targets', []) for k in t] + [(s, 'inverseBindMatrices') for s in j['skins']] + [(s, k) for a in j['animations'] for s in a['samplers'] for k in ('input', 'output')]
if any('material' in p for p in prims): keep('materials', [(p, 'material') for p in prims if 'material' in p])
keep('accessors', refs); keep('bufferViews', [(a, 'bufferView') for a in j['accessors']]); b = b''
for v in j['bufferViews']: o = v.get('byteOffset', 0); b += b'\0' * (-len(b) % 4); q = blob[o:o + v['byteLength']]; v['byteOffset'] = len(b); b += q
b += b'\0' * (-len(b) % 4); j['buffers'] = [{'byteLength': len(b)}]; h = json.dumps(j, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
g = struct.pack('<4sII', b'glTF', 2, 28 + len(h) + len(b)) + struct.pack('<I4s', len(h), b'JSON') + h + struct.pack('<I4s', len(b), b'BIN\0') + b
open(out, 'wb').write(g); z = gzip.compress(g, 9, mtime=0); open(out + '.gz', 'wb').write(z); print([o['name'] for o in nodes if 'mesh' in o], len(d) // 1024, 'KB to', len(g) // 1024, 'zipped', len(z) // 1024)
