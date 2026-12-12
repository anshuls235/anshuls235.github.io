// Fetches OpenStreetMap extracts from Overpass API into tmp/osm/cells, listed in
// tmp/osm/<city>.cells.json, plus the city's boundary in tmp/osm/<city>-boundary.json
// for scripts/build-cities.ts. Data © OpenStreetMap contributors, ODbL.
// Usage: node --import tsx scripts/fetch-osm.ts [dubai|bengaluru|delhi]
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

interface CityBounds {
  id: "dubai" | "bengaluru" | "delhi";
  bounds: [number, number, number, number]; // [s, w, n, e]
  /** A point inside the city: the city's own boundary is the admin area holding it. */
  centre: [number, number];
}

// The whole city, cut later to the city's own boundary (build-cities.ts).
// Dubai: the built-up city from Jebel Ali to Deira and Mirdif, not the inland desert.
const CITIES: CityBounds[] = [
  { id: "dubai", bounds: [24.96, 54.98, 25.31, 55.44], centre: [25.2048, 55.2708] },
  { id: "bengaluru", bounds: [12.82, 77.45, 13.15, 77.8], centre: [12.9716, 77.5946] },
  { id: "delhi", bounds: [28.4, 76.83, 28.89, 77.35], centre: [28.6139, 77.209] },
];

/** About 3.3 km cells, so a dense cell still answers inside Overpass's time limit. */
function gridFor(b: CityBounds["bounds"]) {
  const lat = (b[0] + b[2]) / 2;
  const w = (b[3] - b[1]) * Math.cos((lat * Math.PI) / 180) * 111.32;
  const h = (b[2] - b[0]) * 110.54;
  return Math.max(5, Math.ceil(Math.max(w, h) / 3.3));
}

const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
  "https://z.overpass-api.de/api/interpreter",
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function queryOverpass(ql: string, label: string): Promise<{ elements: Record<string, unknown>[] }> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 9; attempt++) {
    const url = ENDPOINTS[attempt % ENDPOINTS.length];
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "anshuls235-portfolio-city-builder/1.0",
        },
        body: `data=${encodeURIComponent(ql)}`,
        signal: AbortSignal.timeout(45_000),
      });
      if (res.status === 429 || res.status >= 500) {
        const wait = 2000 * (attempt + 1);
        console.log(`  [${label}] ${res.status} from ${new URL(url).host}, retrying in ${wait / 1000}s…`);
        await sleep(wait);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as { elements: Record<string, unknown>[] };
    } catch (err) {
      lastErr = err;
      const wait = 2000 * (attempt + 1);
      console.log(`  [${label}] error (${err instanceof Error ? err.message : err}), retrying in ${wait / 1000}s…`);
      await sleep(wait);
    }
  }
  throw lastErr;
}

function tileQuery(s: number, w: number, n: number, e: number): string {
  const b = `${s.toFixed(5)},${w.toFixed(5)},${n.toFixed(5)},${e.toFixed(5)}`;
  return `[out:json][timeout:35];
(
  way["building"](${b});
  relation["building"](${b});
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|residential|unclassified)$"](${b});
  way["railway"~"^(rail|subway|light_rail|monorail)$"](${b});
  way["natural"~"^(water|coastline|beach|sand|wood|scrub|grassland)$"](${b});
  relation["natural"="water"](${b});
  way["waterway"="riverbank"](${b});
  relation["waterway"="riverbank"](${b});
  way["leisure"~"^(park|garden|golf_course|pitch|nature_reserve|stadium)$"](${b});
  relation["leisure"~"^(park|garden|golf_course|nature_reserve)$"](${b});
  way["landuse"~"^(forest|grass|meadow|recreation_ground|park|greenfield|cemetery)$"](${b});
  relation["landuse"~"^(forest|grass|meadow|recreation_ground|park)$"](${b});
);
out tags geom;`;
}

/** Building parts carry the real heights of many towers whose outline has none. */
function partsQuery(s: number, w: number, n: number, e: number): string {
  const b = `${s.toFixed(5)},${w.toFixed(5)},${n.toFixed(5)},${e.toFixed(5)}`;
  return `[out:json][timeout:35];
(
  way["building:part"](${b});
  relation["building:part"](${b});
);
out tags geom;`;
}

