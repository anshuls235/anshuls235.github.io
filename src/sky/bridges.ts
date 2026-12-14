// Road bridges as real 3D decks: a slab with parapets and piers that stands over
// the water or the street below, ramping down to meet the road at its free ends.
// Tiles built with OSM bridge tags place a deck on every bridge way at its layer;
// older tiles fall back to the spans where a road crosses water in the map data.
import { groundAt, type GroundGrid } from "./ground";
import { TILE_ROADS_TAGGED, type CityId, type DecodedTile, type TileRoad } from "./tileformat";
import { bridgeRuns, decodeBridgeNet, deckHeight, type BridgeNet } from "./bridgenet";

export { deckHeight };

export interface BridgeBuffers {
  pos: Float32Array;
  color: Float32Array;
  /** Night glow per vertex, 0..1 (lamplight on the road surface). */
  glow: Float32Array;
  /** Lamps along the decks, packed [x, z, kind, lift] * N (lift: metres above a street lamp). */
  lamps: number[];
}

type Rgb = [number, number, number];
const lin = (h: number): Rgb => {
  const f = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return [f(((h >> 16) & 255) / 255), f(((h >> 8) & 255) / 255), f((h & 255) / 255)];
};
const PALETTE: Record<CityId, { side: Rgb; top: Rgb; under: Rgb; pier: Rgb }> = {
  dubai: { side: lin(0xd9d0bf), top: lin(0xeae4d7), under: lin(0x77716a), pier: lin(0xcbc2b1) },
  delhi: { side: lin(0xc0b6a6), top: lin(0xd2cdc2), under: lin(0x67635d), pier: lin(0xaea89c) },
  bengaluru: { side: lin(0xbdb3a2), top: lin(0xd0ccc3), under: lin(0x66635e), pier: lin(0xaaa69d) },
};
const ASPHALT: Rgb = lin(0x3b3d42);
const DASH: Rgb = lin(0xe6dfc8);

interface Piece {
  pts: number[];
  halfW: number;
  kind: number;
  height: number;
  freeStart: boolean;
  freeEnd: boolean;
  /** Length of the ramp at a free end. */
  ramp: number;
}

/** Points every `step` metres along a polyline, keeping its corners. */
function resample(p: ArrayLike<number>, step: number): number[] {
  const out: number[] = [p[0], p[1]];
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / step));
    for (let k = 1; k <= n; k++) out.push(p[i] + (dx * k) / n, p[i + 1] + (dz * k) / n);
  }
  return out;
}

/**
 * Which stretches of a tile's roads become decks. Tagged tiles: every bridge
 * way. Untagged tiles: each run over water, merged across small sandbars and
 * carried a little onto land at both ends so the deck lands on the road.
 */
