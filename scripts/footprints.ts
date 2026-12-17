// Saves real building outlines from the city tiles for the Blender builders, so a
// hand-built landmark stands on exactly the outline the map data has (the tile
// copy is cleared once the landmark takes its place, so the outline is kept here).
// usage: node --import tsx scripts/footprints.ts <city> <name> <lat> <lon> [radius m: every outline whose centroid is within it]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { decodeTile } from "../src/sky/tileformat";

const [city, name, la, lo, rr] = process.argv.slice(2);
const dir = `public/assets/sky/${city}`;
const idx = JSON.parse(readFileSync(`${dir}/index.json`, "utf8"));
const [lat0, lon0] = idx.origin as [number, number];
const T = idx.tileSize as number;
const kx = Math.cos((lat0 * Math.PI) / 180) * 111320, kz = 110540;
const px = (+lo - lon0) * kx, pz = -(+la - lat0) * kz;
const R = rr ? +rr : 0;
const inside = (x: number, z: number, r: Float32Array) => {
  let c = false;
  for (let i = 0, j = r.length / 2 - 1; i < r.length / 2; j = i++) {
    const xi = r[2 * i], zi = r[2 * i + 1], xj = r[2 * j], zj = r[2 * j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
const found: { ring: Float32Array; h: number; cx: number; cz: number; d: number }[] = [];
const span = Math.max(R, 60);
for (let tx = Math.floor((px - span) / T); tx <= Math.floor((px + span) / T); tx++)
  for (let tz = Math.floor((pz - span) / T); tz <= Math.floor((pz + span) / T); tz++) {
    const f = `${dir}/t_${tx}_${tz}.bin`;
    if (!existsSync(f)) continue;
    const b = readFileSync(f);
    const t = decodeTile(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), T);
    for (const bd of t.buildings) {
      const r = bd.ring, n = r.length / 2;
      let A = 0, cx = 0, cz = 0;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; const c = r[2 * i] * r[2 * j + 1] - r[2 * j] * r[2 * i + 1]; A += c; cx += (r[2 * i] + r[2 * j]) * c; cz += (r[2 * i + 1] + r[2 * j + 1]) * c; }
      A /= 2; if (Math.abs(A) < 1) continue; cx /= 6 * A; cz /= 6 * A;
      const d = Math.hypot(cx - px, cz - pz);
      if (R ? d <= R : inside(px, pz, r) || d < 25) found.push({ ring: r, h: bd.height, cx, cz, d });
    }
  }
if (!found.length) { console.error("no outline there"); process.exit(1); }
found.sort((a, b) => a.d - b.d);
const pick = R ? found : [found[0]];
// One shared centre: the single outline's centroid, or the given point for a group.
const ox = R ? px : pick[0].cx, oz = R ? pz : pick[0].cz;
const file = `scripts/blender/${city}-footprints.json`;
const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
all[name] = {
  lat: +(lat0 - oz / kz).toFixed(6), lon: +(lon0 + ox / kx).toFixed(6),
  outlines: pick.map((p) => ({ h: p.h, ring: Array.from({ length: p.ring.length / 2 }, (_, i) => [+(p.ring[2 * i] - ox).toFixed(2), +(p.ring[2 * i + 1] - oz).toFixed(2)]) })),
};
writeFileSync(file, JSON.stringify(all, null, 1) + "\n");
console.log(name, all[name].lat, all[name].lon, pick.length, "outline(s)", pick.slice(0, 6).map((p) => `${p.h}m`).join(" "));
