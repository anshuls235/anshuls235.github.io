// Bakes the game's map for each city: map.webp, a flat radar-style picture of the
// whole playable area (water, parks, roads by size, built-up blocks), and
// map.json with the picture's extent, the city's outline and district names.
// The corner map and the full map both draw from these two small files.
//
// The outline is traced from the tiles themselves: build-cities cut every road
// and building to the city's own boundary, so where the streets stop is the edge.
//
// Needs the Vite dev server running on DEV_URL (default http://127.0.0.1:5179/).
// Usage: node scripts/build-minimap.mjs dubai delhi bengaluru
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const DEV_URL = process.env.DEV_URL ?? "http://127.0.0.1:5179/";
const MAX_PX = Number(process.env.MAP_PX ?? 2048);
const CELL = 100; // metres per cell when tracing the outline
const MARGIN = 1500; // the game ends a flight this far past the map's half-size
const cities = process.argv.slice(2);
if (!cities.length) throw new Error("Name at least one city: dubai delhi bengaluru");
const areas = JSON.parse(readFileSync("scripts/minimap-areas.json", "utf8"));

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const page = await browser.newPage();
await page.goto(DEV_URL);

for (const id of cities) {
  const index = JSON.parse(readFileSync(`public/assets/sky/${id}/index.json`, "utf8"));
  const [hx, hz] = index.half;
  const ex = hx + MARGIN;
  const ez = hz + MARGIN;
  const mpp = Math.max((2 * ex) / MAX_PX, (2 * ez) / MAX_PX);
  const w = Math.round((2 * ex) / mpp);
  const h = Math.round((2 * ez) / mpp);
  const cols = Math.ceil((2 * ex) / CELL);
  const rows = Math.ceil((2 * ez) / CELL);

  const out = await page.evaluate(
    async ({ id, ex, ez, mpp, w, h, cols, rows, CELL }) => {
      const fmt = await import("/src/sky/tileformat.ts");
      const index = await (await fetch(`/assets/sky/${id}/index.json`)).json();
      const canvas = new OffscreenCanvas(w, h);
      const g = canvas.getContext("2d");
      const X = (x) => (x + ex) / mpp;
      const Z = (z) => (z + ez) / mpp;
      const occ = new Uint8Array(cols * rows);
      const mark = (x, z) => {
        const c = Math.floor((x + ex) / CELL);
        const r = Math.floor((z + ez) / CELL);
        if (c >= 0 && r >= 0 && c < cols && r < rows) occ[r * cols + c] = 1;
      };
      const poly = (ring, close = true) => {
        g.moveTo(X(ring[0]), Z(ring[1]));
        for (let i = 2; i < ring.length; i += 2) g.lineTo(X(ring[i]), Z(ring[i + 1]));
        if (close) g.closePath();
      };
      // Land, then the sea from the city's sea mask.
      g.fillStyle = "#16222a";
      g.fillRect(0, 0, w, h);
      const SEA = "#0e3446";
      if (index.sea) {
        const { cell, cols: sc, rows: sr, rle } = index.sea;
        const mask = fmt.decodeRle(rle, sc * sr);
        g.fillStyle = SEA;
        for (let r = 0; r < sr; r++) {
          for (let c = 0; c < sc; c++) {
            if (!mask[r * sc + c]) continue;
            let e = c;
            while (e + 1 < sc && mask[r * sc + e + 1]) e++;
            const x0 = -index.half[0] + c * cell;
            const z0 = -index.half[1] + r * cell;
            g.fillRect(X(x0) - 0.3, Z(z0) - 0.3, ((e - c + 1) * cell) / mpp + 0.6, cell / mpp + 0.6);
            c = e;
          }
        }
        // Past the mask's own edge the open sea carries on where the mask ends in sea.
      }
      const tiles = [];
      for (const key of index.tiles) {
        const [tx, tz] = key.split(",").map(Number);
        const res = await fetch(`/assets/sky/${id}/t_${tx}_${tz}.bin`);
        if (res.ok) tiles.push(fmt.decodeTile(await res.arrayBuffer(), index.tileSize));
      }
      const layer = (fill, pick) => {
        g.fillStyle = fill;
        // One path per tile: a single city-wide path makes the canvas crawl.
        for (const t of tiles) {
          g.beginPath();
          for (const ring of pick(t)) poly(ring);
          g.fill("evenodd");
        }
      };
      layer("#3a3a2c", (t) => t.sand);
      layer("#1c3a2b", (t) => t.green);
      layer(SEA, (t) => t.water);
      layer("#16222a", (t) => t.islands);
      // Built-up blocks: footprints in a lighter slate, so dense districts read as grey.
      g.fillStyle = "#2b3a42";
      for (const t of tiles) {
        g.beginPath();
        for (const b of t.buildings) {
          poly(b.ring);
          mark(b.ring[0], b.ring[1]);
        }
        g.fill();
      }
      const px = 1 / mpp; // pixels per metre
      const roads = (kind, colour, width) => {
        g.strokeStyle = colour;
        g.lineWidth = Math.max(width * px, kind === 2 ? 2.2 : kind === 1 ? 1.2 : 0.7);
        g.lineCap = "round";
        g.lineJoin = "round";
        for (const t of tiles) {
          g.beginPath();
          for (const r of t.roads) {
            if (r.kind !== kind) continue;
            poly(r.points, false);
            for (let i = 0; i < r.points.length; i += 2) mark(r.points[i], r.points[i + 1]);
          }
          g.stroke();
        }
      };
      roads(0, "#2f414a", 6);
      roads(1, "#56707a", 10);
      roads(2, "#a9c2c6", 18);
      g.strokeStyle = "#6f6390";
      g.lineWidth = 1.2;
      for (const t of tiles) {
        g.beginPath();
        for (const r of t.rails) poly(r.points, false);
        g.stroke();
      }
      const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.8 });
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = "";
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      let o = "";
      for (let i = 0; i < occ.length; i += 0x8000) o += String.fromCharCode(...occ.subarray(i, i + 0x8000));
      return { image: btoa(s), occ: btoa(o) };
    },
    { id, ex, ez, mpp, w, h, cols, rows, CELL },
  );

  const occ = Uint8Array.from(Buffer.from(out.occ, "base64"));
  const border = traceOutline(occ, cols, rows).map((ring) => ring.flatMap(([c, r]) => [Math.round(c * CELL - ex), Math.round(r * CELL - ez)]));

  const [lat0, lon0] = index.origin;
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111320;
  const named = (areas[id] ?? [])
    .map(([name, lat, lon]) => ({ name, x: Math.round((lon - lon0) * kx), z: Math.round(-(lat - lat0) * 110540) }))
    .filter((a) => border.some((ring) => inside(a.x, a.z, ring)));

  writeFileSync(`public/assets/sky/${id}/map.webp`, Buffer.from(out.image, "base64"));
  writeFileSync(`public/assets/sky/${id}/map.json`, JSON.stringify({ extent: [-ex, -ez, ex, ez], size: [w, h], border, areas: named }));
  console.log(`${id}: map.webp ${w}x${h} (${(Buffer.from(out.image, "base64").length / 1024).toFixed(0)} KB), outline ${border.map((r) => r.length / 2).join("+")} points, ${named.length}/${(areas[id] ?? []).length} areas inside`);
}
await browser.close();