export function bridgePieces(
  tile: DecodedTile,
  tileSize: number,
  wet: (x: number, z: number) => boolean,
  lod: number,
): Piece[] {
  const minX = tile.tx * tileSize, minZ = tile.tz * tileSize;
  const maxX = minX + tileSize, maxZ = minZ + tileSize;
  // A clipped end lies on the 8 m margin outside the tile: the bridge goes on in the next tile.
  const atEdge = (x: number, z: number) => x < minX + 1 || x > maxX - 1 || z < minZ + 1 || z > maxZ - 1;
  const pieces: Piece[] = [];
  const keep = (r: TileRoad) => lod < 2 || r.kind > 0;

  if (tile.flags & TILE_ROADS_TAGGED) {
    const decks = tile.roads.filter((r) => r.deck > 0 && r.deck < 7 && keep(r) && r.points.length >= 4);
    const ends: number[] = [];
    for (const r of decks) {
      const p = r.points;
      ends.push(p[0], p[1], p[p.length - 2], p[p.length - 1]);
    }
    const joined = (x: number, z: number, self: number) => {
      if (atEdge(x, z)) return true;
      for (let i = 0; i < ends.length; i += 2) {
        if ((i >> 2) === self) continue;
        if (Math.abs(ends[i] - x) < 2.5 && Math.abs(ends[i + 1] - z) < 2.5) return true;
      }
      return false;
    };
    // Pieces that meet end to end form one bridge; a short one (a culvert over a
    // drain) stays nearly flush with the road, a long one stands at its layer.
    const lens = decks.map((r) => {
      let L = 0;
      for (let i = 0; i + 3 < r.points.length; i += 2) L += Math.hypot(r.points[i + 2] - r.points[i], r.points[i + 3] - r.points[i + 1]);
      return L;
    });
    const root = decks.map((_, i) => i);
    const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
    for (let a = 0; a < decks.length; a++) {
      for (let b = a + 1; b < decks.length; b++) {
        for (let i = 0; i < 4; i += 2) {
          for (let j = 0; j < 4; j += 2) {
            if (Math.abs(ends[a * 4 + i] - ends[b * 4 + j]) < 2.5 && Math.abs(ends[a * 4 + i + 1] - ends[b * 4 + j + 1]) < 2.5) root[find(a)] = find(b);
          }
        }
      }
    }
    const chain = new Map<number, number>();
    decks.forEach((r, i) => {
      const p = r.points;
      const cut = atEdge(p[0], p[1]) || atEdge(p[p.length - 2], p[p.length - 1]);
      // A chain cut by the tile edge goes on next door: count it as long.
      chain.set(find(i), cut ? Infinity : (chain.get(find(i)) ?? 0) + lens[i]);
    });
    decks.forEach((r, idx) => {
      const p = r.points;
      const span = chain.get(find(idx))!;
      const height = Math.max(0.6, Math.min(deckHeight(r.deck, r.kind), span * 0.07));
      pieces.push({
        pts: Array.from(p),
        halfW: r.width * 0.5,
        kind: r.kind,
        height,
        freeStart: !joined(p[0], p[1], idx),
        freeEnd: !joined(p[p.length - 2], p[p.length - 1], idx),
        ramp: height * 8,
      });
    });
    return pieces;
  }

  for (const r of tile.roads) {
    if (!keep(r) || r.points.length < 4 || r.deck === 7) continue;
    const s = resample(r.points, 3);
    const n = s.length >> 1;
    const w: boolean[] = new Array(n);
    for (let i = 0; i < n; i++) w[i] = wet(s[i * 2], s[i * 2 + 1]);
    // Runs over water, bridged across dry gaps under 15 m (sandbars, a pier, a mask step).
    const runs: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      if (!w[i]) continue;
      let j = i;
      while (j + 1 < n && w[j + 1]) j++;
      const last = runs[runs.length - 1];
      if (last && (i - last[1]) * 3 < 15) last[1] = j;
      else runs.push([i, j]);
      i = j;
    }
    const height = deckHeight(0, r.kind);
    const ext = Math.round((height * 5) / 3);
    runs.forEach(([a, b], k) => {
      if ((b - a) * 3 < 10) return;
      const lo = k > 0 ? runs[k - 1][1] + 1 : 0;
      const hi = k + 1 < runs.length ? runs[k + 1][0] - 1 : n - 1;
      const i0 = Math.max(lo, a - ext);
      const i1 = Math.min(hi, b + ext);
      const pts = s.slice(i0 * 2, i1 * 2 + 2);
      if (pts.length < 4) return;
      const x0 = pts[0], z0 = pts[1], x1 = pts[pts.length - 2], z1 = pts[pts.length - 1];
      pieces.push({
        pts,
        halfW: r.width * 0.5,
        kind: r.kind,
        height,
        // A road that ends over the water goes on as the next way of the same bridge.
        freeStart: !(i0 === 0 && (atEdge(x0, z0) || w[0])),
        freeEnd: !(i1 === n - 1 && (atEdge(x1, z1) || w[n - 1])),
        ramp: Math.max((a - i0) * 3, height * 3),
      });
    });
  }
  return pieces;
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

const ZERO4 = [0, 0, 0, 0];
const ONE4 = [1, 1, 1, 1];

/** One stretch of deck, point by point, ready to draw. */
interface Strip {
  /** Flat [x, z, ...]. */
  s: number[];
  /** Road surface height (world). */
  y: number[];
  /** Height of the road surface above the ground. */
  lift: number[];
  /** Half width to the outer face. */
  hw: number[];
  /** Distance along the whole bridge (so piers, lamps and marks line up across tiles). */
  dist: number[];
  /** Mitred sideways normals. */
  nx: number[];
  nz: number[];
  kind: number;
  capStart: boolean;
  capEnd: boolean;
}