/** Every administrative area (state, emirate, city) holding the city centre, with its outline. */
async function fetchBoundary(spec: CityBounds, outDir: string) {
  const outPath = join(outDir, `${spec.id}-boundary.json`);
  if (existsSync(outPath) && !process.argv.includes("--force")) return;
  const [lat, lon] = spec.centre;
  const ql = `[out:json][timeout:90];
is_in(${lat},${lon})->.a;
rel(pivot.a)["boundary"="administrative"]["admin_level"~"^[4-9]$"];
out tags geom;`;
  const data = await queryOverpass(ql, `${spec.id} boundary`);
  writeFileSync(outPath, JSON.stringify(data));
  console.log(`${spec.id}: ${data.elements.length} boundaries around the centre`);
}

async function fetchCity(spec: CityBounds, outDir: string, parts = false) {
  // The cells are the extract: one combined file of a whole city is too big for one string.
  const outPath = join(outDir, `${spec.id}${parts ? "-parts" : ""}.cells.json`);
  const g = gridFor(spec.bounds);
  if (existsSync(outPath) && !process.argv.includes("--force")) {
    const m = JSON.parse(readFileSync(outPath, "utf8")) as { bounds: number[] };
    if (m.bounds.join() === spec.bounds.join()) {
      console.log(`${spec.id}: already fetched (${outPath})`);
      return;
    }
  }
  const cellDir = join(outDir, "cells");
  mkdirSync(cellDir, { recursive: true });

  const [s, w, n, e] = spec.bounds;
  const dLat = (n - s) / g;
  const dLon = (e - w) / g;

  const jobs: { r: number; c: number; cs: number; cw: number; cn: number; ce: number }[] = [];
  for (let r = 0; r < g; r++) {
    for (let c = 0; c < g; c++) {
      jobs.push({
        r,
        c,
        cs: s + r * dLat,
        cn: s + (r + 1) * dLat,
        cw: w + c * dLon,
        ce: w + (c + 1) * dLon,
      });
    }
  }

  console.log(`Fetching ${spec.id}${parts ? " building parts" : ""} (${g}×${g} = ${jobs.length} cells)…`);
  const cells: string[] = [];
  let total = 0;

  // Two cells at a time, kept on disk: a whole city is too big to hold as one JSON string.
  for (let i = 0; i < jobs.length; i += 2) {
    const batch = jobs.slice(i, i + 2);
    await Promise.all(
      batch.map(async (j) => {
        // The bounds are in the name, so cells from an older map area are never reused.
        const name = `${spec.id}${parts ? "-parts" : ""}_${spec.bounds.join("_")}_${g}_${j.r}_${j.c}.json`;
        const cellPath = join(cellDir, name);
        const label = `${spec.id} [${j.r + 1}/${g},${j.c + 1}/${g}]`;
        cells[j.r * g + j.c] = join("cells", name);
        if (existsSync(cellPath)) {
          console.log(`  [${label}] cached`);
          return;
        }
        const data = await queryOverpass((parts ? partsQuery : tileQuery)(j.cs, j.cw, j.cn, j.ce), label);
        writeFileSync(cellPath, JSON.stringify(data));
        total += data.elements.length;
        console.log(`  [${label}] fetched +${data.elements.length}`);
      }),
    );
    await sleep(600);
  }

  writeFileSync(outPath, JSON.stringify({ bounds: spec.bounds, grid: g, cells }));
  console.log(`${spec.id}: ${cells.length} cells listed in ${outPath} (${total} elements fetched this run)`);
}

const outDir = "tmp/osm";
mkdirSync(outDir, { recursive: true });
const wanted = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const list = wanted.length ? CITIES.filter((c) => wanted.includes(c.id)) : CITIES;
for (const spec of list) {
  await fetchBoundary(spec, outDir);
  await fetchCity(spec, outDir);
  await fetchCity(spec, outDir, true);
}
