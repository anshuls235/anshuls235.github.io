// Road bridges as real 3D decks: a slab with parapets and piers that stands over
// the water or the street below, ramping down to meet the road at its free ends.
// Tiles built with OSM bridge tags place a deck on every bridge way at its layer;
// older tiles fall back to the spans where a road crosses water in the map data.
import { groundAt, type GroundGrid } from "./ground";
import { TILE_ROADS_TAGGED, type CityId, type DecodedTile, type TileRoad } from "./tileformat";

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

/** Deck height above the ground for a bridge on an OSM layer, or for an untagged water crossing. */
export function deckHeight(level: number, kind: number): number {
  if (level > 0) return 8.5 + 6 * (Math.min(6, level) - 1);
  return kind === 2 ? 9.5 : kind === 1 ? 8 : 6;
}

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

/** Builds the deck, parapets, piers and lane marks of every piece, plus its lamps. */
const ZERO4 = [0, 0, 0, 0];
const ONE4 = [1, 1, 1, 1];

export function buildBridges(
  tile: DecodedTile,
  cityId: CityId,
  lod: number,
  tileSize: number,
  wet: (x: number, z: number) => boolean,
  ground: GroundGrid | null,
): BridgeBuffers | null {
  const pieces = bridgePieces(tile, tileSize, wet, lod);
  if (!pieces.length) return null;
  const pal = PALETTE[cityId];
  const pos: number[] = [];
  const col: number[] = [];
  const lamps: number[] = [];
  // Night glow per vertex: 0 on concrete, up to 1 on the lamp-lit road surface.
  const glow: number[] = [];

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
    const base = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      let sum = 0, cnt = 0;
      for (let j = i; j >= 0 && dist[i] - dist[j] <= 40; j--) { sum += g[j]; cnt++; }
      for (let j = i + 1; j < n && dist[j] - dist[i] <= 40; j++) { sum += g[j]; cnt++; }
      base[i] = sum / cnt;
    }
    const ramp = Math.max(6, Math.min(pc.ramp, L * 0.45));
    const y = new Array<number>(n);
    const lift = new Array<number>(n);
    const rail = new Array<number>(n);
    const wall = 0.95;
    for (let i = 0; i < n; i++) {
      let f = 1;
      if (pc.freeStart) f = Math.min(f, smooth(dist[i] / ramp));
      if (pc.freeEnd) f = Math.min(f, smooth((L - dist[i]) / ramp));
      // A free end lands flush on the road: on the ground itself, parapets dropping low.
      lift[i] = 0.08 + (pc.height - 0.08) * f;
      y[i] = g[i] + (base[i] - g[i]) * f + lift[i];
      rail[i] = wall * (0.3 + 0.7 * Math.min(1, f * 4));
    }
    // Mitred sideways normals at each point, so bends close without gaps.
    const nx = new Array<number>(n), nz = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      let ax = 0, az = 0;
      if (i > 0) { const dx = s[i * 2] - s[i * 2 - 2], dz = s[i * 2 + 1] - s[i * 2 - 1], l = Math.hypot(dx, dz) || 1; ax += -dz / l; az += dx / l; }
      if (i < n - 1) { const dx = s[i * 2 + 2] - s[i * 2], dz = s[i * 2 + 3] - s[i * 2 + 1], l = Math.hypot(dx, dz) || 1; ax += -dz / l; az += dx / l; }
      const l = Math.hypot(ax, az) || 1;
      nx[i] = ax / l;
      nz[i] = az / l;
    }
    const hw = pc.halfW + 0.6;
    const thick = pc.kind === 2 ? 1.5 : 1.15;
    const inset = 0.4;
    const full = lod === 0;
    const P = (i: number, side: number, off: number, dy: number) => [s[i * 2] + nx[i] * off * side, y[i] + (dy === wall ? rail[i] : dy), s[i * 2 + 1] + nz[i] * off * side];
    // Pools of lamplight along the deck, brightest under each lamp (lamps sit at spacing/2 + k*spacing).
    const spacing = pc.kind === 2 ? 30 : 36;
    const pool = (i: number) => 0.35 + 0.65 * (0.5 + 0.5 * Math.cos((2 * Math.PI * (dist[i] - spacing * 0.5)) / spacing));
    for (let i = 0; i < n - 1; i++) {
      const j = i + 1;
      const up = [0, 1, 0], down = [0, -1, 0];
      // Road surface between the parapets.
      const gI = pool(i), gJ = pool(j);
      quad(P(i, 1, hw - inset, 0), P(i, -1, hw - inset, 0), P(j, -1, hw - inset, 0), P(j, 1, hw - inset, 0), up, ASPHALT, [gI, gI, gJ, gJ]);
      if (lod === 2) {
        for (const side of [1, -1]) quad(P(i, side, hw, -thick), P(j, side, hw, -thick), P(j, side, hw, wall), P(i, side, hw, wall), [nx[i] * side, 0, nz[i] * side], pal.side);
        continue;
      }
      // Underside.
      quad(P(i, 1, hw, -thick), P(j, 1, hw, -thick), P(j, -1, hw, -thick), P(i, -1, hw, -thick), down, pal.under);
      for (const side of [1, -1]) {
        const out = [nx[i] * side, 0, nz[i] * side];
        const inn = [-out[0], 0, -out[2]];
        // Outer face of the slab and parapet in one.
        quad(P(i, side, hw, -thick), P(j, side, hw, -thick), P(j, side, hw, wall), P(i, side, hw, wall), out, pal.side);
        // Parapet top and its inner face.
        quad(P(i, side, hw, wall), P(j, side, hw, wall), P(j, side, hw - inset, wall), P(i, side, hw - inset, wall), up, pal.top);
        if (full) quad(P(i, side, hw - inset, wall), P(j, side, hw - inset, wall), P(j, side, hw - inset, 0), P(i, side, hw - inset, 0), inn, pal.side);
      }
    }
    // Closed ends where the deck stops in the air at a joint, so no slab shows hollow.
    for (const [i, k, free] of [[0, 1, pc.freeStart], [n - 1, n - 2, pc.freeEnd]] as const) {
      if (free) continue;
      const ox = s[i * 2] - s[k * 2], oz = s[i * 2 + 1] - s[k * 2 + 1];
      quad(P(i, 1, hw, -thick), P(i, -1, hw, -thick), P(i, -1, hw, wall), P(i, 1, hw, wall), [ox, 0, oz], pal.side);
    }

    // Piers every ~34 m wherever the deck stands clear, down to the ground or the water bed.
    const pierStep = 34;
    for (let d = pierStep * 0.5; d < L; d += pierStep) {
      let i = 0;
      while (i < n - 2 && dist[i + 1] < d) i++;
      const t = (d - dist[i]) / Math.max(1e-6, dist[i + 1] - dist[i]);
      const h = lift[i] + (lift[i + 1] - lift[i]) * t;
      if (h < 3.2) continue;
      const cx = s[i * 2] + (s[i * 2 + 2] - s[i * 2]) * t;
      const cz = s[i * 2 + 1] + (s[i * 2 + 3] - s[i * 2 + 1]) * t;
      const top = y[i] + (y[i + 1] - y[i]) * t - thick;
      const bottom = Math.min(groundAt(ground, cx, cz), top - h) - 1.5;
      const ax = nx[i], az = nz[i];
      const lx = az, lz = -ax; // along the road
      const across = Math.max(2.4, pc.halfW * 1.1);
      const along = pc.kind === 2 ? 1.6 : 1.2;
      const c = (sa: number, sb: number, yy: number) => [cx + ax * across * sa + lx * along * sb, yy, cz + az * across * sa + lz * along * sb];
      quad(c(1, -1, bottom), c(1, 1, bottom), c(1, 1, top), c(1, -1, top), [ax, 0, az], pal.pier);
      quad(c(-1, -1, bottom), c(-1, 1, bottom), c(-1, 1, top), c(-1, -1, top), [-ax, 0, -az], pal.pier);
      quad(c(-1, 1, bottom), c(1, 1, bottom), c(1, 1, top), c(-1, 1, top), [lx, 0, lz], pal.pier);
      quad(c(-1, -1, bottom), c(1, -1, bottom), c(1, -1, top), c(-1, -1, top), [-lx, 0, -lz], pal.pier);
    }

    // Lane marks on the near decks of main roads.
    if (full && pc.kind === 2) {
      for (let d = 4; d + 6 < L; d += 15) {
        let i = 0;
        while (i < n - 2 && dist[i + 1] < d) i++;
        const t0 = (d - dist[i]) / Math.max(1e-6, dist[i + 1] - dist[i]);
        const t1 = Math.min(1, (d + 6 - dist[i]) / Math.max(1e-6, dist[i + 1] - dist[i]));
        const at = (t: number, side: number) => [
          s[i * 2] + (s[i * 2 + 2] - s[i * 2]) * t + nx[i] * 0.18 * side,
          y[i] + (y[i + 1] - y[i]) * t + 0.05,
          s[i * 2 + 1] + (s[i * 2 + 3] - s[i * 2 + 1]) * t + nz[i] * 0.18 * side,
        ];
        quad(at(t0, 1), at(t0, -1), at(t1, -1), at(t1, 1), [0, 1, 0], DASH, ONE4);
      }
    }

    // Lamps on both parapets, raised to the deck.
    if (lod < 2) {
      for (let d = spacing * 0.5; d < L; d += spacing) {
        let i = 0;
        while (i < n - 2 && dist[i + 1] < d) i++;
        const t = (d - dist[i]) / Math.max(1e-6, dist[i + 1] - dist[i]);
        const cx = s[i * 2] + (s[i * 2 + 2] - s[i * 2]) * t;
        const cz = s[i * 2 + 1] + (s[i * 2 + 3] - s[i * 2 + 1]) * t;
        const top = y[i] + (y[i + 1] - y[i]) * t;
        for (const side of pc.kind > 0 ? [1, -1] : [1]) {
          const x = cx + nx[i] * hw * side, z = cz + nz[i] * hw * side;
          lamps.push(x, z, pc.kind, Math.max(0, top - groundAt(ground, x, z) - 2));
        }
      }
    }
  }
  if (!pos.length) return null;
  return { pos: new Float32Array(pos), color: new Float32Array(col), glow: new Float32Array(glow), lamps };
}