/** Mitred sideways normals at each point of a flat [x, z] line, so bends close without gaps. */
function mitres(s: number[], prev?: [number, number], next?: [number, number]) {
  const n = s.length >> 1;
  const nx = new Array<number>(n), nz = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let ax = 0, az = 0;
    const back = i > 0 ? [s[i * 2 - 2], s[i * 2 - 1]] : prev;
    const fwd = i < n - 1 ? [s[i * 2 + 2], s[i * 2 + 3]] : next;
    if (back) { const dx = s[i * 2] - back[0], dz = s[i * 2 + 1] - back[1], l = Math.hypot(dx, dz) || 1; ax += -dz / l; az += dx / l; }
    if (fwd) { const dx = fwd[0] - s[i * 2], dz = fwd[1] - s[i * 2 + 1], l = Math.hypot(dx, dz) || 1; ax += -dz / l; az += dx / l; }
    const l = Math.hypot(ax, az) || 1;
    nx[i] = ax / l;
    nz[i] = az / l;
  }
  return { nx, nz };
}

/** Accumulates the triangles, colours, glow and lamps of a tile's decks. */
function stripBuilder(cityId: CityId, lod: number, ground: GroundGrid | null) {
  const pal = PALETTE[cityId];
  const pos: number[] = [];
  const col: number[] = [];
  const glow: number[] = [];
  const lamps: number[] = [];
  // One triangle pair, wound so its face points along `out`.
  const quad = (a: number[], b: number[], c: number[], d: number[], out: number[], c3: Rgb, gl: number[] = ZERO4) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const flip = nx * out[0] + ny * out[1] + nz * out[2] < 0;
    const tri = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
    const gi = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const v of tri) pos.push(v[0], v[1], v[2]);
    for (let k = 0; k < 6; k++) {
      col.push(c3[0], c3[1], c3[2]);
      glow.push(gl[gi[k]]);
    }
  };
  const wall = 0.95;
  const full = lod === 0;

  const emit = (st: Strip) => {
    const { s, y, lift, hw, dist, nx, nz } = st;
    const n = s.length >> 1;
    if (n < 2) return;
    const thick = st.kind === 2 ? 1.5 : 1.15;
    const inset = 0.4;
    // Parapets drop low where the deck lands on the road.
    const rail = lift.map((h) => wall * (0.3 + 0.7 * Math.min(1, h / 2)));
    const P = (i: number, side: number, off: number, dy: number) => [s[i * 2] + nx[i] * off * side, y[i] + (dy === wall ? rail[i] : dy), s[i * 2 + 1] + nz[i] * off * side];
    // Pools of lamplight along the deck, brightest under each lamp (lamps sit at spacing/2 + k*spacing).
    const spacing = st.kind === 2 ? 30 : 36;
    const pool = (i: number) => 0.35 + 0.65 * (0.5 + 0.5 * Math.cos((2 * Math.PI * (dist[i] - spacing * 0.5)) / spacing));
    const up = [0, 1, 0], down = [0, -1, 0];
    for (let i = 0; i < n - 1; i++) {
      const j = i + 1;
      if (Math.abs(dist[j] - dist[i]) < 1e-3) continue;
      const hi = hw[i], hj = hw[j];
      const W = (k: number, side: number, off: number, dy: number) => P(k, side, (k === i ? hi : hj) + off, dy);
      // Road surface between the parapets.
      const gI = pool(i), gJ = pool(j);
      quad(W(i, 1, -inset, 0), W(i, -1, -inset, 0), W(j, -1, -inset, 0), W(j, 1, -inset, 0), up, ASPHALT, [gI, gI, gJ, gJ]);
      if (lod === 2) {
        for (const side of [1, -1]) quad(W(i, side, 0, -thick), W(j, side, 0, -thick), W(j, side, 0, wall), W(i, side, 0, wall), [nx[i] * side, 0, nz[i] * side], pal.side);
        continue;
      }
      // Underside.
      quad(W(i, 1, 0, -thick), W(j, 1, 0, -thick), W(j, -1, 0, -thick), W(i, -1, 0, -thick), down, pal.under);
      for (const side of [1, -1]) {
        const out = [nx[i] * side, 0, nz[i] * side];
        const inn = [-out[0], 0, -out[2]];
        // Outer face of the slab and parapet in one.
        quad(W(i, side, 0, -thick), W(j, side, 0, -thick), W(j, side, 0, wall), W(i, side, 0, wall), out, pal.side);
        // Parapet top and its inner face.
        quad(W(i, side, 0, wall), W(j, side, 0, wall), W(j, side, -inset, wall), W(i, side, -inset, wall), up, pal.top);
        if (full) quad(W(i, side, -inset, wall), W(j, side, -inset, wall), W(j, side, -inset, 0), W(i, side, -inset, 0), inn, pal.side);
      }
    }
    // Closed ends where the deck stops at a joint, so no slab shows hollow.
    for (const [i, k, cap] of [[0, 1, st.capStart], [n - 1, n - 2, st.capEnd]] as const) {
      if (!cap) continue;
      const ox = s[i * 2] - s[k * 2], oz = s[i * 2 + 1] - s[k * 2 + 1];
      quad(P(i, 1, hw[i], -thick), P(i, -1, hw[i], -thick), P(i, -1, hw[i], wall), P(i, 1, hw[i], wall), [ox, 0, oz], pal.side);
    }

    const d0 = dist[0], d1 = dist[n - 1];
    // Every `step` metres of the whole bridge that falls in this strip: [segment, t].
    const along = (first: number, step: number, cb: (i: number, t: number, d: number) => void) => {
      let d = first + Math.max(0, Math.ceil((d0 - first) / step)) * step;
      let i = 0;
      for (; d < d1; d += step) {
        while (i < n - 2 && dist[i + 1] <= d) i++;
        const t = (d - dist[i]) / Math.max(1e-6, dist[i + 1] - dist[i]);
        cb(i, Math.max(0, Math.min(1, t)), d);
      }
    };
    const lerp = (a: number[], i: number, t: number) => a[i] + (a[i + 1] - a[i]) * t;

    // Piers every ~34 m wherever the deck stands clear, down to the ground or the water bed.
    along(17, 34, (i, t) => {
      const h = lerp(lift, i, t);
      if (h < 3.2) return;
      const px = s[i * 2] + (s[i * 2 + 2] - s[i * 2]) * t;
      const cz = s[i * 2 + 1] + (s[i * 2 + 3] - s[i * 2 + 1]) * t;
      const top = lerp(y, i, t) - thick;
      const bottom = Math.min(groundAt(ground, px, cz), top - h) - 1.5;
      const ax = nx[i], az = nz[i];
      const lx = az, lz = -ax; // along the road
      const across = Math.max(2.4, (lerp(hw, i, t) - 0.6) * 1.1);
      const alongW = st.kind === 2 ? 1.6 : 1.2;
      const c = (sa: number, sb: number, yy: number) => [px + ax * across * sa + lx * alongW * sb, yy, cz + az * across * sa + lz * alongW * sb];
      quad(c(1, -1, bottom), c(1, 1, bottom), c(1, 1, top), c(1, -1, top), [ax, 0, az], pal.pier);
      quad(c(-1, -1, bottom), c(-1, 1, bottom), c(-1, 1, top), c(-1, -1, top), [-ax, 0, -az], pal.pier);
      quad(c(-1, 1, bottom), c(1, 1, bottom), c(1, 1, top), c(-1, 1, top), [lx, 0, lz], pal.pier);
      quad(c(-1, -1, bottom), c(1, -1, bottom), c(1, -1, top), c(-1, -1, top), [-lx, 0, -lz], pal.pier);
    });

    // Lane marks on the near decks of main roads.
    if (full && st.kind === 2) {
      along(4, 15, (i, t0, d) => {
        const t1 = Math.min(1, (d + 6 - dist[i]) / Math.max(1e-6, dist[i + 1] - dist[i]));
        const at = (t: number, side: number) => [
          s[i * 2] + (s[i * 2 + 2] - s[i * 2]) * t + nx[i] * 0.18 * side,
          lerp(y, i, t) + 0.05,
          s[i * 2 + 1] + (s[i * 2 + 3] - s[i * 2 + 1]) * t + nz[i] * 0.18 * side,
        ];
        quad(at(t0, 1), at(t0, -1), at(t1, -1), at(t1, 1), [0, 1, 0], DASH, ONE4);
      });
    }

    // Lamps on both parapets, raised to the deck.
    if (lod < 2) {
      along(spacing * 0.5, spacing, (i, t) => {
        const cx = s[i * 2] + (s[i * 2 + 2] - s[i * 2]) * t;
        const cz = s[i * 2 + 1] + (s[i * 2 + 3] - s[i * 2 + 1]) * t;
        const top = lerp(y, i, t);
        const w = lerp(hw, i, t);
        for (const side of st.kind > 0 ? [1, -1] : [1]) {
          const x = cx + nx[i] * w * side, z = cz + nz[i] * w * side;
          lamps.push(x, z, st.kind, Math.max(0, top - groundAt(ground, x, z) - 2));
        }
      });
    }
  };
  const done = (): BridgeBuffers | null =>
    pos.length ? { pos: new Float32Array(pos), color: new Float32Array(col), glow: new Float32Array(glow), lamps } : null;
  return { emit, done };
}