function inside(x, z, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const zi = ring[i + 1], zj = ring[j + 1];
    if (zi > z !== zj > z && x < ((ring[j] - ring[i]) * (z - zi)) / (zj - zi) + ring[i]) hit = !hit;
  }
  return hit;
}

/**
 * The city's outline from occupied cells: close the gaps between built-up patches
 * (dilate, then erode), fill the holes, keep the big pieces, trace their edges
 * with marching squares and simplify.
 */
function traceOutline(occ, cols, rows) {
  const R = 6; // 600 m: villages and fields between them join up
  // Distance (in cells) to the nearest set cell, by a two-pass 3-4 chamfer: round
  // like a disc, so a diagonal coast closes smooth instead of in square steps.
  const distance = (set) => {
    const INF = 1e9;
    const d = new Float32Array(set.length);
    for (let i = 0; i < set.length; i++) d[i] = set[i] ? 0 : INF;
    const at = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? INF : d[r * cols + c]);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (!d[i]) continue;
        d[i] = Math.min(d[i], at(c - 1, r) + 1, at(c, r - 1) + 1, at(c - 1, r - 1) + 1.4142, at(c + 1, r - 1) + 1.4142);
      }
    }
    for (let r = rows - 1; r >= 0; r--) {
      for (let c = cols - 1; c >= 0; c--) {
        const i = r * cols + c;
        if (!d[i]) continue;
        d[i] = Math.min(d[i], at(c + 1, r) + 1, at(c, r + 1) + 1, at(c + 1, r + 1) + 1.4142, at(c - 1, r + 1) + 1.4142);
      }
    }
    return d;
  };
  const near = distance(occ);
  const grown = near.map((v) => (v <= R ? 1 : 0));
  const gaps = distance(grown.map((v) => (v ? 0 : 1)));
  const closed = new Uint8Array(occ.length);
  for (let i = 0; i < closed.length; i++) closed[i] = grown[i] && gaps[i] > R ? 1 : 0;
  // Fill holes: anything not reachable from the border through empty cells is inside.
  const outside = new Uint8Array(closed.length);
  const stack = [];
  const push = (c, r) => {
    if (c < 0 || r < 0 || c >= cols || r >= rows) return;
    const i = r * cols + c;
    if (outside[i] || closed[i]) return;
    outside[i] = 1;
    stack.push(i);
  };
  for (let c = 0; c < cols; c++) { push(c, 0); push(c, rows - 1); }
  for (let r = 0; r < rows; r++) { push(0, r); push(cols - 1, r); }
  while (stack.length) {
    const i = stack.pop();
    const c = i % cols, r = (i / cols) | 0;
    push(c + 1, r); push(c - 1, r); push(c, r + 1); push(c, r - 1);
  }
  const solid = outside.map((v) => (v ? 0 : 1));
  // Components; keep those over 3% of the largest (Dubai's islands and the Palm stay).
  const label = new Int32Array(solid.length).fill(-1);
  const sizes = [];
  for (let i = 0; i < solid.length; i++) {
    if (!solid[i] || label[i] >= 0) continue;
    const id = sizes.length;
    let n = 0;
    const st = [i];
    label[i] = id;
    while (st.length) {
      const j = st.pop();
      n++;
      const c = j % cols, r = (j / cols) | 0;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cc = c + dc, rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
        const k = rr * cols + cc;
        if (solid[k] && label[k] < 0) { label[k] = id; st.push(k); }
      }
    }
    sizes.push(n);
  }
  const biggest = Math.max(...sizes);
  const rings = [];
  sizes.forEach((n, id) => {
    if (n < biggest * 0.03) return;
    const ring = contour((c, r) => c >= 0 && r >= 0 && c < cols && r < rows && label[r * cols + c] === id);
    if (ring.length >= 4) rings.push(simplify(chaikin(chaikin(ring)), 0.6));
  });
  return rings;
}

