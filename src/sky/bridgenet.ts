// The city's road bridges as one network. The tiles cut every bridge at their
// edges, so a tile on its own cannot tell how high a flyover stands or where
// it comes down. This stitches the decks of the whole city back together,
// runs each free end down the road that leads onto it as an approach ramp,
// and gives every point one height, so a deck is the same on both sides of a
// tile edge and every end lands on its road.
//
//   build: stitchBridges(tiles) -> encodeBridgeNet -> bridges.bin (scripts/build-bridges.ts)
//   game:  decodeBridgeNet(bridges.bin) -> buildBridges draws each tile's share

/** Deck height above the ground for a bridge on an OSM layer, or for an untagged water crossing. */
export function deckHeight(level: number, kind: number): number {
  if (level > 0) return 8.5 + 6 * (Math.min(6, level) - 1);
  return kind === 2 ? 9.5 : kind === 1 ? 8 : 6;
}

/** Steepest climb of a deck or ramp (rise per metre). */
export const BRIDGE_GRADE = 0.075;
/** Spacing of the network's points in metres. */
export const BRIDGE_STEP = 8;

export interface BridgeNet {
  /** Per line: 0 minor, 1 medium, 2 major road. */
  kind: Uint8Array;
  /** Per line: bit 0 closes the start, bit 1 closes the end (where the deck runs into a junction). */
  caps: Uint8Array;
  /** Per line: index of its first point; one more entry closes the last line. */
  start: Uint32Array;
  x: Float32Array;
  z: Float32Array;
  /** Height of the road surface above the ground. */
  lift: Float32Array;
  /** Half width of the deck. */
  hw: Float32Array;
}

export interface BridgeTileIn {
  tx: number;
  tz: number;
  roads: { width: number; kind: number; deck: number; points: ArrayLike<number> }[];
  /** Railways (kind 0 at grade); a bridge over one needs headroom like one over a street. */
  rails?: { kind: number; points: ArrayLike<number> }[];
}

/** Cuts a polyline to a rectangle, returning the pieces inside it. */
export function clipLine(p: ArrayLike<number>, x0: number, z0: number, x1: number, z1: number): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  const inside = (x: number, z: number) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
  const flush = () => {
    if (cur.length >= 4) out.push(cur);
    cur = [];
  };
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
    // Liang-Barsky on the segment.
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dz = bz - az;
    const clipT = (q: number, r: number) => {
      if (q === 0) return r >= 0;
      const t = r / q;
      if (q < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
      return true;
    };
    if (!(clipT(-dx, ax - x0) && clipT(dx, x1 - ax) && clipT(-dz, az - z0) && clipT(dz, z1 - az))) {
      flush();
      continue;
    }
    const sx = ax + dx * t0, sz = az + dz * t0, ex = ax + dx * t1, ez = az + dz * t1;
    if (!cur.length) cur.push(sx, sz);
    else if (Math.abs(cur[cur.length - 2] - sx) > 1e-6 || Math.abs(cur[cur.length - 1] - sz) > 1e-6) {
      flush();
      cur.push(sx, sz);
    }
    cur.push(ex, ez);
    if (t1 < 1 || !inside(bx, bz)) flush();
  }
  flush();
  return out;
}

const polyLen = (p: ArrayLike<number>) => {
  let L = 0;
  for (let i = 0; i + 3 < p.length; i += 2) L += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
  return L;
};

/** Snaps points within `tol` metres to one node. */
class Nodes {
  x: number[] = [];
  z: number[] = [];
  private grid = new Map<string, number[]>();
  constructor(private tol: number) {}
  private key(cx: number, cz: number) {
    return cx + "," + cz;
  }
  find(x: number, z: number): number {
    const cs = this.tol * 2;
    const cx = Math.floor(x / cs), cz = Math.floor(z / cs);
    let best = -1, bd = this.tol;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const n of this.grid.get(this.key(cx + a, cz + b)) ?? []) {
          const d = Math.hypot(this.x[n] - x, this.z[n] - z);
          if (d <= bd) {
            bd = d;
            best = n;
          }
        }
    return best;
  }
  get(x: number, z: number): number {
    const f = this.find(x, z);
    if (f >= 0) return f;
    const n = this.x.length;
    this.x.push(x);
    this.z.push(z);
    const cs = this.tol * 2;
    const k = this.key(Math.floor(x / cs), Math.floor(z / cs));
    (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(n);
    return n;
  }
}