/** Road surface height: the ground smoothed along the deck where it stands clear, the ground itself where it lands. */
const surface = (g: number, base: number, lift: number) => g + (base - g) * Math.min(1, lift / 2.5) + lift;

/** A tile's share of the city's bridge network (see bridgenet.ts), drawn from the shared heights. */
export interface BridgeNetIndex {
  net: BridgeNet;
  /** Per tile key "tx,tz": [line, first point, last point] * N. */
  runs: Map<string, number[]>;
  /** Distance of each stored point along its line. */
  dist: Float32Array;
}

export function indexBridgeNet(net: BridgeNet, runs: Map<string, number[]>): BridgeNetIndex {
  const dist = new Float32Array(net.x.length);
  for (let li = 0; li + 1 < net.start.length; li++) {
    for (let i = net.start[li] + 1; i < net.start[li + 1]; i++) dist[i] = dist[i - 1] + Math.hypot(net.x[i] - net.x[i - 1], net.z[i] - net.z[i - 1]);
  }
  return { net, runs, dist };
}

/** The city's bridge network from its bridges.bin, indexed by tile. */
export function loadBridgeNet(buffer: ArrayBuffer | null | undefined, tileSize: number): BridgeNetIndex | null {
  const net = buffer ? decodeBridgeNet(buffer) : null;
  return net ? indexBridgeNet(net, bridgeRuns(net, tileSize)) : null;
}

