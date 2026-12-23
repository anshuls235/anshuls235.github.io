// Downtown Dubai as it stands above the morning fog, for the approach shot and the
// view from the flight deck: the real outline and height of every building of
// 200 m or more around the Burj Khalifa, from the same OpenStreetMap tiles the
// city game uses, plus the game's own modelled landmarks.
//
//   node --import tsx scripts/build-approach.ts && node --import tsx scripts/blender/pack-cockpit.ts tmp/approach.glb public/assets/film/deck/dubai.glb
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { Document, NodeIO, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { ShapeUtils, Vector2 } from "three";
import { decodeTile } from "../src/sky/tileformat";

const dir = "public/assets/sky/dubai/", MIN = 200, REACH = 4200, CUT = 60; // nothing under CUT metres shows through the fog
const index = JSON.parse(readFileSync(dir + "index.json", "utf8")) as { tileSize: number; landmarks: { name: string; x: number; z: number; radius: number }[] };
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const burj = index.landmarks.find((l) => l.name === "Burj Khalifa")!;
const near = index.landmarks.filter((l) => Math.hypot(l.x - burj.x, l.z - burj.z) < REACH + 400);
const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
const vert = (x: number, y: number, z: number, n: number[], c: number[]) => { pos.push(x, y, z); nor.push(...n); col.push(...c); return pos.length / 3 - 1; };

// Glass, bronze, stone and white towers, told apart by the tint the map already gives each one.
const TONES = [[0.30, 0.38, 0.46], [0.24, 0.33, 0.42], [0.44, 0.38, 0.32], [0.56, 0.52, 0.47], [0.34, 0.42, 0.46], [0.50, 0.44, 0.36], [0.62, 0.61, 0.58], [0.28, 0.35, 0.40]];
let count = 0;
function prism(ring: number[], y0: number, y1: number, c: number[]) {
  const p: Vector2[] = [];
  for (let i = 0; i < ring.length; i += 2) p.push(new Vector2(ring[i], ring[i + 1]));
  if (p[0].distanceTo(p[p.length - 1]) < 0.01) p.pop();
  if (ShapeUtils.area(p) < 0) p.reverse();
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], l = a.distanceTo(b); if (l < 0.4) continue;
    const N = [(b.y - a.y) / l, 0, -(b.x - a.x) / l];
    const v = [vert(a.x, y0, a.y, N, c), vert(b.x, y0, b.y, N, c), vert(b.x, y1, b.y, N, c), vert(a.x, y1, a.y, N, c)];
    idx.push(v[0], v[2], v[1], v[0], v[3], v[2]);
  }
  const top = p.map((q) => vert(q.x, y1, q.y, [0, 1, 0], [...c.slice(0, 3).map((k) => k * 0.6), 0]));
  for (const f of ShapeUtils.triangulateShape(p, [])) idx.push(top[f[0]], top[f[2]], top[f[1]]);
}
for (const f of readdirSync(dir).filter((f) => /^t_-?\d+_-?\d+\.bin$/.test(f))) {
  const buf = readFileSync(dir + f);
  const tile = decodeTile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, index.tileSize);
  for (const b of tile.buildings) {
    if (b.height < MIN || b.ring.length < 6) continue;
    let cx = 0, cz = 0; const m = b.ring.length / 2;
    for (let i = 0; i < b.ring.length; i += 2) { cx += b.ring[i] / m; cz += b.ring[i + 1] / m; }
    if (Math.hypot(cx - burj.x, cz - burj.z) > REACH || near.some((l) => Math.hypot(cx - l.x, cz - l.z) < l.radius * 0.8)) continue;
    const ring = [...b.ring].map((v, i) => v - (i % 2 ? burj.z : burj.x)), seed = Math.abs(Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453) % 1;
    const c = [...TONES[b.tint & 7], 0.35 + seed * 0.6], lx = cx - burj.x, lz = cz - burj.z;
    // The plant floors on the roof of a tall tower stand in from its edge; the top keeps the mapped height.
    const step = b.height > 150 ? Math.min(11, b.height * 0.045) : 0;
    prism(ring, CUT, b.height - step, c);
    if (step) prism(ring.map((v, i) => (i % 2 ? lz + (v - lz) * 0.7 : lx + (v - lx) * 0.7)), b.height - step, b.height, c);
    count++;
  }
}
const towers = pos.length / 3;
// The game's landmarks, moved into place and cut at the fog.
const marks = await io.read(dir + "landmarks.glb");
const LOOK: Record<string, number[]> = { bk_glass: [0.42, 0.47, 0.52, 0.9], bk_steel: [0.75, 0.76, 0.78, 0.5], et_glass: [0.30, 0.38, 0.46, 0.9], et_alu: [0.62, 0.64, 0.66, 0.4], glass_bronze: [0.42, 0.36, 0.29, 0.8], glass_blue: [0.3, 0.4, 0.5, 0.85], stone: [0.62, 0.56, 0.47, 0.1], led: [0.7, 0.7, 0.7, 0.1], steel: [0.7, 0.72, 0.74, 0.6] };
for (const node of marks.getRoot().listNodes() as Node[]) {
  const l = near.find((q) => q.name === node.getName()), mesh = node.getMesh(); if (!l || !mesh || l.name === "Dubai Frame") continue;
  const t = node.getTranslation(), s = node.getScale();
  for (const prim of mesh.listPrimitives()) {
    const c = LOOK[prim.getMaterial()?.getName() ?? ""]; if (!c) continue;
    const P = prim.getAttribute("POSITION")!, N = prim.getAttribute("NORMAL")!, I = prim.getIndices()!, map = new Map<number, number>(), p = [0, 0, 0], n = [0, 0, 0];
    const at = (i: number) => { P.getElement(i, p); return [p[0] * s[0] + t[0] + l.x - burj.x, p[1] * s[1] + t[1], p[2] * s[2] + t[2] + l.z - burj.z]; };
    for (let k = 0; k < I.getCount(); k += 3) {
      const tri = [0, 1, 2].map((j) => I.getScalar(k + j)), q = tri.map(at);
      if (Math.max(...q.map((v) => v[1])) < CUT) continue;
      idx.push(...tri.map((i, j) => { if (!map.has(i)) { N.getElement(i, n); map.set(i, vert(q[j][0], q[j][1], q[j][2], n, c)); } return map.get(i)!; }));
    }
  }
}
const doc = new Document(), buffer = doc.createBuffer();
const acc = (a: Float32Array, type: "VEC3" | "VEC4") => doc.createAccessor().setArray(a).setType(type).setBuffer(buffer);
const prim = doc.createPrimitive().setIndices(doc.createAccessor().setArray(new Uint32Array(idx)).setType("SCALAR").setBuffer(buffer))
  .setAttribute("POSITION", acc(new Float32Array(pos), "VEC3")).setAttribute("NORMAL", acc(new Float32Array(nor), "VEC3")).setAttribute("COLOR_0", acc(new Float32Array(col), "VEC4")).setMaterial(doc.createMaterial("dubai"));
doc.createScene().addChild(doc.createNode("dubai").setMesh(doc.createMesh("dubai").addPrimitive(prim)));
mkdirSync("tmp", { recursive: true });
await io.write("tmp/approach.glb", doc);
console.log({ towers: count, verts: pos.length / 3, landmarkVerts: pos.length / 3 - towers, tris: idx.length / 3 });