interface Edge {
  pts: number[];
  a: number;
  b: number;
  kind: number;
  hw: number;
  /** Height the edge stands at away from its ends (Infinity: no limit of its own). */
  target: number;
}

/** Unit direction leaving point `k` of a polyline toward step `s`, measured over about `reach` metres. */
function heading(p: ArrayLike<number>, k: number, s: number, reach = 15): [number, number] | null {
  const n = p.length >> 1;
  let j = k, L = 0;
  while (j + s >= 0 && j + s < n && L < reach) {
    L += Math.hypot(p[(j + s) * 2] - p[j * 2], p[(j + s) * 2 + 1] - p[j * 2 + 1]);
    j += s;
  }
  const dx = p[j * 2] - p[k * 2], dz = p[j * 2 + 1] - p[k * 2 + 1];
  const l = Math.hypot(dx, dz);
  return l < 0.5 ? null : [dx / l, dz / l];
}

/** Points every `step` metres along a polyline, keeping its corners; returns the segment each came from. */
function resampleSeg(p: number[], step: number): { pts: number[]; seg: number[] } {
  const pts = [p[0], p[1]];
  const seg: number[] = [];
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / step));
    for (let k = 1; k <= n; k++) {
      pts.push(p[i] + (dx * k) / n, p[i + 1] + (dz * k) / n);
      seg.push(i >> 1);
    }
  }
  return { pts, seg };
}

/**
 * Stitches the bridge decks of every tile into one network with approach ramps
 * and a height for each point.
 */