/** One tile's stretch of a network line, sampled every `step` metres, with its deck surface heights. */
export interface NetDeckRun {
  li: number;
  s: number[];
  y: number[];
  lift: number[];
  hw: number[];
  dist: number[];
  prev?: [number, number];
  next?: [number, number];
  capStart: boolean;
  capEnd: boolean;
}

/** The tile's runs of the bridge network, with the road surface height at every sample. */
export function netDeckRuns(idx: BridgeNetIndex, tile: DecodedTile, ground: GroundGrid | null, step: number): NetDeckRun[] {
  const list = idx.runs.get(tile.tx + "," + tile.tz);
  if (!list) return [];
  const { net, dist } = idx;
  const out: NetDeckRun[] = [];
  // A point `d` metres along line `li`, clamped to the line.
  const pointAt = (li: number, d: number): [number, number] => {
    const a = net.start[li], e = net.start[li + 1] - 1;
    if (d <= 0) return [net.x[a], net.z[a]];
    if (d >= dist[e]) return [net.x[e], net.z[e]];
    let lo = a, hi = e;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (dist[m] <= d) lo = m;
      else hi = m;
    }
    const t = (d - dist[lo]) / Math.max(1e-6, dist[hi] - dist[lo]);
    return [net.x[lo] + (net.x[hi] - net.x[lo]) * t, net.z[lo] + (net.z[hi] - net.z[lo]) * t];
  };
  for (let r = 0; r < list.length; r += 3) {
    const li = list[r], i0 = list[r + 1], i1 = list[r + 2];
    const a = net.start[li], e = net.start[li + 1] - 1;
    const s: number[] = [], lift: number[] = [], hw: number[] = [], dd: number[] = [];
    for (let i = i0; i < i1; i++) {
      const len = dist[i + 1] - dist[i];
      const k = Math.max(1, Math.ceil(len / step));
      for (let q = i === i0 ? 0 : 1; q <= k; q++) {
        const t = q / k;
        s.push(net.x[i] + (net.x[i + 1] - net.x[i]) * t, net.z[i] + (net.z[i + 1] - net.z[i]) * t);
        lift.push(Math.max(0.08, net.lift[i] + (net.lift[i + 1] - net.lift[i]) * t));
        hw.push(net.hw[i] + (net.hw[i + 1] - net.hw[i]) * t + 0.6);
        dd.push(dist[i] + len * t);
      }
    }
    if (s.length < 4) continue;
    const n = s.length >> 1;
    const y = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const g = groundAt(ground, s[i * 2], s[i * 2 + 1]);
      let base = g;
      if (ground && lift[i] > 0.01) {
        // The ground averaged over 40 m either way, sampled at fixed points so both tiles agree.
        let sum = 0;
        for (let q = -4; q <= 4; q++) {
          const [px, pz] = pointAt(li, dd[i] + q * 10);
          sum += groundAt(ground, px, pz);
        }
        base = sum / 9;
      }
      y[i] = surface(g, base, lift[i]);
    }
    out.push({
      li,
      s,
      y,
      lift,
      hw,
      dist: dd,
      prev: i0 > a ? [net.x[i0 - 1], net.z[i0 - 1]] : undefined,
      next: i1 < e ? [net.x[i1 + 1], net.z[i1 + 1]] : undefined,
      capStart: i0 === a && (net.caps[li] & 1) > 0,
      capEnd: i1 === e && (net.caps[li] & 2) > 0,
    });
  }
  return out;
}

