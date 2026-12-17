// Re-places the Blender landmarks in an already built city, clears the
// OpenStreetMap footprints under them and re-plans the glider's thermals,
// without fetching the map data again.
// Usage: node --import tsx scripts/clear-landmarks.ts dubai
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SPECS, planFlight, planObstacles, pointInFlatRing, type FlightBuilding } from "./build-cities";
import { decodeRle, decodeTile, encodeTile } from "../src/sky/tileformat";

const id = process.argv[2] ?? "dubai";
const spec = SPECS.find((s) => s.id === id);
if (!spec) throw new Error(`Unknown city ${id}`);
const dir = join("public/assets/sky", id);
const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf8"));

// The map's own centre: the bounds it was built from may since have changed.
const [s, w, n, e] = spec.bounds;
const [lat0, lon0] = (index.origin as [number, number] | undefined) ?? [(s + n) / 2, (w + e) / 2];
const kx = Math.cos((lat0 * Math.PI) / 180) * 111320;
const kz = 110540;

const clear: { x: number; z: number; r: number; maxH?: number }[] = [];
const lower: { x: number; z: number; r: number; h: number }[] = [];
for (const lm of spec.landmarks) {
  const x = Math.round((lm.lon - lon0) * kx);
  const z = Math.round(-(lm.lat - lat0) * kz);
  const half0 = index.half as [number, number];
  if (Math.abs(x) > half0[0] - lm.radius || Math.abs(z) > half0[1] - lm.radius) continue; // not on this map yet
  const entry = index.landmarks.find((l: { name: string }) => l.name === lm.name);
  if (entry) Object.assign(entry, { x, z, radius: lm.radius, height: lm.height, kind: lm.kind, color: lm.color, yaw: lm.yaw, depth: lm.depth });
  else index.landmarks.push({ name: lm.name, x, z, height: lm.height, radius: lm.radius, kind: lm.kind, color: lm.color, yaw: lm.yaw, depth: lm.depth });
  if (lm.clearFootprint !== false) clear.push({ x, z, r: lm.clearRadius ?? lm.radius * 0.85, maxH: lm.clearMaxHeight });
  for (const [la, lo, r] of lm.clearAlso ?? []) clear.push({ x: Math.round((lo - lon0) * kx), z: Math.round(-(la - lat0) * kz), r });
  for (const [la, lo, r, h] of lm.lowerAlso ?? []) lower.push({ x: Math.round((lo - lon0) * kx), z: Math.round(-(la - lat0) * kz), r, h });
}

const allBuildings: FlightBuilding[] = index.landmarks.map((l: { x: number; z: number; radius: number; height: number }) => ({
  h: l.height,
  x0: l.x - l.radius,
  z0: l.z - l.radius,
  x1: l.x + l.radius,
  z1: l.z + l.radius,
}));
const water: number[][] = [];
const islands: number[][] = [];
let removed = 0;
let lowered = 0;
for (const f of readdirSync(dir)) {
  if (!/^t_-?\d+_-?\d+\.bin$/.test(f)) continue;
  const buf = readFileSync(join(dir, f));
  const tile = decodeTile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const before = lowered;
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
    const low = lower.find((c) => Math.hypot(cx - c.x, cz - c.z) < c.r);
    if (low && b.height > low.h) {
      b.height = low.h;
      lowered++;
    }
    return !clear.some((c) => b.height <= (c.maxH ?? Infinity) && Math.hypot(cx - c.x, cz - c.z) < c.r);
  });
  for (const b of keep) allBuildings.push({ h: b.height, x0: b.bbox[0], z0: b.bbox[1], x1: b.bbox[2], z1: b.bbox[3] });
  for (const wr of tile.water) water.push(Array.from(wr));
  for (const ir of tile.islands) islands.push(Array.from(ir));
  if (keep.length === tile.buildings.length && lowered === before) continue;
  removed += tile.buildings.length - keep.length;
  const arr = (a: Float32Array) => Array.from(a);
  const out = encodeTile({
    tx: tile.tx,
    tz: tile.tz,
    flags: tile.flags,
    buildings: keep.map((b) => ({ height: b.height, style: b.style, roofType: b.roofType, tint: b.tint, ring: arr(b.ring) })),
    roads: tile.roads.map((r) => ({ width: r.width, kind: r.kind, deck: r.deck, points: arr(r.points) })),
    rails: tile.rails.map((r) => ({ width: r.width, kind: r.kind, points: arr(r.points) })),
    water: tile.water.map(arr),
    islands: tile.islands.map(arr),
    green: tile.green.map(arr),
    sand: tile.sand.map(arr),
  });
  writeFileSync(join(dir, f), out);
}

const half = index.half as [number, number];
const sea = index.sea ? { ...index.sea, mask: decodeRle(index.sea.rle, index.sea.cols * index.sea.rows) } : null;
const isWater = (x: number, z: number) => {
  if (sea) {
    const c = Math.floor((x + half[0]) / sea.cell);
    const r = Math.floor((z + half[1]) / sea.cell);
    if (c >= 0 && r >= 0 && c < sea.cols && r < sea.rows && sea.mask[r * sea.cols + c]) return true;
  }
  return water.some((w) => pointInFlatRing(x, z, w)) && !islands.some((w) => pointInFlatRing(x, z, w));
};
const [sx, sz, heading] = index.spawn as [number, number, number];
const { thermals, legs } = planFlight(spec, half, sx, sz, heading, allBuildings, isWater, index.tallest);
index.thermals = thermals;
index.legs = legs;
index.obstacles = planObstacles(allBuildings);
writeFileSync(join(dir, "index.json"), JSON.stringify(index));
console.log(`${id}: landmarks placed, ${removed} footprints cleared, ${lowered} lowered, ${thermals.length} thermals over ${legs.length} legs`);