export function stitchBridges(tiles: BridgeTileIn[], tileSize: number): BridgeNet {
  const decks: { pts: number[]; kind: number; hw: number; layer: number }[] = [];
  const grade: { pts: number[]; hw: number }[] = [];
  const tracks: number[][] = [];
  for (const t of tiles) {
    const x0 = t.tx * tileSize, z0 = t.tz * tileSize;
    for (const r of t.rails ?? []) if (r.kind === 0) tracks.push(...clipLine(r.points, x0, z0, x0 + tileSize, z0 + tileSize));
    for (const r of t.roads) {
      if (r.deck === 7 || r.points.length < 4) continue;
      for (const pts of clipLine(r.points, x0, z0, x0 + tileSize, z0 + tileSize)) {
        if (r.deck > 0) decks.push({ pts, kind: r.kind, hw: r.width * 0.5, layer: r.deck });
        else grade.push({ pts, hw: r.width * 0.5 });
      }
    }
  }

  // ---- The decks, joined where their ends meet (the same OSM node, or the two sides of a tile edge).
  const nodes = new Nodes(2);
  const edges: Edge[] = [];
  for (const d of decks) {
    const n = d.pts.length;
    const a = nodes.get(d.pts[0], d.pts[1]);
    const b = nodes.get(d.pts[n - 2], d.pts[n - 1]);
    if (a === b && polyLen(d.pts) < 3) continue;
    edges.push({ pts: d.pts, a, b, kind: d.kind, hw: d.hw, target: deckHeight(d.layer, d.kind) });
  }
  const deckDeg = new Map<number, number>();
  for (const e of edges) {
    deckDeg.set(e.a, (deckDeg.get(e.a) ?? 0) + 1);
    deckDeg.set(e.b, (deckDeg.get(e.b) ?? 0) + 1);
  }

  // ---- Which bridges pass over a street, a railway or another deck. Those need
  // headroom, so their approach streets climb to meet them. The rest (a culvert
  // over a drain, a bridge over open water) rise from their own ends and stay
  // low where they are short.
  const comp = new Map<number, number>();
  const findC = (n: number): number => {
    let r = n;
    while (comp.has(r) && comp.get(r) !== r) r = comp.get(r)!;
    comp.set(n, r);
    return r;
  };
  for (const e of edges) {
    const ra = findC(e.a), rb = findC(e.b);
    comp.set(ra, ra);
    comp.set(rb, ra);
  }
  const SEG = 40;
  const segGrid = new Map<string, number[]>(); // [line set, line, vertex]
  const addSegs = (set: number, li: number, p: number[]) => {
    for (let k = 0; k + 3 < p.length; k += 2) {
      const ax = Math.floor(Math.min(p[k], p[k + 2]) / SEG), bx = Math.floor(Math.max(p[k], p[k + 2]) / SEG);
      const az = Math.floor(Math.min(p[k + 1], p[k + 3]) / SEG), bz = Math.floor(Math.max(p[k + 1], p[k + 3]) / SEG);
      for (let cx = ax; cx <= bx; cx++)
        for (let cz = az; cz <= bz; cz++) {
          const key = cx + "," + cz;
          (segGrid.get(key) ?? segGrid.set(key, []).get(key)!).push(set, li, k);
        }
    }
  };
  grade.forEach((g, i) => addSegs(0, i, g.pts));
  tracks.forEach((t, i) => addSegs(1, i, t));
  edges.forEach((e, i) => addSegs(2, i, e.pts));
  const lineOf = (set: number, li: number) => (set === 0 ? grade[li].pts : set === 1 ? tracks[li] : edges[li].pts);
  // Crossing point of two segments, as the fraction along the first, or -1.
  const cross = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number) => {
    const rX = bx - ax, rZ = bz - az, sX = dx - cx, sZ = dz - cz;
    const den = rX * sZ - rZ * sX;
    if (Math.abs(den) < 1e-9) return -1;
    const t = ((cx - ax) * sZ - (cz - az) * sX) / den;
    const u = ((cx - ax) * rZ - (cz - az) * rX) / den;
    return t > 0 && t < 1 && u > 0 && u < 1 ? t : -1;
  };
  const overSomething = new Set<number>();
  edges.forEach((e, ei) => {
    const p = e.pts;
    const ex0 = p[0], ez0 = p[1], ex1 = p[p.length - 2], ez1 = p[p.length - 1];
    for (let k = 0; k + 3 < p.length && !overSomething.has(findC(e.a)); k += 2) {
      const cx = Math.floor((p[k] + p[k + 2]) / 2 / SEG), cz = Math.floor((p[k + 1] + p[k + 3]) / 2 / SEG);
      const l = segGrid.get(cx + "," + cz);
      if (!l) continue;
      for (let i = 0; i < l.length; i += 3) {
        const set = l[i], li = l[i + 1], q = l[i + 2];
        if (set === 2 && li === ei) continue;
        const o = lineOf(set, li);
        const t = cross(p[k], p[k + 1], p[k + 2], p[k + 3], o[q], o[q + 1], o[q + 2], o[q + 3]);
        if (t < 0) continue;
        const x = p[k] + (p[k + 2] - p[k]) * t, z = p[k + 1] + (p[k + 3] - p[k + 1]) * t;
        // A street meeting the deck at its end, or a deck of the same bridge at a joint, is not under it.
        if (Math.hypot(x - ex0, z - ez0) < 4 || Math.hypot(x - ex1, z - ez1) < 4) continue;
        if (set === 2 && findC(edges[li].a) === findC(e.a) && edges[li].target === e.target) continue;
        overSomething.add(findC(e.a));
        break;
      }
    }
  });

  // ---- Street points, for finding the road that leads onto each free end.
  const cell = 8;
  const gk = (x: number, z: number) => Math.floor(x / cell) + "," + Math.floor(z / cell);
  const gIdx = new Map<string, number[]>(); // [road, vertex] pairs
  grade.forEach((g, ri) => {
    for (let k = 0; k < g.pts.length; k += 2) {
      const key = gk(g.pts[k], g.pts[k + 1]);
      (gIdx.get(key) ?? gIdx.set(key, []).get(key)!).push(ri, k >> 1);
    }
  });
  const near = (x: number, z: number, tol: number, cb: (ri: number, k: number) => void) => {
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const l = gIdx.get(cx + a + "," + (cz + b));
        if (!l) continue;
        for (let i = 0; i < l.length; i += 2) {
          const p = grade[l[i]].pts, k = l[i + 1];
          if (Math.hypot(p[k * 2] - x, p[k * 2 + 1] - z) <= tol) cb(l[i], k);
        }
      }
  };
  const freeNodes = [...deckDeg].filter(([, d]) => d === 1).map(([n]) => n);
  const isFreeDeckEnd = new Set(freeNodes);

  /**
   * Follows the street that carries on from a free deck end, for up to `R`
   * metres. Stops early at another deck's end (the street between two decks
   * then stays up as a link).
   */
  const approach = (node: number, dir: [number, number], R: number): { pts: number[]; to: number } | null => {
    const px = nodes.x[node], pz = nodes.z[node];
    let best: [number, number, number] | null = null, bd = 0.6;
    near(px, pz, 2.5, (ri, k) => {
      for (const s of [1, -1]) {
        const h = heading(grade[ri].pts, k, s);
        if (!h) continue;
        const dot = h[0] * dir[0] + h[1] * dir[1];
        if (dot > bd) {
          bd = dot;
          best = [ri, k, s];
        }
      }
    });
    if (!best) return null;
    let [ri, k, s] = best as [number, number, number];
    const out = [px, pz];
    let L = 0, guard = 0;
    let lx = dir[0], lz = dir[1];
    for (;;) {
      if (++guard > 4000) break;
      const p = grade[ri].pts, n = p.length >> 1;
      if (k + s < 0 || k + s >= n) {
        // End of this street: carry on along the best-aligned street from here.
        const ex = p[k * 2], ez = p[k * 2 + 1];
        let next: [number, number, number] | null = null, nd = 0.5;
        near(ex, ez, 2, (rj, kj) => {
          if (rj === ri) return;
          for (const sj of [1, -1]) {
            const h = heading(grade[rj].pts, kj, sj);
            if (!h) continue;
            const dot = h[0] * lx + h[1] * lz;
            if (dot > nd) {
              nd = dot;
              next = [rj, kj, sj];
            }
          }
        });
        if (!next) break;
        [ri, k, s] = next as [number, number, number];
        continue;
      }
      const ax = p[k * 2], az = p[k * 2 + 1], bx = p[(k + s) * 2], bz = p[(k + s) * 2 + 1];
      const seg = Math.hypot(bx - ax, bz - az);
      if (seg > 1e-3) {
        lx = (bx - ax) / seg;
        lz = (bz - az) / seg;
      }
      // Another deck's end on the way: the street links the two decks.
      const hit = nodes.find(bx, bz);
      if (hit >= 0 && hit !== node && deckDeg.has(hit)) {
        if (L + seg < R * 1.5) {
          out.push(nodes.x[hit], nodes.z[hit]);
          return { pts: out, to: hit };
        }
      }
      if (L + seg >= R) {
        const t = (R - L) / seg;
        out.push(ax + (bx - ax) * t, az + (bz - az) * t);
        L = R;
        break;
      }
      out.push(bx, bz);
      L += seg;
      k += s;
    }
    if (L < 5) return null;
    return { pts: out, to: -1 };
  };

  const linked = new Set<number>();
  const ramps: Edge[] = [];
  for (const node of freeNodes) {
    if (linked.has(node)) continue;
    const e = edges.find((ed) => ed.a === node || ed.b === node)!;
    if (!overSomething.has(findC(e.a))) continue;
    const atStart = e.a === node;
    const n = e.pts.length >> 1;
    // Outward: from inside the deck toward this end.
    const h = heading(e.pts, atStart ? 0 : n - 1, atStart ? 1 : -1);
    if (!h) continue;
    const dir: [number, number] = [-h[0], -h[1]];
    const R = e.target / BRIDGE_GRADE;
    const path = approach(node, dir, R);
    if (!path) continue;
    if (path.to >= 0) {
      if (isFreeDeckEnd.has(path.to)) linked.add(path.to);
      const other = edges.find((ed) => ed.a === path.to || ed.b === path.to)!;
      ramps.push({ pts: path.pts, a: node, b: path.to, kind: e.kind, hw: e.hw, target: Math.min(e.target, other.target) });
    } else {
      const n2 = path.pts.length;
      const b = nodes.get(path.pts[n2 - 2], path.pts[n2 - 1]);
      if (b === node) continue;
      ramps.push({ pts: path.pts, a: node, b, kind: e.kind, hw: e.hw, target: Infinity });
    }
    linked.add(node);
  }
  const all = edges.concat(ramps);

  // ---- Chains through every node where exactly two pieces meet.
  const deg = new Map<number, number[]>();
  all.forEach((e, i) => {
    (deg.get(e.a) ?? deg.set(e.a, []).get(e.a)!).push(i);
    (deg.get(e.b) ?? deg.set(e.b, []).get(e.b)!).push(i);
  });
  const used = new Uint8Array(all.length);
  interface Chain { pts: number[]; segT: number[]; segW: number[]; kind: number; a: number; b: number }
  const chains: Chain[] = [];
  // Points of an edge in the direction that leaves `from`, with its per-segment target and width.
  const oriented = (e: Edge, from: number) => {
    const p = e.a === from ? e.pts : reversePts(e.pts);
    return { p, to: e.a === from ? e.b : e.a };
  };
  for (let i = 0; i < all.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const e0 = all[i];
    // Grow forward from b, then backward from a.
    let pts = e0.pts.slice();
    let segT: number[] = new Array((pts.length >> 1) - 1).fill(e0.target);
    let segW: number[] = new Array((pts.length >> 1) - 1).fill(e0.hw);
    let kind = e0.kind;
    let a = e0.a, b = e0.b;
    for (const forward of [true, false]) {
      let end = forward ? b : a;
      for (;;) {
        const at = deg.get(end)!;
        if (at.length !== 2 || end === (forward ? a : b)) break;
        const j = used[at[0]] ? at[1] : at[0];
        if (used[j]) break;
        used[j] = 1;
        const ej = all[j];
        const { p, to } = oriented(ej, end);
        const nSeg = (p.length >> 1) - 1;
        kind = Math.max(kind, ej.kind);
        if (forward) {
          pts = pts.concat(p.slice(2));
          segT = segT.concat(new Array(nSeg).fill(ej.target));
          segW = segW.concat(new Array(nSeg).fill(ej.hw));
          b = to;
          end = to;
        } else {
          const rp = reversePts(p);
          pts = rp.slice(0, rp.length - 2).concat(pts);
          segT = new Array(nSeg).fill(ej.target).concat(segT);
          segW = new Array(nSeg).fill(ej.hw).concat(segW);
          a = to;
          end = to;
        }
      }
    }
    chains.push({ pts, segT, segW, kind, a, b });
  }

  // ---- Resample, then one height for every point: no higher than its deck's layer,
  // and no steeper than the grade from any lower point, down to the ground at free ends.
  const lines = chains.map((c) => {
    const r = resampleSeg(c.pts, BRIDGE_STEP);
    return { ...c, rp: r.pts, rs: r.seg };
  });
  const nodeVert = new Map<number, number>();
  let nv = 0;
  const vid: Int32Array[] = lines.map((l) => {
    const n = l.rp.length >> 1;
    const ids = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const node = i === 0 ? l.a : i === n - 1 ? l.b : -1;
      if (node >= 0) {
        if (!nodeVert.has(node)) nodeVert.set(node, nv++);
        ids[i] = nodeVert.get(node)!;
      } else ids[i] = nv++;
    }
    return ids;
  });
  const target = new Float64Array(nv).fill(Infinity);
  const adj: number[][] = Array.from({ length: nv }, () => []);
  lines.forEach((l, li) => {
    const ids = vid[li], n = ids.length;
    for (let i = 0; i < n - 1; i++) {
      const t = l.segT[l.rs[i]];
      target[ids[i]] = Math.min(target[ids[i]], t);
      target[ids[i + 1]] = Math.min(target[ids[i + 1]], t);
      const w = Math.hypot(l.rp[i * 2 + 2] - l.rp[i * 2], l.rp[i * 2 + 3] - l.rp[i * 2 + 1]);
      adj[ids[i]].push(ids[i + 1], w);
      adj[ids[i + 1]].push(ids[i], w);
    }
  });
  // A joint between layers stands at the higher one: take the max of the pieces meeting there.
  lines.forEach((l, li) => {
    const ids = vid[li], n = ids.length;
    for (let i = 1; i < n - 1; i++) {
      const t0 = l.segT[l.rs[i - 1]], t1 = l.segT[l.rs[i]];
      if (t0 !== t1) target[ids[i]] = Math.max(Math.min(t0, 99), Math.min(t1, 99));
    }
  });
  for (const [node, list] of deg) {
    const v = nodeVert.get(node);
    if (v === undefined) continue;
    if (list.length === 1) target[v] = 0;
    else {
      let m = 0;
      for (const ei of list) m = Math.max(m, Number.isFinite(all[ei].target) ? all[ei].target : 0);
      target[v] = m;
    }
  }
  for (let v = 0; v < nv; v++) if (!Number.isFinite(target[v])) target[v] = 99;
  const lift = dijkstra(target, adj, BRIDGE_GRADE);
  // Round off the knees where a ramp meets its level, pinned at the free ends.
  const free = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) if (target[v] === 0) free[v] = 1;
  const tmp = new Float64Array(nv);
  for (let pass = 0; pass < 6; pass++) {
    for (let v = 0; v < nv; v++) {
      if (free[v]) {
        tmp[v] = 0;
        continue;
      }
      const a = adj[v];
      let s = 0;
      for (let i = 0; i < a.length; i += 2) s += lift[a[i]];
      tmp[v] = a.length ? Math.min(target[v], 0.5 * lift[v] + (0.5 * s) / (a.length / 2)) : lift[v];
    }
    lift.set(tmp);
  }
  // The smoothing weighs near and far neighbours alike; hold the grade again after it.
  lift.set(dijkstra(lift, adj, BRIDGE_GRADE));

  // ---- Keep only the points the shape needs: the game fills in the rest.
  const keepIdx = lines.map((l, li) => {
    const ids = vid[li], n = ids.length;
    const X = (i: number) => l.rp[i * 2], Z = (i: number) => l.rp[i * 2 + 1], H = (i: number) => lift[ids[i]];
    const W = (i: number) => l.segW[l.rs[Math.min(i, n - 2)]];
    const keep = new Uint8Array(n);
    keep[0] = keep[n - 1] = 1;
    for (let i = 1; i < n - 1; i++) if (W(i) !== W(i - 1)) keep[i - 1] = keep[i] = 1;
    // Points on a tile edge stay, so each tile's share ends exactly there.
    const onEdge = (v: number) => Math.abs(v / tileSize - Math.round(v / tileSize)) * tileSize < 0.05;
    for (let i = 1; i < n - 1; i++) if (onEdge(X(i)) || onEdge(Z(i))) keep[i] = 1;
    const dp = (a: number, b: number) => {
      const dx = X(b) - X(a), dz = Z(b) - Z(a), L2 = dx * dx + dz * dz;
      let worst = 1, wi = -1;
      for (let i = a + 1; i < b; i++) {
        const t = L2 > 0 ? Math.max(0, Math.min(1, ((X(i) - X(a)) * dx + (Z(i) - Z(a)) * dz) / L2)) : 0;
        const off = Math.hypot(X(a) + dx * t - X(i), Z(a) + dz * t - Z(i)) / 0.25;
        const up = Math.abs(H(a) + (H(b) - H(a)) * t - H(i)) / 0.1;
        const e = Math.max(off, up);
        if (e > worst) {
          worst = e;
          wi = i;
        }
      }
      if (wi >= 0) {
        keep[wi] = 1;
        dp(a, wi);
        dp(wi, b);
      }
    };
    let a = 0;
    for (let i = 1; i < n; i++)
      if (keep[i]) {
        dp(a, i);
        a = i;
      }
    const out: number[] = [];
    for (let i = 0; i < n; i++) if (keep[i]) out.push(i);
    return out;
  });

  // ---- Pack.
  const total = keepIdx.reduce((s, k) => s + k.length, 0);
  const net: BridgeNet = {
    kind: new Uint8Array(lines.length),
    caps: new Uint8Array(lines.length),
    start: new Uint32Array(lines.length + 1),
    x: new Float32Array(total),
    z: new Float32Array(total),
    lift: new Float32Array(total),
    hw: new Float32Array(total),
  };
  let o = 0;
  lines.forEach((l, li) => {
    const ids = vid[li], n = ids.length, ks = keepIdx[li];
    net.kind[li] = l.kind;
    net.caps[li] = ((deg.get(l.a)!.length >= 3 ? 1 : 0) | (deg.get(l.b)!.length >= 3 ? 2 : 0)) & (l.a === l.b ? 0 : 3);
    net.start[li] = o;
    ks.forEach((i, k) => {
      net.x[o + k] = l.rp[i * 2];
      net.z[o + k] = l.rp[i * 2 + 1];
      net.lift[o + k] = Math.max(0, lift[ids[i]]);
      net.hw[o + k] = l.segW[l.rs[Math.min(i, n - 2)]];
    });
    o += ks.length;
  });
  net.start[lines.length] = o;
  return net;
}

