// Where the city's traffic can go: each tile's streets, flyover decks and rail
// lines as 3D paths, built in the worker beside the tile's geometry. Pure
// TypeScript (no Three.js), shared by the worker, the page and the tests.
import { groundAt, type GroundGrid } from "./ground";
import { netDeckRuns, type BridgeNetIndex } from "./bridges";
import type { DecodedTile } from "./tileformat";

/** Lane types: 0..2 a street (minor, medium, major), then the rail kinds. */
export const LANE_METRO = 10;
export const LANE_RAIL = 11;
/** Height of an elevated metro's track above the ground (the viaduct's deck). */
export const METRO_DECK = 8.5;

const STEP = 10;
/** Below this clearance a deck is a solid ramp: the street under it is part of the ramp. */
const RAMP_SOLID = 4.5;

export interface Lane {
  type: number;
  /** Half the road's width (lanes keep to their side of it). */
  hw: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
}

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
 * The tile's lanes. Streets at grade follow the ground; flyovers come from the
 * city's bridge network with the same deck heights the decks are drawn with.
 * Where a street runs inside a ramp's solid part it stops, so cars there take
 * the ramp instead of driving through it. `minor` adds the side streets.
 */
export function buildLanes(tile: DecodedTile, ground: GroundGrid | null, net: BridgeNetIndex | null, minor: boolean): Lane[] {
  const lanes: Lane[] = [];
  const push = (type: number, hw: number, xz: number[], ys: number[]) => {
    const n = xz.length >> 1;
    if (n < 2) return;
    const x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      x[i] = xz[i * 2];
      z[i] = xz[i * 2 + 1];
      y[i] = ys[i];
    }
    lanes.push({ type, hw, x, y, z });
  };

  // Ramp samples (deck low enough to be solid), hashed for the street cut.
  const runs = net ? netDeckRuns(net, tile, ground, 8) : [];
  const cell = 12;
  const ramp = new Map<number, number[]>();
  const key = (cx: number, cz: number) => (cx + 8192) * 16384 + (cz + 8192);
  for (const run of runs) {
    const n = run.s.length >> 1;
    for (let i = 0; i < n; i++) {
      if (run.lift[i] < 0.3 || run.lift[i] > RAMP_SOLID) continue;
      const j = Math.min(n - 1, i + 1), h = Math.max(0, i - 1);
      const dx = run.s[j * 2] - run.s[h * 2], dz = run.s[j * 2 + 1] - run.s[h * 2 + 1];
      const l = Math.hypot(dx, dz) || 1;
      const k = key(Math.floor(run.s[i * 2] / cell), Math.floor(run.s[i * 2 + 1] / cell));
      (ramp.get(k) ?? ramp.set(k, []).get(k)!).push(run.s[i * 2], run.s[i * 2 + 1], dx / l, dz / l, run.hw[i]);
    }
    if (run.s.length >= 4) push(net!.net.kind[run.li], run.hw[0] - 0.6, run.s, run.y);
  }
  const inRamp = (x: number, z: number, dx: number, dz: number, hw: number) => {
    if (!ramp.size) return false;
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const list = ramp.get(key(cx + a, cz + b));
        if (!list) continue;
        for (let i = 0; i < list.length; i += 5) {
          if (Math.abs(dx * list[i + 2] + dz * list[i + 3]) < 0.8) continue;
          const ox = x - list[i], oz = z - list[i + 1];
          // Across the deck, and not far along it.
          const across = Math.abs(ox * list[i + 3] - oz * list[i + 2]);
          const along = Math.abs(ox * list[i + 2] + oz * list[i + 3]);
          if (across < list[i + 4] + hw * 0.5 && along < 6) return true;
        }
      }
    }
    return false;
  };

  for (const road of tile.roads) {
    if (road.deck === 7) continue;
    if (road.deck > 0 && net) continue; // drawn (and driven) from the network
    if (road.kind === 0 && !minor) continue;
    const s = resample(road.points, STEP);
    const n = s.length >> 1;
    const hw = road.width * 0.5;
    let xz: number[] = [], ys: number[] = [];
    for (let i = 0; i < n; i++) {
      const x = s[i * 2], z = s[i * 2 + 1];
      const j = Math.min(n - 1, i + 1), h = Math.max(0, i - 1);
      const dx = s[j * 2] - s[h * 2], dz = s[j * 2 + 1] - s[h * 2 + 1];
      const l = Math.hypot(dx, dz) || 1;
      if (inRamp(x, z, dx / l, dz / l, hw)) {
        push(road.kind, hw, xz, ys);
        xz = [];
        ys = [];
        continue;
      }
      xz.push(x, z);
      ys.push(groundAt(ground, x, z));
    }
    push(road.kind, hw, xz, ys);
  }

  for (const rail of tile.rails) {
    const pts = rail.points;
    const m = pts.length >> 1;
    if (m < 2) continue;
    // The viaduct is drawn flat between its own vertices: follow it, not the ground.
    const vy: number[] = [];
    for (let i = 0; i < m; i++) vy.push(groundAt(ground, pts[i * 2], pts[i * 2 + 1]) + (rail.kind === 1 ? METRO_DECK : 0));
    const xz: number[] = [pts[0], pts[1]], ys: number[] = [vy[0]];
    for (let i = 0; i + 1 < m; i++) {
      const dx = pts[i * 2 + 2] - pts[i * 2], dz = pts[i * 2 + 3] - pts[i * 2 + 1];
      const k = Math.max(1, Math.ceil(Math.hypot(dx, dz) / STEP));
      for (let q = 1; q <= k; q++) {
        const t = q / k;
        const x = pts[i * 2] + dx * t, z = pts[i * 2 + 1] + dz * t;
        xz.push(x, z);
        ys.push(rail.kind === 1 ? vy[i] + (vy[i + 1] - vy[i]) * t : groundAt(ground, x, z));
      }
    }
    push(rail.kind === 1 ? LANE_METRO : LANE_RAIL, rail.width * 0.5, xz, ys);
  }
  return lanes;
}

/** Packs lanes for the trip from the worker: per lane [type, hw, n, x, y, z * n]. */
export function packLanes(lanes: Lane[]): Float32Array | undefined {
  if (!lanes.length) return undefined;
  let size = 0;
  for (const l of lanes) size += 3 + l.x.length * 3;
  const out = new Float32Array(size);
  let o = 0;
  for (const l of lanes) {
    out[o++] = l.type;
    out[o++] = l.hw;
    out[o++] = l.x.length;
    for (let i = 0; i < l.x.length; i++) {
      out[o++] = l.x[i];
      out[o++] = l.y[i];
      out[o++] = l.z[i];
    }
  }
  return out;
}

export function unpackLanes(buf: Float32Array): Lane[] {
  const lanes: Lane[] = [];
  let o = 0;
  while (o + 3 <= buf.length) {
    const type = buf[o++], hw = buf[o++], n = buf[o++];
    const x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      x[i] = buf[o++];
      y[i] = buf[o++];
      z[i] = buf[o++];
    }
    lanes.push({ type, hw, x, y, z });
  }
  return lanes;
}
