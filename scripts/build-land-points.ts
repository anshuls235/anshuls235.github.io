// Precomputes the journey scene's landmass as a lattice of points (Natural Earth
// 1:50m land, public domain). The WebGL journey draws them as instanced dots.
// Output: public/assets/gl/land.bin, Int16 pairs of (lon, lat) × 100.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { feature } from "topojson-client";
import { geoContains } from "d3-geo";
import type { Topology } from "topojson-specification";

const BOUNDS = { lon: [36, 94], lat: [0, 42] } as const;
const STEP = 0.36;
const topo = JSON.parse(readFileSync("node_modules/world-atlas/land-50m.json", "utf8")) as Topology;
const land = feature(topo, topo.objects.land);
const out: number[] = [];
for (let lat = BOUNDS.lat[0]; lat <= BOUNDS.lat[1]; lat += STEP)
  for (let lon = BOUNDS.lon[0]; lon <= BOUNDS.lon[1]; lon += STEP * 1.0)
    if (geoContains(land, [lon, lat])) out.push(Math.round(lon * 100), Math.round(lat * 100));
mkdirSync("public/assets/gl", { recursive: true });
writeFileSync("public/assets/gl/land.bin", Buffer.from(new Int16Array(out).buffer));
console.log(`${out.length / 2} land points`);