function reversePts(p: number[]): number[] {
  const r: number[] = [];
  for (let i = p.length - 2; i >= 0; i -= 2) r.push(p[i], p[i + 1]);
  return r;
}

/** Lowest of each point's own target and every other point's target plus the grade over the way between. */
function dijkstra(start: Float64Array, adj: number[][], grade: number): Float64Array {
  const n = start.length;
  const d = Float64Array.from(start);
  // Binary heap of [value, vertex].
  const hv: number[] = [], hi: number[] = [];
  const push = (v: number, i: number) => {
    let k = hv.length;
    hv.push(v);
    hi.push(i);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (hv[p] <= hv[k]) break;
      [hv[p], hv[k]] = [hv[k], hv[p]];
      [hi[p], hi[k]] = [hi[k], hi[p]];
      k = p;
    }
  };
  const pop = () => {
    const v = hv[0], i = hi[0];
    const lv = hv.pop()!, li = hi.pop()!;
    if (hv.length) {
      hv[0] = lv;
      hi[0] = li;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1, r = l + 1;
        let m = k;
        if (l < hv.length && hv[l] < hv[m]) m = l;
        if (r < hv.length && hv[r] < hv[m]) m = r;
        if (m === k) break;
        [hv[m], hv[k]] = [hv[k], hv[m]];
        [hi[m], hi[k]] = [hi[k], hi[m]];
        k = m;
      }
    }
    return [v, i];
  };
  for (let i = 0; i < n; i++) push(d[i], i);
  while (hv.length) {
    const [v, i] = pop();
    if (v > d[i]) continue;
    const a = adj[i];
    for (let k = 0; k < a.length; k += 2) {
      const nvv = v + grade * a[k + 1];
      if (nvv < d[a[k]]) {
        d[a[k]] = nvv;
        push(nvv, a[k]);
      }
    }
  }
  return d;
}