/** One closed outline (in cell units, on cell corners) around the cells where `on` is true. */
function contour(on) {
  // Find a start: the top-left cell of the region.
  let start = null;
  for (let r = -1; !start && r < 4000; r++) for (let c = -1; c < 4000; c++) if (on(c, r)) { start = [c, r]; break; }
  if (!start) return [];
  // Walk the boundary edges keeping the region on the right (square tracing on corners).
  const [sc, sr] = start;
  let x = sc, y = sr, dx = 1, dy = 0; // along the top edge of the start cell, eastward
  const pts = [[x, y]];
  for (let guard = 0; guard < 1e6; guard++) {
    // At corner (x, y) heading (dx, dy): cells ahead-left and ahead-right decide the turn.
    const cell = (cx, cy) => on(cx, cy);
    // Cells around corner (x, y): TL (x-1,y-1) TR (x,y-1) BL (x-1,y) BR (x,y)
    let aL, aR;
    if (dx === 1) { aL = cell(x, y - 1); aR = cell(x, y); }
    else if (dx === -1) { aL = cell(x - 1, y); aR = cell(x - 1, y - 1); }
    else if (dy === 1) { aL = cell(x, y); aR = cell(x - 1, y); }
    else { aL = cell(x - 1, y - 1); aR = cell(x, y - 1); }
    if (aL) { [dx, dy] = [dy, -dx]; } // turn left
    else if (!aR) { [dx, dy] = [-dy, dx]; } // turn right
    x += dx; y += dy;
    const last = pts[pts.length - 1];
    const prev = pts[pts.length - 2];
    if (prev && (prev[0] - last[0]) * (y - last[1]) === (prev[1] - last[1]) * (x - last[0])) pts[pts.length - 1] = [x, y];
    else pts.push([x, y]);
    if (x === sc && y === sr) break;
  }
  if (pts.length > 1 && pts[pts.length - 1][0] === sc && pts[pts.length - 1][1] === sr) pts.pop();
  return pts;
}

/** Ramer–Douglas–Peucker on a closed ring. */
function simplify(pts, tol) {
  const rdp = (a, b) => {
    let best = -1, idx = -1;
    const [x0, y0] = pts[a], [x1, y1] = pts[b % pts.length];
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i];
      const d = Math.abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / len;
      if (d > best) { best = d; idx = i; }
    }
    if (best > tol) return [...rdp(a, idx), ...rdp(idx, b).slice(1)];
    return [a, b];
  };
  const half = Math.floor(pts.length / 2);
  const keep = [...rdp(0, half), ...rdp(half, pts.length).slice(1)];
  keep.pop();
  return keep.map((i) => pts[i % pts.length]);
}

/** One round of corner cutting on a closed ring: soft corners, same shape. */
function chaikin(pts) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    out.push([x0 * 0.75 + x1 * 0.25, y0 * 0.75 + y1 * 0.25], [x0 * 0.25 + x1 * 0.75, y0 * 0.25 + y1 * 0.75]);
  }
  return out;
}
