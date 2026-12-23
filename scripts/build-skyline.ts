// The night skyline behind the runway at the end of the page: Downtown Dubai and
// Business Bay as they line up seen from the airport side, projected from the same
// OpenStreetMap tiles and landmark models the city game uses.
//
//   node --import tsx scripts/build-skyline.ts   ->  public/assets/film/dubai-night.svg
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { NodeIO, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { decodeTile } from "../src/sky/tileformat";

const dir = "public/assets/sky/dubai/", W = 1600, H = 260, METRES = 7600, S = W / METRES, UP = 0.285; // px per metre across and up
const index = JSON.parse(readFileSync(dir + "index.json", "utf8")) as { tileSize: number; landmarks: { name: string; x: number; z: number; radius: number }[] };
const burj = index.landmarks.find((l) => l.name === "Burj Khalifa")!;
// Looking south-west from the airport: right is north-west, far is south-west.
const D = [-Math.SQRT1_2, Math.SQRT1_2], R = [-Math.SQRT1_2, -Math.SQRT1_2];
const across = (x: number, z: number) => (x - burj.x) * R[0] + (z - burj.z) * R[1], away = (x: number, z: number) => (x - burj.x) * D[0] + (z - burj.z) * D[1];
const layers = [0, 1, 2].map(() => new Float32Array(W * 2)); // near, middle, far: the tallest thing in each half pixel
const lights: string[][] = [[], [], []], beacons: number[][] = [];
const col = (u: number) => (u * S + W * 0.5) * 2;
const rnd = (a: number, b: number) => Math.abs(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1;
const raise = (k: number, u0: number, u1: number, h: number) => { for (let c = Math.max(0, Math.floor(col(u0))); c < Math.min(W * 2, Math.ceil(col(u1))); c++) if (h > layers[k][c]) layers[k][c] = h; };
const slot = (d: number) => (d < -500 ? 0 : d < 900 ? 1 : 2);
type Tower = { k: number; u0: number; u1: number; h: number; cx: number; cz: number };
const towers: Tower[] = [];
for (const f of readdirSync(dir).filter((f) => /^t_-?\d+_-?\d+\.bin$/.test(f))) {
  const buf = readFileSync(dir + f);
  const tile = decodeTile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, index.tileSize);
  for (const b of tile.buildings) {
    if (b.height < 45 || b.ring.length < 6) continue;
    let u0 = 1e9, u1 = -1e9, cx = 0, cz = 0; const m = b.ring.length / 2;
    for (let i = 0; i < b.ring.length; i += 2) { const u = across(b.ring[i], b.ring[i + 1]); u0 = Math.min(u0, u); u1 = Math.max(u1, u); cx += b.ring[i] / m; cz += b.ring[i + 1] / m; }
    const d = away(cx, cz); if (Math.abs(u0) > METRES / 2 + 200 || d < -3200 || d > 3200) continue;
    const k = slot(d); raise(k, u0, u1, b.height); towers.push({ k, u0, u1, h: b.height, cx, cz });
  }
}
// The landmarks, triangle by triangle, so the Burj Khalifa keeps its steps and spire.
const marks = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(dir + "landmarks.glb");
for (const node of marks.getRoot().listNodes() as Node[]) {
  const mesh = node.getMesh(), l = index.landmarks.find((x) => { let n: Node | null = node; while (n) { if (n.getName() === x.name) return true; const p = n.getParentNode(); n = p as Node | null; } return false; });
  if (!mesh || !l || Math.abs(across(l.x, l.z)) > METRES / 2 || Math.abs(away(l.x, l.z)) > 3200) continue;
  const m = node.getWorldMatrix(), k = slot(away(l.x, l.z));
  for (const prim of mesh.listPrimitives()) {
    const p = prim.getAttribute("POSITION")!, ix = prim.getIndices(), n = ix ? ix.getCount() : p.getCount(), v = [0, 0, 0], t: number[][] = [];
    for (let i = 0; i < n; i++) {
      p.getElement(ix ? ix.getScalar(i) : i, v);
      const x = m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], y = m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], z = m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14];
      t.push([across(x + (Math.abs(m[12]) < 1 ? l.x : 0), z + (Math.abs(m[14]) < 1 ? l.z : 0)), y]);
      if (t.length === 3) {
        t.sort((a, b) => a[0] - b[0]); const [a, b, c] = t; t.length = 0;
        for (let q = Math.floor(col(a[0])); q <= Math.floor(col(c[0])); q++) {
          const u = Math.min(c[0], Math.max(a[0], ((q + 0.5) / 2 - W * 0.5) / S)), on = (A: number[], B: number[]) => (B[0] - A[0] < 1e-6 ? Math.max(A[1], B[1]) : A[1] + ((B[1] - A[1]) * Math.min(1, Math.max(0, (u - A[0]) / (B[0] - A[0])))));
          const y = Math.max(on(a, c), u < b[0] ? on(a, b) : on(b, c)); if (q >= 0 && q < W * 2 && y > layers[k][q]) layers[k][q] = y;
        }
      }
    }
  }
}
// Windows with someone still at work, kept clear of whatever stands in front.
for (const t of towers) {
  const x0 = col(t.u0) / 2, x1 = col(t.u1) / 2; if (t.k === 2 && t.h < 120) continue;
  for (let x = Math.ceil(x0) + 0.5; x < x1 - 0.8; x += 1.7) for (let h = 24; h < t.h - 8; h += 9) {
    if (rnd(x + t.cx, h + t.cz) > 0.05 + 0.2 * rnd(t.cz, t.h)) continue;
    let hidden = false; for (let k = 0; k < t.k; k++) if (layers[k][Math.min(W * 2 - 1, Math.max(0, Math.round(x * 2)))] > h) hidden = true;
    if (!hidden && x > 0 && x < W) lights[t.k].push(`M${x.toFixed(1)} ${(H - h * UP).toFixed(1)}h.8`);
  }
  if (t.h > 235 && t.k < 2) beacons.push([(x0 + x1) / 2, H - t.h * UP]);
}
let peak = 0; for (let c = 0; c < W * 2; c++) if (layers[1][c] > layers[1][peak]) peak = c;
beacons.push([peak / 2, H - layers[1][peak] * UP]);
const path = (a: Float32Array) => { let d = `M0 ${H}`, last = -1; for (let c = 0; c < W * 2; c++) { const y = Math.round((H - a[c] * UP) * 2) / 2; if (y !== last) { d += `H${c / 2}V${y}`; last = y; } } return d + `H${W}V${H}Z`; };
const fill = ["#0a1217", "#101c23", "#182a32"];
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${[2, 1, 0].map((k) => `<path fill="${fill[k]}" d="${path(layers[k])}"/><path stroke="${k === 2 ? "#a98a5e" : "#ffcf8a"}" stroke-width=".9" opacity="${[0.75, 0.8, 0.5][k]}" d="${lights[k].join("")}"/>`).join("")}<g fill="#ff5c4d">${beacons.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${(y - 0.6).toFixed(1)}" r="1"/>`).join("")}</g></svg>`;
writeFileSync("public/assets/film/dubai-night.svg", svg);
console.log({ kb: Math.round(svg.length / 1024), towers: towers.length, lights: lights.map((l) => l.length), tallest: Math.max(...layers[1]) });