const MAGIC = 0x31475242; // "BRG1"

/** Packs a network: header, per line kind/caps/count, then per point x, z (decimetres), lift (cm), half width (quarter metres). */
export function encodeBridgeNet(net: BridgeNet): Uint8Array {
  const lines = net.kind.length, pts = net.x.length;
  const buf = new ArrayBuffer(12 + lines * 4 + pts * 12);
  const v = new DataView(buf);
  v.setUint32(0, MAGIC, true);
  v.setUint32(4, lines, true);
  v.setUint32(8, pts, true);
  let o = 12;
  for (let i = 0; i < lines; i++) {
    v.setUint8(o, net.kind[i]);
    v.setUint8(o + 1, net.caps[i]);
    v.setUint16(o + 2, net.start[i + 1] - net.start[i], true);
    o += 4;
  }
  for (let i = 0; i < pts; i++) {
    v.setInt32(o, Math.round(net.x[i] * 10), true);
    v.setInt32(o + 4, Math.round(net.z[i] * 10), true);
    v.setUint16(o + 8, Math.min(65535, Math.round(net.lift[i] * 100)), true);
    v.setUint16(o + 10, Math.min(65535, Math.round(net.hw[i] * 4)), true);
    o += 12;
  }
  return new Uint8Array(buf);
}