function buildFromNet(idx: BridgeNetIndex, tile: DecodedTile, cityId: CityId, lod: number, ground: GroundGrid | null): BridgeBuffers | null {
  const runs = netDeckRuns(idx, tile, ground, lod === 0 ? 8 : 16);
  if (!runs.length) return null;
  const b = stripBuilder(cityId, lod, ground);
  for (const run of runs) {
    const { nx, nz } = mitres(run.s, run.prev, run.next);
    b.emit({ s: run.s, y: run.y, lift: run.lift, hw: run.hw, dist: run.dist, nx, nz, kind: idx.net.kind[run.li], capStart: run.capStart, capEnd: run.capEnd });
  }
  return b.done();
}

/** Builds the deck, parapets, piers and lane marks of a tile's bridges, plus their lamps. */
export function buildBridges(
  tile: DecodedTile,
  cityId: CityId,
  lod: number,
  tileSize: number,
  wet: (x: number, z: number) => boolean,
  ground: GroundGrid | null,
  net: BridgeNetIndex | null = null,
): BridgeBuffers | null {
  if (net && tile.flags & TILE_ROADS_TAGGED) return buildFromNet(net, tile, cityId, lod, ground);
  const pieces = bridgePieces(tile, tileSize, wet, lod);
  if (!pieces.length) return null;
  const b = stripBuilder(cityId, lod, ground);
  for (const pc of pieces) {
    const s = resample(pc.pts, lod === 0 ? 8 : 16);
    const n = s.length >> 1;
    if (n < 2) continue;
    const dist: number[] = [0];
    for (let i = 1; i < n; i++) dist.push(dist[i - 1] + Math.hypot(s[i * 2] - s[i * 2 - 2], s[i * 2 + 1] - s[i * 2 - 1]));
    const L = dist[n - 1];
    if (L < 4) continue;
    // Ground under the deck, averaged over 40 m either way so the slab runs smooth over the terrain.
    const g = new Array<number>(n);
    for (let i = 0; i < n; i++) g[i] = groundAt(ground, s[i * 2], s[i * 2 + 1]);
    const ramp = Math.max(6, Math.min(pc.ramp, L * 0.45));
    const y = new Array<number>(n);
    const lift = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      let sum = 0, cnt = 0;
      for (let j = i; j >= 0 && dist[i] - dist[j] <= 40; j--) { sum += g[j]; cnt++; }
      for (let j = i + 1; j < n && dist[j] - dist[i] <= 40; j++) { sum += g[j]; cnt++; }
      const base = sum / cnt;
      let f = 1;
      if (pc.freeStart) f = Math.min(f, smooth(dist[i] / ramp));
      if (pc.freeEnd) f = Math.min(f, smooth((L - dist[i]) / ramp));
      // A free end lands flush on the road: on the ground itself, parapets dropping low.
      lift[i] = 0.08 + (pc.height - 0.08) * f;
      y[i] = g[i] + (base - g[i]) * f + lift[i];
    }
    const { nx, nz } = mitres(s);
    b.emit({ s, y, lift, hw: new Array(n).fill(pc.halfW + 0.6), dist, nx, nz, kind: pc.kind, capStart: !pc.freeStart, capEnd: !pc.freeEnd });
  }
  return b.done();
}
