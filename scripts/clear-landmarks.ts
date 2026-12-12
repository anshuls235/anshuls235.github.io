// Re-places the Blender landmarks in an already built city and clears the
// OpenStreetMap footprints under them, without fetching the map data again.
// Usage: node --import tsx scripts/clear-landmarks.ts dubai
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SPECS } from "./build-cities";
import { decodeTile, encodeTile } from "../src/sky/tileformat";

const id = process.argv[2] ?? "dubai";
const spec = SPECS.find((s) => s.id === id);
if (!spec) throw new Error(`Unknown city ${id}`);
const dir = join("public/assets/sky", id);
const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf8"));

const [s, w, n, e] = spec.bounds;
const lat0 = (s + n) / 2;
const lon0 = (w + e) / 2;
const kx = Math.cos((lat0 * Math.PI) / 180) * 111320;
const kz = 110540;

const clear: { x: number; z: number; r: number }[] = [];
for (const lm of spec.landmarks) {
  const x = Math.round((lm.lon - lon0) * kx);
  const z = Math.round(-(lm.lat - lat0) * kz);
  const entry = index.landmarks.find((l: { name: string }) => l.name === lm.name);
  if (entry) Object.assign(entry, { x, z, radius: lm.radius });
  if (lm.clearFootprint !== false) clear.push({ x, z, r: lm.clearRadius ?? lm.radius * 0.85 });
}
writeFileSync(join(dir, "index.json"), JSON.stringify(index));

let removed = 0;
for (const f of readdirSync(dir)) {
  if (!/^t_-?\d+_-?\d+\.bin$/.test(f)) continue;
  const buf = readFileSync(join(dir, f));
  const tile = decodeTile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const keep = tile.buildings.filter((b) => {
    let cx = 0;
    let cz = 0;
    const k = b.ring.length / 2;
    for (let i = 0; i < k; i++) {
      cx += b.ring[2 * i];
      cz += b.ring[2 * i + 1];
    }
    cx /= k;
    cz /= k;
    return !clear.some((c) => Math.hypot(cx - c.x, cz - c.z) < c.r);
  });
  if (keep.length === tile.buildings.length) continue;
  removed += tile.buildings.length - keep.length;
  const arr = (a: Float32Array) => Array.from(a);
  const out = encodeTile({
    tx: tile.tx,
    tz: tile.tz,
    flags: tile.flags,
    buildings: keep.map((b) => ({ height: b.height, style: b.style, roofType: b.roofType, tint: b.tint, ring: arr(b.ring) })),
    roads: tile.roads.map((r) => ({ width: r.width, kind: r.kind, points: arr(r.points) })),
    rails: tile.rails.map((r) => ({ width: r.width, kind: r.kind, points: arr(r.points) })),
    water: tile.water.map(arr),
    islands: tile.islands.map(arr),
    green: tile.green.map(arr),
    sand: tile.sand.map(arr),
  });
  writeFileSync(join(dir, f), out);
}
console.log(`${id}: landmarks placed, ${removed} footprints cleared under them`);