export function decodeBridgeNet(buffer: ArrayBuffer): BridgeNet | null {
  const v = new DataView(buffer);
  if (buffer.byteLength < 12 || v.getUint32(0, true) !== MAGIC) return null;
  const lines = v.getUint32(4, true), pts = v.getUint32(8, true);
  const net: BridgeNet = {
    kind: new Uint8Array(lines),
    caps: new Uint8Array(lines),
    start: new Uint32Array(lines + 1),
    x: new Float32Array(pts),
    z: new Float32Array(pts),
    lift: new Float32Array(pts),
    hw: new Float32Array(pts),
  };
  let o = 12, s = 0;
  for (let i = 0; i < lines; i++) {
    net.kind[i] = v.getUint8(o);
    net.caps[i] = v.getUint8(o + 1);
    net.start[i] = s;
    s += v.getUint16(o + 2, true);
    o += 4;
  }
  net.start[lines] = s;
  for (let i = 0; i < pts; i++) {
    net.x[i] = v.getInt32(o, true) / 10;
    net.z[i] = v.getInt32(o + 4, true) / 10;
    net.lift[i] = v.getUint16(o + 8, true) / 100;
    net.hw[i] = v.getUint16(o + 10, true) / 4;
    o += 12;
  }
  return net;
}

/** Each tile's share of the network: runs of points [line, first, last] whose segments lie in it. */
export function bridgeRuns(net: BridgeNet, tileSize: number): Map<string, number[]> {
  const runs = new Map<string, number[]>();
  for (let li = 0; li + 1 < net.start.length; li++) {
    const a = net.start[li], b = net.start[li + 1];
    let runKey = "", runStart = a;
    for (let i = a; i < b - 1; i++) {
      const mx = (net.x[i] + net.x[i + 1]) * 0.5, mz = (net.z[i] + net.z[i + 1]) * 0.5;
      const key = Math.floor(mx / tileSize) + "," + Math.floor(mz / tileSize);
      if (key !== runKey) {
        if (runKey) (runs.get(runKey) ?? runs.set(runKey, []).get(runKey)!).push(li, runStart, i);
        runKey = key;
        runStart = i;
      }
    }
    if (runKey) (runs.get(runKey) ?? runs.set(runKey, []).get(runKey)!).push(li, runStart, b - 1);
  }
  return runs;
}
