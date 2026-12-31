// Pure geometry & ground-map builder for streamed 1 km city tiles (zero DOM / Three.js deps).
// Runs inside the Web Worker: builds merged building walls/roofs, instanced tree spots,
// elevated metro viaducts, and paints a crisp 512x512 OffscreenCanvas ground + night-light map
// per tile (eliminating road/park/water Z-fighting and cutting draw calls & triangles by >60%).
import { buildLanes, packLanes } from "./lanes";
import { TILE_ROADS_TAGGED, type CityId, type DecodedTile, type TileRoad } from "./tileformat";
import { groundAt, groundUnder, type GroundGrid } from "./ground";
import { buildBridges, type BridgeNetIndex } from "./bridges";

export type TileLod = 0 | 1 | 2;

export interface FlatColorBuffers {
  pos: Float32Array;
  color: Float32Array;
}

export interface SeaMaskInfo {
  half: [number, number];
  cell: number;
  cols: number;
  rows: number;
  mask: Uint8Array;
}

/** Every building in a tile, walls and roofs together, for the one facade shader. */
export interface BuildingBuffers {
  index: Uint16Array | Uint32Array;
  pos: Float32Array;
  nrm: Float32Array;
  /** Metres: along the wall and up it (walls), or world x/z (roofs). */
  uv: Float32Array;
  /** Linear RGB of the wall or roof. */
  color: Float32Array;
  /** Style (0 glass tower, 1 residential, 2 office, 3 mid-rise), height, seed. */
  info: Float32Array;
  /** Walls: where the wall starts along the facade, its length, and whether its
   *  start and end corners turn inward (1) or outward (0). Roofs: zeros. */
  edge: Float32Array;
}

export interface BuiltTileData {
  tx: number;
  tz: number;
  lod: TileLod;
  buildings?: BuildingBuffers;
  /** Elevated metro viaducts only (surface roads/rails/parks are baked into groundBitmap!) */
  rails?: FlatColorBuffers;
  /** Road bridges: decks, parapets and piers. */
  bridges?: FlatColorBuffers & { glow: Float32Array };
  /** Crisp 512x512 ground texture (with kerbs, intersections, parks, building drop-shadows, water cutout) */
  groundBitmap?: ImageBitmap;
  /** Crisp 256x256 warm sodium/LED street-light emissive texture for night mode */
  nightBitmap?: ImageBitmap;
  /** Fallback vector buffers used only in Node unit tests where OffscreenCanvas is absent */
  roads?: FlatColorBuffers;
  roadMarks?: Float32Array;
  ground?: FlatColorBuffers;
  water?: Float32Array;
  /** Packed [x, z, scale, yaw, colorIdx] * N */
  trees?: Float32Array;
  /** Street lamps along the roads, packed [x, z, kind, lift] * N, lit at night (lift raises a lamp onto a bridge). */
  lights?: Float32Array;
  /** Where traffic and trains run (see lanes.ts), packed. */
  lanes?: Float32Array;
}

// City palettes in sRGB, turned linear for the GPU. Glass towers take their wall
// colour as the frame and tint; the shader adds the glass and its reflections.
const hex = (h: number): [number, number, number] => {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return [lin(((h >> 16) & 255) / 255), lin(((h >> 8) & 255) / 255), lin((h & 255) / 255)];
};
const WALLS: Record<CityId, number[][]> = {
  // [glass tower, residential tower, office, mid-rise] × 8 tints
  dubai: [
    [0x9aa8b2, 0xc8ccc8, 0x6f7c86, 0xb9a88a, 0xd6d9d6, 0x5e6a74, 0xa8b4ba, 0x8c7a62],
    [0xe2d6bd, 0xd8c6a4, 0xece4d2, 0xcdb894, 0xe8dcc4, 0xd2c2a6, 0xf0eadc, 0xc9b28c],
    [0xb4bcc0, 0x8e9aa2, 0xd0d2cc, 0xa6a08e, 0x7c8890, 0xc4c8c4, 0x9aa4a8, 0xb8ae98],
    [0xe0cfac, 0xd6c29c, 0xe8dcc2, 0xcbb48e, 0xdcc8a4, 0xefe4cc, 0xd2bc96, 0xe4d6b8],
  ],
  bengaluru: [
    [0x8fa3ad, 0x7c8e98, 0xa8b4b6, 0x6e7e88, 0x9cacb0, 0x86969c, 0xb4bcba, 0x748690],
    [0xe6dcc4, 0xd99a7e, 0xe4c58c, 0xc9d1c2, 0xeee6d6, 0xd7b49a, 0xbfcbd0, 0xe2cfa8],
    [0xa9b5b9, 0x8d9ba3, 0xc7ccc6, 0x9aa69f, 0xb7bdb5, 0x7f8f98, 0xd0d2ca, 0x98a4a8],
    [0xe8dcc0, 0xc9775a, 0xd6a75b, 0xd9d7b8, 0xd99a8c, 0x9fb8c4, 0xece8e0, 0xb8a27a],
  ],
  delhi: [
    [0x95a5ad, 0x80909a, 0xaab3b5, 0x737f88, 0xa0abae, 0x8a989e, 0xb6bbb8, 0x788790],
    [0xeadfc8, 0xd8b98c, 0xe6d2b2, 0xcdbfa6, 0xf0e8d8, 0xc9a684, 0xdccdb2, 0xe4d8c2],
    [0xa9a59c, 0xbab4a6, 0x8f949a, 0xcfc8b8, 0x9ea2a2, 0xc4bcaa, 0xb2ada0, 0xd6d0c2],
    [0xb5654a, 0xd8b98c, 0xeadfc8, 0xa5513e, 0xc98f62, 0xece6da, 0xbf7a58, 0xd9c4a0],
  ],
};
const ROOFS: Record<CityId, number[]> = {
  dubai: [0xc8bca4, 0xb7b0a2, 0xd6ccb8, 0xa8a49c, 0xbfb6a2, 0x9e9a92, 0xcfc6b2, 0xb0a894],
  bengaluru: [0xa55a43, 0x9a958c, 0xb86a4c, 0x8b8a86, 0xa89c84, 0x934e3c, 0x9c9a94, 0xb49a7a],
  delhi: [0xa9a194, 0xb08a6c, 0x9a958c, 0xbdae94, 0x8f8b84, 0xa8705a, 0xb4aa98, 0x9e9284],
};
export const WALL_LIN: Record<CityId, [number, number, number][][]> = {
  dubai: WALLS.dubai.map((row) => row.map(hex)),
  bengaluru: WALLS.bengaluru.map((row) => row.map(hex)),
  delhi: WALLS.delhi.map((row) => row.map(hex)),
};
export const ROOF_LIN: Record<CityId, [number, number, number][]> = {
  dubai: ROOFS.dubai.map(hex),
  bengaluru: ROOFS.bengaluru.map(hex),
  delhi: ROOFS.delhi.map(hex),
};

/** Shallow-water colour painted into the ground (matches the sea shader's body colour from above). */
const WATER_PAINT: Record<CityId, string> = { dubai: "#2a8a92", bengaluru: "#355650", delhi: "#3f5a55" };
/** Colour of the shallows that fade out from each shore. */
/** Area of a flat [x, z, ...] ring in square metres. */
const ringArea = (r: Float32Array) => {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i += 2) {
    const j = (i + 2) % n;
    a += r[i] * r[j + 1] - r[j] * r[i + 1];
  }
  return Math.abs(a) / 2;
};
/** Clear water of formal pools and canals, a stone basin's colour from above. */
const POOL_PAINT: Record<CityId, string> = { dubai: "#3f9fae", bengaluru: "#4f8ca0", delhi: "#5592a6" };
const SHALLOW_PAINT: Record<CityId, string> = { dubai: "#5fc9c0", bengaluru: "#4d6f66", delhi: "#56746c" };

/** The three water colours a tile's ground is painted with, for the shader that turns them into water. */
export const waterPaints = (id: CityId) => ({ water: WATER_PAINT[id], pool: POOL_PAINT[id], shallow: SHALLOW_PAINT[id] });

const TERRAIN_STYLE: Record<CityId, { ground: string; grainDark: string; grainLight: string; parkA: string; parkB: string; sand: string; wetSand?: string }> = {
  dubai: {
    ground: "#dec9a2",
    grainDark: "rgba(165,135,92,0.16)",
    grainLight: "rgba(255,244,218,0.18)",
    parkA: "#4e7c38",
    parkB: "#5d8c42",
    sand: "#ecd9b2",
    wetSand: "#cdb88e",
  },
  bengaluru: {
    ground: "#9e947c",
    grainDark: "rgba(95,78,56,0.16)",
    grainLight: "rgba(195,182,152,0.14)",
    parkA: "#2f6829",
    parkB: "#3d7a32",
    sand: "#cbb994",
  },
  delhi: {
    ground: "#b8a585",
    grainDark: "rgba(120,92,62,0.16)",
    grainLight: "rgba(224,205,172,0.15)",
    parkA: "#3d6f2e",
    parkB: "#4c7f38",
    sand: "#d6c39c",
  },
};

/** Tree canopy painted into the ground of the green cities (none for Dubai's desert). */
const CANOPY: Record<CityId, { leaf: string[]; light: string; shadow: string; parkSpacing: number; streetSpacing: number; streetFill: number } | null> = {
  dubai: null,
  bengaluru: {
    leaf: ["#2c5a26", "#335f2a", "#3a6a2e", "#28532a", "#406f33", "#2f6230"],
    light: "rgba(150, 190, 110, 0.35)",
    shadow: "rgba(18, 26, 14, 0.45)",
    parkSpacing: 6.5,
    streetSpacing: 10,
    streetFill: 0.8,
  },
  delhi: {
    leaf: ["#3a5f2c", "#43682f", "#4b7034", "#365a2a", "#516f37", "#3f6430"],
    light: "rgba(170, 190, 120, 0.3)",
    shadow: "rgba(30, 30, 18, 0.42)",
    parkSpacing: 7.5,
    streetSpacing: 13,
    streetFill: 0.6,
  },
};

/**
 * Districts that are known for their trees, in map metres [x0, z0, x1, z1]:
 * Lutyens' Delhi (its bungalow zone and avenues), central Bengaluru round MG Road
 * and Cubbon Park, and the palm-lined streets of Dubai Marina and Downtown.
 * Their streets get trees on both sides, closer together, the main roads too.
 */
const LEAFY: Record<CityId, [number, number, number, number][]> = {
  delhi: [[8589, 2436, 13962, 7300]],
  bengaluru: [[-3685, 338, -214, 2548]],
  dubai: [
    [-8062, 4422, -5845, 6964],
    [5845, -7185, 7558, -5859],
  ],
};
export const inLeafy = (cityId: CityId, x: number, z: number) => LEAFY[cityId].some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
const tileLeafy = (cityId: CityId, minX: number, minZ: number, size: number) =>
  LEAFY[cityId].some(([x0, z0, x1, z1]) => minX < x1 && minX + size > x0 && minZ < z1 && minZ + size > z0);

function seeded(seed: number) {
  let s = (Math.abs(seed) % 2147483646) || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Fast 2D ear-clipping triangulator for building roofs. */
export function triangulateFlat(ring: Float32Array): number[] {
  const n = ring.length >> 1;
  if (n < 3) return [];
  if (n === 3) return [0, 1, 2];

  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    signedArea += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1];
  }
  const idx: number[] = new Array(n);
  if (signedArea >= 0) {
    for (let i = 0; i < n; i++) idx[i] = i;
  } else {
    for (let i = 0; i < n; i++) idx[i] = n - 1 - i;
  }

  const out: number[] = [];
  const cross = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) =>
    (bx - ax) * (cz - az) - (bz - az) * (cx - ax);

  const pointInTri = (px: number, pz: number, ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => {
    const c1 = cross(ax, az, bx, bz, px, pz);
    const c2 = cross(bx, bz, cx, cz, px, pz);
    const c3 = cross(cx, cz, ax, az, px, pz);
    return c1 >= -1e-6 && c2 >= -1e-6 && c3 >= -1e-6;
  };

  let guard = n * n;
  let m = n;
  let i = 0;
  while (m > 3 && guard-- > 0) {
    const prev = idx[(i + m - 1) % m];
    const curr = idx[i % m];
    const next = idx[(i + 1) % m];
    const ax = ring[prev * 2], az = ring[prev * 2 + 1];
    const bx = ring[curr * 2], bz = ring[curr * 2 + 1];
    const cx = ring[next * 2], cz = ring[next * 2 + 1];

    if (cross(ax, az, bx, bz, cx, cz) > 1e-6) {
      let ear = true;
      for (let k = 0; k < m; k++) {
        const vi = idx[k];
        if (vi === prev || vi === curr || vi === next) continue;
        if (pointInTri(ring[vi * 2], ring[vi * 2 + 1], ax, az, bx, bz, cx, cz)) {
          ear = false;
          break;
        }
      }
      if (ear) {
        out.push(prev, curr, next);
        idx.splice(i % m, 1);
        m--;
        i = 0;
        continue;
      }
    }
    i = (i + 1) % m;
  }
  if (m === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}

function pushRibbon(
  pts: Float32Array,
  halfW: number,
  y: number,
  r: number,
  g: number,
  b: number,
  pos: number[],
  col: number[],
) {
  const count = pts.length >> 1;
  if (count < 2) return;
  for (let i = 0; i < count - 1; i++) {
    const x0 = pts[i * 2], z0 = pts[i * 2 + 1];
    const x1 = pts[(i + 1) * 2], z1 = pts[(i + 1) * 2 + 1];
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    const nx = (-dz / len) * halfW;
    const nz = (dx / len) * halfW;
    const ex = (dx / len) * Math.min(halfW * 0.35, 1.8);
    const ez = (dz / len) * Math.min(halfW * 0.35, 1.8);
    const ax = x0 - ex + nx, az = z0 - ez + nz;
    const bx = x0 - ex - nx, bz = z0 - ez - nz;
    const cx = x1 + ex + nx, cz = z1 + ez + nz;
    const dx2 = x1 + ex - nx, dz2 = z1 + ez - nz;
    pos.push(ax, y, az, cx, y, cz, bx, y, bz, bx, y, bz, cx, y, cz, dx2, y, dz2);
    for (let k = 0; k < 6; k++) col.push(r, g, b);
  }
}

function pushRoadDashes(pts: Float32Array, y: number, marks: number[]) {
  const count = pts.length >> 1;
  if (count < 2) return;
  const hw = 0.35;
  const dashLen = 6;
  const gapLen = 9;
  let accum = 0;
  for (let i = 0; i < count - 1; i++) {
    const x0 = pts[i * 2], z0 = pts[i * 2 + 1];
    const x1 = pts[(i + 1) * 2], z1 = pts[(i + 1) * 2 + 1];
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const ux = dx / len, uz = dz / len;
    const nx = -uz * hw, nz = ux * hw;
    let s = 0;
    while (s < len) {
      const cycle = (accum + s) % (dashLen + gapLen);
      if (cycle < dashLen) {
        const end = Math.min(len, s + (dashLen - cycle));
        if (end - s > 1.2) {
          const sx = x0 + ux * s, sz = z0 + uz * s;
          const ex = x0 + ux * end, ez = z0 + uz * end;
          marks.push(
            sx + nx, y, sz + nz, ex + nx, y, ez + nz, sx - nx, y, sz - nz,
            sx - nx, y, sz - nz, ex + nx, y, ez + nz, ex - nx, y, ez - nz,
          );
        }
        s = end + gapLen;
      } else {
        s += dashLen + gapLen - cycle;
      }
    }
    accum += len;
  }
}

function pointInRingF32(x: number, z: number, ring: Float32Array): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i], zi = ring[i + 1];
    const xj = ring[j], zj = ring[j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Streams of vertex data for the facade shader. */
class BuildingSink {
  index: number[] = [];
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  info: number[] = [];
  edge: number[] = [];
  wall(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, u0: number, c: [number, number, number], style: number, h: number, seed: number, inStart = 0, inEnd = 0) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const nx = (z1 - z0) / len;
    const nz = -(x1 - x0) / len;
    const u1 = u0 + len;
    const first = this.pos.length / 3;
    // Counter-clockwise from outside: the face that shows is the one the normal points out of.
    this.index.push(first, first + 2, first + 1, first, first + 3, first + 2);
    this.pos.push(x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0);
    this.uv.push(u0, y0, u1, y0, u1, y1, u0, y1);
    for (let k = 0; k < 4; k++) {
      this.nrm.push(nx, 0, nz);
      this.col.push(c[0], c[1], c[2]);
      this.info.push(style, h, seed);
      this.edge.push(u0, len, inStart, inEnd);
    }
    return len;
  }
  roof(ring: Float32Array, y: number, c: [number, number, number], style: number, h: number, seed: number) {
    const tris = triangulateFlat(ring);
    if (!tris.length) return;
    const first = this.pos.length / 3;
    for (let k = 0; k < ring.length; k += 2) {
      const x = ring[k];
      const z = ring[k + 1];
      this.pos.push(x, y, z);
      this.uv.push(x, z);
      this.nrm.push(0, 1, 0);
      this.col.push(c[0], c[1], c[2]);
      this.info.push(style, h, seed);
      this.edge.push(0, 0, 0, 0);
    }
    for (let i = 0; i < tris.length; i += 3) {
      this.index.push(first + tris[i], first + tris[i + 2], first + tris[i + 1]);
    }
  }
  prism(ring: Float32Array, y0: number, y1: number, wall: [number, number, number], roof: [number, number, number], style: number, h: number, seed: number, roofY = y1) {
    const n = ring.length >> 1;
    let area = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      area += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1];
    }
    // A corner turns inward when it bends against the ring's own winding.
    const inward = (i: number) => {
      const a = (i + n - 1) % n;
      const b = (i + 1) % n;
      const cross = (ring[i * 2] - ring[a * 2]) * (ring[b * 2 + 1] - ring[i * 2 + 1]) - (ring[i * 2 + 1] - ring[a * 2 + 1]) * (ring[b * 2] - ring[i * 2]);
      return cross * area < 0 ? 1 : 0;
    };
    let along = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const x0 = ring[i * 2], z0 = ring[i * 2 + 1];
      const x1 = ring[j * 2], z1 = ring[j * 2 + 1];
      if (Math.hypot(x1 - x0, z1 - z0) < 0.05) continue;
      along += this.wall(x0, z0, x1, z1, y0, y1, along, wall, style, h, seed, inward(i), inward(j));
    }
    this.roof(ring, roofY, roof, style, h, seed);
  }
  /** The inside face of a parapet: the ring pulled in by `inset`, facing the roof. */
  parapet(ring: Float32Array, y0: number, y1: number, inset: number, c: [number, number, number], seed: number) {
    const inner = insetRing(ring, inset);
    if (!inner) return;
    const n = inner.length >> 1;
    let along = 0;
    for (let i = n - 1; i >= 0; i--) {
      const j = (i + n - 1) % n;
      const x0 = inner[i * 2], z0 = inner[i * 2 + 1];
      const x1 = inner[j * 2], z1 = inner[j * 2 + 1];
      if (Math.hypot(x1 - x0, z1 - z0) < 0.05) continue;
      along += this.wall(x0, z0, x1, z1, y0, y1, along, c, 4, y1, seed, 1, 1);
    }
    // The coping: a lit strip on top joining the outer face to the inner one,
    // so the parapet has thickness and no slot shows from above.
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const first = this.pos.length / 3;
      this.pos.push(ring[i * 2], y1, ring[i * 2 + 1], ring[j * 2], y1, ring[j * 2 + 1], inner[j * 2], y1, inner[j * 2 + 1], inner[i * 2], y1, inner[i * 2 + 1]);
      for (let k = 0; k < 4; k++) {
        this.uv.push(0, 0);
        this.nrm.push(0, 1, 0);
        this.col.push(c[0] * 1.35, c[1] * 1.35, c[2] * 1.35);
        this.info.push(4, y1, seed);
        this.edge.push(0, 0, 0, 0);
      }
      // Both windings, so the strip shows whichever way the ring runs.
      this.index.push(first, first + 1, first + 2, first, first + 2, first + 3, first, first + 2, first + 1, first, first + 3, first + 2);
    }
  }
  build(): BuildingBuffers | undefined {
    if (!this.pos.length) return undefined;
    return {
      index: this.pos.length / 3 <= 65535 ? new Uint16Array(this.index) : new Uint32Array(this.index),
      pos: new Float32Array(this.pos),
      nrm: new Float32Array(this.nrm),
      uv: new Float32Array(this.uv),
      color: new Float32Array(this.col),
      info: new Float32Array(this.info),
      edge: new Float32Array(this.edge),
    };
  }
}

/** The footprint's best-fit rectangle, oriented along its longest edge, as a ring. */
export function orientedBox(ring: Float32Array): Float32Array {
  const n = ring.length >> 1;
  let best = 0;
  let ux = 1;
  let uz = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = ring[j * 2] - ring[i * 2];
    const dz = ring[j * 2 + 1] - ring[i * 2 + 1];
    const l = Math.hypot(dx, dz);
    if (l > best) {
      best = l;
      ux = dx / l;
      uz = dz / l;
    }
  }
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = ring[i * 2], z = ring[i * 2 + 1];
    const a = x * ux + z * uz;
    const b = -x * uz + z * ux;
    a0 = Math.min(a0, a); a1 = Math.max(a1, a);
    b0 = Math.min(b0, b); b1 = Math.max(b1, b);
  }
  const at = (a: number, b: number) => [a * ux - b * uz, a * uz + b * ux];
  // Same winding as the source footprints (counter-clockwise in x/z).
  const pts = [at(a0, b0), at(a1, b0), at(a1, b1), at(a0, b1)];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1];
  }
  if (area < 0) pts.reverse();
  return new Float32Array(pts.flat());
}

/** True when every corner of the ring turns the same way. */
function isConvex(ring: Float32Array) {
  const n = ring.length >> 1;
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const a = i, b = (i + 1) % n, c = (i + 2) % n;
    const cross = (ring[b * 2] - ring[a * 2]) * (ring[c * 2 + 1] - ring[b * 2 + 1]) - (ring[b * 2 + 1] - ring[a * 2 + 1]) * (ring[c * 2] - ring[b * 2]);
    if (Math.abs(cross) < 1e-6) continue;
    const s = Math.sign(cross);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

/** The ring's area centroid, so a footprint with many corners on one side is not pulled toward them. */
export function ringCentroid(ring: Float32Array): [number, number] {
  const n = ring.length >> 1;
  let a = 0, cx = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x0 = ring[i * 2], z0 = ring[i * 2 + 1], x1 = ring[j * 2], z1 = ring[j * 2 + 1];
    const c = x0 * z1 - x1 * z0;
    a += c;
    cx += (x0 + x1) * c;
    cz += (z0 + z1) * c;
  }
  if (Math.abs(a) < 1e-6) return [ring[0], ring[1]];
  return [cx / (3 * a), cz / (3 * a)];
}

/** The ring scaled toward its centre by k (only used on convex rings). */
export function shrinkRing(ring: Float32Array, k: number) {
  const n = ring.length >> 1;
  const [cx, cz] = ringCentroid(ring);
  const out = new Float32Array(ring.length);
  for (let i = 0; i < n; i++) {
    out[i * 2] = cx + (ring[i * 2] - cx) * k;
    out[i * 2 + 1] = cz + (ring[i * 2 + 1] - cz) * k;
  }
  return out;
}

/**
 * How a tower steps in as it rises: [top height, footprint scale] per tier, or
 * null for a plain prism. Only convex, broad towers step, so a tier never
 * spills outside the one below.
 */
export function towerTiers(ring: Float32Array, h: number, style: number, seed: number): [number, number][] | null {
  if (h < 70 || style > 2) return null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    x0 = Math.min(x0, ring[i]);
    x1 = Math.max(x1, ring[i]);
    z0 = Math.min(z0, ring[i + 1]);
    z1 = Math.max(z1, ring[i + 1]);
  }
  const short = Math.min(x1 - x0, z1 - z0);
  // Slabs keep their straight walls: a setback on a long thin block reads as a mistake.
  if (short < 18 || Math.max(x1 - x0, z1 - z0) > short * 2 || !isConvex(ring)) return null;
  if (h >= 150) {
    return seed < 0.5
      ? [[h * 0.6, 1], [h * 0.84, 0.86], [h, 0.68]]
      : [[h * 0.72, 1], [h * 0.92, 0.8], [h, 0.6]];
  }
  if (seed < 0.6) return seed < 0.3 ? [[h * 0.78, 1], [h, 0.8]] : [[h * 0.86, 1], [h, 0.72]];
  return null;
}

/** The ring moved in by d along each corner's bisector (mitre capped), or null if it folds. */
export function insetRing(ring: Float32Array, d: number): Float32Array | null {
  const n = ring.length >> 1;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1];
  }
  // Walls face (dz, -dx) along each edge; inward is the other way.
  const sign = area > 0 ? -1 : 1;
  const out = new Float32Array(ring.length);
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    let ax = ring[i * 2] - ring[a * 2], az = ring[i * 2 + 1] - ring[a * 2 + 1];
    let bx = ring[b * 2] - ring[i * 2], bz = ring[b * 2 + 1] - ring[i * 2 + 1];
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    ax /= la; az /= la; bx /= lb; bz /= lb;
    // Outward normals of the two edges, then the inward mitre.
    const n1x = az * -sign, n1z = -ax * -sign;
    const n2x = bz * -sign, n2z = -bx * -sign;
    const k = 1 + n1x * n2x + n1z * n2z;
    const m = k < 0.25 ? 2 : 1 / k;
    out[i * 2] = ring[i * 2] - (n1x + n2x) * d * m;
    out[i * 2 + 1] = ring[i * 2 + 1] - (n1z + n2z) * d * m;
  }
  return out;
}

/** Inner parapet faces: the roof's own colour, a shade darker. */
const roofWall = (c: [number, number, number]): [number, number, number] => [c[0] * 0.82, c[1] * 0.82, c[2] * 0.82];

const TANKS: [number, number, number][] = [hex(0x2a2c2e), hex(0x2a2c2e), hex(0x2a2c2e), hex(0x3d6fa8), hex(0xd8d6cf)];
const AC = hex(0xd9d6cc);

/**
 * What stands on a low flat roof: in Delhi and Bengaluru the stair room (mumty)
 * with a water tank on top, in Dubai the stair head and a block of AC units.
 * Placed along the roof's long axis, only where the whole box fits on the roof.
 */
function rooftop(sink: BuildingSink, ring: Float32Array, h: number, wall: [number, number, number], roof: [number, number, number], cityId: CityId, seed: number) {
  const n = ring.length >> 1;
  let best = 0, ux = 1, uz = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = ring[j * 2] - ring[i * 2], dz = ring[j * 2 + 1] - ring[i * 2 + 1];
    const l = Math.hypot(dx, dz);
    if (l > best) { best = l; ux = dx / l; uz = dz / l; }
  }
  if (best < 7) return;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1];
  }
  if (Math.abs(area) / 2 < 55) return;
  const [cx, cz] = ringCentroid(ring);
  const box = (x: number, z: number, hw: number, hd: number) => {
    const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => [x + a * ux - b * uz, z + a * uz + b * ux]);
    if (area < 0) pts.reverse();
    return new Float32Array(pts.flat());
  };
  const fits = (b: Float32Array) => {
    for (let i = 0; i < b.length; i += 2) if (!pointInRingF32(b[i], b[i + 1], ring)) return false;
    return pointInRingF32((b[0] + b[4]) / 2, (b[1] + b[5]) / 2, ring);
  };
  // Off centre along the long axis, toward one end, by the building's own seed.
  const shift = (seed < 0.5 ? -1 : 1) * best * (0.12 + 0.18 * ((seed * 7.3) % 1));
  const sx = cx + ux * shift, sz = cz + uz * shift;
  const india = cityId !== "dubai";
  const room = box(sx, sz, india ? 1.7 : 1.5, india ? 1.9 : 1.6);
  if (!fits(room)) return;
  const top = h + 2.7;
  sink.prism(room, h, top, wall, roof, 4, top, seed);
  const pick = (seed * 13.7) % 1;
  if (india) {
    if (pick < 0.75) {
      const tank = box(sx + ux * 0.2, sz + uz * 0.2, 0.75, 0.75);
      const t = TANKS[Math.floor(((seed * 31.1) % 1) * TANKS.length)];
      sink.prism(tank, top, top + 1.45, t, t, 4, top + 1.45, seed);
    }
  } else if (pick < 0.8) {
    const ac = box(cx - ux * shift * 0.9, cz - uz * shift * 0.9, 1.6, 1.1);
    if (fits(ac)) sink.prism(ac, h, h + 1.1, AC, AC, 4, h + 1.1, seed);
  }
}

function buildingBuffers(tile: DecodedTile, cityId: CityId, lod: TileLod, ground: GroundGrid | null = null): BuildingBuffers | undefined {
  const sink = new BuildingSink();
  // Far tiles keep the skyline: only towers, as oriented boxes.
  // Mid tiles keep all but tiny sheds; far tiles keep everything taller than ~4 floors.
  const minHeight = lod === 2 ? 12 : lod === 1 ? 3 : 0;
  for (const b of tile.buildings) {
    const h = b.height;
    if (h < minHeight || b.ring.length < 6) continue;
    // Everything this building adds stands on the land under its lowest corner.
    const first = sink.pos.length;
    const style = b.style & 3;
    const tint = b.tint & 7;
    const seed = ((b.bbox[0] * 12.9898 + b.bbox[1] * 78.233) % 1 + 1) % 1;
    const wall = WALL_LIN[cityId][style][tint];
    // Flat concrete roofs, light as they are from the air (glass stops at the parapet).
    const roof = ROOF_LIN[cityId][tint];
    const ring = lod === 2 ? orientedBox(b.ring) : b.ring;
    const n = ring.length >> 1;
    const tiers = lod < 2 ? towerTiers(ring, h, style, seed) : null;
    if (tiers) {
      // Setbacks: each tier stands on the one below, leaving a lit ledge and a
      // shadowed step, so a tower reads as a shape rather than a box.
      let y0 = 0;
      for (const [top, k] of tiers) {
        sink.prism(k === 1 ? ring : shrinkRing(ring, k), y0, top, wall, roof, style, top, seed);
        y0 = top;
      }
    } else if (lod === 0 && h >= 3 && h < 120 && n <= 40) {
      // Near tiles: a real parapet round the roof. The walls rise past the roof
      // slab and an inner face drops back to it, so every roof reads as a tray
      // with a lit lip and a shadowed inside, not a flat lid.
      const P = h < 12 ? 0.9 : 1.2;
      sink.prism(ring, 0, h + P, wall, roof, style, h + P, seed, h);
      sink.parapet(ring, h, h + P, 0.32, roofWall(roof), seed);
      if (style === 3 || style === 1 || (cityId === "dubai" && h < 30)) rooftop(sink, ring, h, wall, roof, cityId, seed);
    } else sink.prism(ring, 0, h, wall, roof, style, h, seed);
    // Towers get a plant room on the roof.
    if (lod < 2 && b.roofType === 1 && h > 55) {
      const [bx0, bz0, bx1, bz1] = b.bbox;
      const bw = bx1 - bx0, bd = bz1 - bz0;
      if (bw > 16 && bd > 16) {
        const [cx, cz] = ringCentroid(b.ring);
        const pw = Math.min(bw * 0.26, 11), pd = Math.min(bd * 0.26, 11);
        const ph = Math.min(7, h * 0.05);
        const box = new Float32Array([cx - pw, cz - pd, cx + pw, cz - pd, cx + pw, cz + pd, cx - pw, cz + pd]);
        let area = 0;
        const n = b.ring.length >> 1;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          area += b.ring[i * 2] * b.ring[j * 2 + 1] - b.ring[j * 2] * b.ring[i * 2 + 1];
        }
        const pr = area < 0 ? new Float32Array([cx - pw, cz + pd, cx + pw, cz + pd, cx + pw, cz - pd, cx - pw, cz - pd]) : box;
        sink.prism(pr, h, h + ph, roof, roof, 4, h + ph, seed);
      }
    }
    if (ground) {
      const lift = groundUnder(ground, b.ring);
      if (lift) for (let k = first + 1; k < sink.pos.length; k += 3) sink.pos[k] += lift;
    }
  }
  return sink.build();
}

/** True where the map has water: the sea grid, or an inland water area that is not an island. */
export function waterTest(tile: DecodedTile, sea: SeaMaskInfo | null): (x: number, z: number) => boolean {
  const box = (r: Float32Array) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < r.length; i += 2) {
      if (r[i] < x0) x0 = r[i]; if (r[i] > x1) x1 = r[i];
      if (r[i + 1] < z0) z0 = r[i + 1]; if (r[i + 1] > z1) z1 = r[i + 1];
    }
    return [x0, z0, x1, z1];
  };
  const water = tile.water.map((r) => ({ r, b: box(r) }));
  const islands = tile.islands.map((r) => ({ r, b: box(r) }));
  const inAny = (list: { r: Float32Array; b: number[] }[], x: number, z: number) =>
    list.some(({ r, b }) => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && pointInRingF32(x, z, r));
  return (x, z) => {
    if (sea) {
      const c = Math.floor((x + sea.half[0]) / sea.cell);
      const r = Math.floor((z + sea.half[1]) / sea.cell);
      if (c >= 0 && r >= 0 && c < sea.cols && r < sea.rows && sea.mask[r * sea.cols + c]) return true;
    }
    return inAny(water, x, z) && !inAny(islands, x, z);
  };
}

/**
 * Whether a road is drawn on the ground: tunnels never are, and on tiles that
 * carry the map's bridge tags a bridge is drawn as its 3D deck instead.
 */
export function onGround(tile: DecodedTile, r: TileRoad): boolean {
  if (r.deck === 7) return false;
  return !(r.deck > 0 && tile.flags & TILE_ROADS_TAGGED);
}

/**
 * Paints a crisp 512x512 ground texture + 256x256 night-lights texture inside the Web Worker!
 * Gives smooth intersections, kerbs, green parks, beaches, railway sleepers, baked building
 * drop-shadows (replacing expensive PCFSoftShadowMap!), and razor-sharp water/canal cutouts.
 */
/**
 * Street lighting by city: Dubai's warm gold highways with whiter streets,
 * Delhi's deep sodium orange, Bengaluru's newer white LED with warm main roads.
 */
export const NIGHT_ROAD_PAINT: Record<CityId, { major: [number, number, number]; mid: [number, number, number]; minor: [number, number, number] }> = {
  dubai: { major: [255, 186, 104], mid: [255, 214, 165], minor: [255, 228, 196] },
  delhi: { major: [255, 160, 70], mid: [255, 184, 112], minor: [255, 202, 148] },
  bengaluru: { major: [255, 200, 135], mid: [236, 232, 222], minor: [216, 224, 236] },
};

export function paintTileGroundBitmaps(
  tile: DecodedTile,
  cityId: CityId,
  tileSize: number,
  lod: TileLod,
  sea: SeaMaskInfo | null,
  quality = 2,
): { groundBitmap: ImageBitmap; nightBitmap: ImageBitmap } | null {
  if (typeof OffscreenCanvas === "undefined" || quality === 0) return null;

  // Near tiles sharp, far tiles cheap; every tile gets ground so the city has no bare seams.
  const size = lod === 0 ? (quality >= 2 ? 1024 : 512) : lod === 1 ? 256 : 128;
  const canvas = new OffscreenCanvas(size, size);
  const g = canvas.getContext("2d")!;
  const palette = TERRAIN_STYLE[cityId];

  const minX = tile.tx * tileSize;
  const minZ = tile.tz * tileSize;
  const scale = size / tileSize;
  const roads = tile.roads.filter((r) => onGround(tile, r));

  g.fillStyle = palette.ground;
  g.fillRect(0, 0, size, size);

  // Subtle regional earth/dune texture grain
  const rand = seeded((tile.tx * 73856093) ^ (tile.tz * 19349663) ^ 17);
  for (let i = 0; i < (lod === 0 ? 420 : 140); i++) {
    g.fillStyle = rand() < 0.5 ? palette.grainDark : palette.grainLight;
    const w = 6 + rand() * 26;
    const h = cityId === "dubai" ? 3 + rand() * 8 : w * (0.6 + rand() * 0.6);
    g.fillRect(rand() * size, rand() * size, w, h);
  }

  g.setTransform(scale, 0, 0, scale, -minX * scale, -minZ * scale);

  const fillRing = (ring: Float32Array, fill: string, dx = 0, dz = 0) => {
    if (ring.length < 6) return;
    g.beginPath();
    g.moveTo(ring[0] + dx, ring[1] + dz);
    for (let i = 2; i < ring.length; i += 2) g.lineTo(ring[i] + dx, ring[i + 1] + dz);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };

  for (const ring of tile.sand) fillRing(ring, palette.sand);
  tile.green.forEach((ring, i) => fillRing(ring, i & 1 ? palette.parkA : palette.parkB));

  // Tree canopy seen from above. Bengaluru and Delhi are green cities from the
  // air: parks read as woods and side streets sit under trees, not as flat
  // paint on bare earth. Each crown is a small disc with its shadow cast away
  // from the low sun, so the woods keep some depth from height.
  const canopy = CANOPY[cityId];
  if (canopy) {
    const crownScale = lod === 0 ? 1 : lod === 1 ? 1.6 : 2.4;
    let budget = lod === 0 ? 14000 : lod === 1 ? 4000 : 1200;
    const crown = (x: number, z: number, r: number) => {
      g.fillStyle = canopy.shadow;
      g.beginPath();
      g.ellipse(x + r * 0.45, z - r * 0.3, r * 1.05, r * 0.9, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = canopy.leaf[(rand() * canopy.leaf.length) | 0];
      g.beginPath();
      g.arc(x, z, r, 0, Math.PI * 2);
      g.fill();
      if (lod === 0) {
        g.fillStyle = canopy.light;
        g.beginPath();
        g.arc(x - r * 0.3, z + r * 0.25, r * 0.45, 0, Math.PI * 2);
        g.fill();
      }
      budget--;
    };
    for (const ring of tile.green) {
      if (budget <= 0 || ring.length < 6) break;
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < ring.length; i += 2) {
        if (ring[i] < x0) x0 = ring[i]; if (ring[i] > x1) x1 = ring[i];
        if (ring[i + 1] < z0) z0 = ring[i + 1]; if (ring[i + 1] > z1) z1 = ring[i + 1];
      }
      const area = (x1 - x0) * (z1 - z0);
      if (area < 150) continue;
      g.save();
      g.beginPath();
      g.moveTo(ring[0], ring[1]);
      for (let i = 2; i < ring.length; i += 2) g.lineTo(ring[i], ring[i + 1]);
      g.closePath();
      g.clip();
      const step = canopy.parkSpacing * crownScale;
      const n = Math.min(budget, Math.floor(area / (step * step)));
      for (let k = 0; k < n; k++) {
        crown(x0 + rand() * (x1 - x0), z0 + rand() * (z1 - z0), (2.6 + rand() * 2.6) * crownScale);
      }
      g.restore();
    }
    // Street trees along the smaller roads, just beyond the kerb.
    if (lod < 2) {
      for (const r of roads) {
        if (budget <= 0) break;
        if (r.kind === 2) continue;
        const pts = r.points;
        const spacing = canopy.streetSpacing * crownScale;
        for (let i = 0; i + 3 < pts.length && budget > 0; i += 2) {
          const dx = pts[i + 2] - pts[i], dz = pts[i + 3] - pts[i + 1];
          const len = Math.hypot(dx, dz);
          if (len < 1) continue;
          const nx = -dz / len, nz = dx / len;
          for (let s = rand() * spacing; s < len && budget > 0; s += spacing) {
            if (rand() > canopy.streetFill) continue;
            const side = rand() < 0.5 ? -1 : 1;
            const off = r.width * 0.5 + 2.5 + rand() * 2;
            crown(pts[i] + (dx * s) / len + nx * off * side, pts[i + 1] + (dz * s) / len + nz * off * side, (2.4 + rand() * 2.2) * crownScale);
          }
        }
      }
      // Leafy districts add a closer row on both sides, main roads too, from a
      // budget and a random stream of their own, so the streets above keep theirs.
      if (tileLeafy(cityId, minX, minZ, tileSize)) {
        const lrand = seeded(minX * 31 + minZ * 17 + 7);
        budget = lod === 0 ? 8000 : 2400;
        for (const r of roads) {
          if (budget <= 0) break;
          const pts = r.points;
          if (pts.length < 4 || !inLeafy(cityId, pts[0], pts[1])) continue;
          const spacing = canopy.streetSpacing * crownScale * 0.6;
          for (let i = 0; i + 3 < pts.length && budget > 0; i += 2) {
            const dx = pts[i + 2] - pts[i], dz = pts[i + 3] - pts[i + 1];
            const len = Math.hypot(dx, dz);
            if (len < 1) continue;
            const nx = -dz / len, nz = dx / len;
            for (let s = lrand() * spacing; s < len && budget > 0; s += spacing) {
              for (const side of [-1, 1]) {
                const off = r.width * 0.5 + 2.5 + lrand() * 2;
                crown(pts[i] + (dx * s) / len + nx * off * side, pts[i + 1] + (dz * s) / len + nz * off * side, (2.4 + lrand() * 3) * crownScale);
              }
            }
          }
        }
      }
    }
  }

  // Roads: smooth kerb shoulder -> dark asphalt -> median / dashed white lane lines
  g.lineCap = "round";
  g.lineJoin = "round";
  const strokePts = (pts: Float32Array, width: number, style: string, dash: number[] = []) => {
    if (pts.length < 4) return;
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.lineWidth = width;
    g.strokeStyle = style;
    g.setLineDash(dash);
    g.stroke();
  };

  for (const r of roads) {
    if (lod > 0 && r.kind === 0) continue;
    strokePts(r.points, r.width + 3.2, cityId === "dubai" ? "#c2b396" : "#8b8374");
  }
  for (const r of roads) {
    if (lod > 0 && r.kind === 0) continue;
    strokePts(r.points, r.width, r.kind === 2 ? "#2d3036" : r.kind === 1 ? "#373a40" : "#44464c");
  }
  if (lod === 0) {
    for (const r of roads) {
      if (r.kind === 2) strokePts(r.points, 0.9, "#e6dfc8", [7, 9]);
    }
    for (const rail of tile.rails) {
      if (rail.kind === 0) {
        strokePts(rail.points, rail.width + 2, "#6a5f52");
        strokePts(rail.points, rail.width * 0.7, "#383a3e", [2.5, 2.5]);
      }
    }
  }
  g.setLineDash([]);

  // Baked directional drop-shadow + contact AO under every building (replaces GPU-heavy shadow maps!)
  // A soft contact shadow around every base grounds the buildings.
  // One path for all footprints, blurred once (blurring each would take seconds).
  if (lod < 2 && tile.buildings.length) {
    g.beginPath();
    for (const b of tile.buildings) {
      const r = b.ring;
      if (r.length < 6) continue;
      g.moveTo(r[0], r[1]);
      for (let i = 2; i < r.length; i += 2) g.lineTo(r[i], r[i + 1]);
      g.closePath();
    }
    g.filter = `blur(${Math.max(1, Math.round(3 * scale))}px)`;
    g.fillStyle = "rgba(16, 14, 12, 0.45)";
    g.fill();
    g.filter = "none";
  }
  // Footprints in roof colours: under extruded buildings they are hidden; where a
  // far tile leaves small buildings flat, they still read as rooftops from the air.
  for (const b of tile.buildings) {
    const c = ROOFS[cityId][b.tint & 7];
    fillRing(b.ring, "rgba(20, 18, 16, 0.3)", 0, 0);
    fillRing(b.ring, `rgb(${(c >> 16) & 255}, ${(c >> 8) & 255}, ${c & 255})`, 0, 0);
  }

  // Cut out inland water (rivers, canals, lagoons, reflecting pools) so 3D water shines through!
  // Water is painted into the ground, not cut out of it: a cut-out edge is a hard
  // alpha step that crawls as the plane moves; a painted, softened edge does not.
  const waterPaint = WATER_PAINT[cityId];
  g.filter = `blur(${Math.max(0.6, 1.4 * scale)}px)`;
  for (const ring of tile.water) fillRing(ring, waterPaint);
  g.filter = "none";
  // Formal pools and canals (Kartavya Path's, a palace's): small straight-sided
  // basins of clear water with a stone kerb, not the river's colour.
  for (const ring of tile.water) {
    const n = ring.length / 2 - (ring[0] === ring[ring.length - 2] && ring[1] === ring[ring.length - 1] ? 1 : 0);
    if (n !== 4 || ringArea(ring) > 40000) continue;
    fillRing(ring, POOL_PAINT[cityId]);
    g.lineWidth = 2.4; // metres
    g.strokeStyle = "#d9cfbb";
    g.stroke();
  }
  for (const ring of tile.islands) fillRing(ring, palette.ground);

  // Cut out coastal sea cells (Dubai Marina canal, Palm Jumeirah fronds, Arabian Gulf)
  if (sea) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    const c0 = Math.max(0, Math.floor((minX + sea.half[0]) / sea.cell) - 1);
    const c1 = Math.min(sea.cols - 1, Math.ceil((minX + tileSize + sea.half[0]) / sea.cell) + 1);
    const r0 = Math.max(0, Math.floor((minZ + sea.half[1]) / sea.cell) - 1);
    const r1 = Math.min(sea.rows - 1, Math.ceil((minZ + tileSize + sea.half[1]) / sea.cell) + 1);
    const cw = Math.max(1, c1 - c0 + 1);
    const rh = Math.max(1, r1 - r0 + 1);
    let anySea = false;
    for (let r = r0; r <= r1 && !anySea; r++) {
      for (let c = c0; c <= c1; c++) {
        if (sea.mask[r * sea.cols + c]) {
          anySea = true;
          break;
        }
      }
    }
    if (anySea) {
      const mc = new OffscreenCanvas(cw, rh);
      const mg = mc.getContext("2d")!;
      const img = mg.createImageData(cw, rh);
      const lc = new OffscreenCanvas(cw, rh);
      const lg = lc.getContext("2d")!;
      const limg = lg.createImageData(cw, rh);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const idx = ((r - r0) * cw + (c - c0)) * 4;
          if (sea.mask[r * sea.cols + c]) img.data[idx + 3] = 255;
          else limg.data[idx + 3] = 255;
        }
      }
      mg.putImageData(img, 0, 0);
      lg.putImageData(limg, 0, 0);
      const wx0 = (c0 * sea.cell - sea.half[0] - minX) * scale;
      const wz0 = (r0 * sea.cell - sea.half[1] - minZ) * scale;
      const ww = cw * sea.cell * scale;
      const wh = rh * sea.cell * scale;
      const cellPx = sea.cell * scale;
      // The 10 m sea grid, smoothed just enough to round its steps, so the
      // beach keeps a crisp edge instead of a fuzzy halo.
      const tint = new OffscreenCanvas(size, size);
      const tg = tint.getContext("2d")!;
      tg.imageSmoothingEnabled = true;
      tg.filter = `blur(${Math.max(0.6, cellPx * 0.45)}px)`;
      tg.drawImage(mc, wx0, wz0, ww, wh);
      tg.filter = "none";
      // Near tiles only, since each extra blur costs a few milliseconds.
      const near = lod === 0;
      if (near) {
        // A pale strip of wet sand just inside the waterline.
        const wet = new OffscreenCanvas(size, size);
        const wg = wet.getContext("2d")!;
        wg.filter = `blur(${Math.max(1, cellPx * 1.2)}px)`;
        wg.drawImage(mc, wx0, wz0, ww, wh);
        wg.filter = "none";
        wg.globalCompositeOperation = "source-in";
        wg.fillStyle = palette.wetSand ?? palette.sand;
        wg.fillRect(0, 0, size, size);
        g.globalAlpha = 0.85;
        g.drawImage(wet, 0, 0);
        g.globalAlpha = 1;
      }
      // Cut the sea out, so the live 3D sea shows through and meets the open
      // sea beyond the tile without a seam.
      g.globalCompositeOperation = "destination-out";
      g.drawImage(tint, 0, 0);
      if (near) {
        // Turquoise shallows fading out from every shore, laid only where the
        // sea was cut away, over the deeper live sea.
        const shallow = new OffscreenCanvas(size, size);
        const sg = shallow.getContext("2d")!;
        sg.filter = `blur(${Math.max(2, cellPx * 4.5)}px)`;
        sg.drawImage(lc, wx0, wz0, ww, wh);
        sg.filter = "none";
        sg.globalCompositeOperation = "source-in";
        sg.fillStyle = SHALLOW_PAINT[cityId];
        sg.fillRect(0, 0, size, size);
        g.globalCompositeOperation = "destination-over";
        g.globalAlpha = 0.9;
        g.drawImage(shallow, 0, 0);
        g.globalAlpha = 1;
      }
      g.globalCompositeOperation = "source-over";
    }
  }

  // Night street-lights emissive texture (warm golden highways + soft amber residential glow)
  const nSize = lod === 0 ? 512 : 256;
  const nCanvas = new OffscreenCanvas(nSize, nSize);
  const ng = nCanvas.getContext("2d")!;
  ng.fillStyle = "#000000";
  ng.fillRect(0, 0, nSize, nSize);
  const nScale = nSize / tileSize;
  ng.setTransform(nScale, 0, 0, nScale, -minX * nScale, -minZ * nScale);
  ng.lineCap = "round";
  ng.lineJoin = "round";
  // A soft spill of light either side of the road, then the lit carriageway itself.
  // Each city keeps its own street lighting (see NIGHT_ROAD_PAINT).
  const paint = NIGHT_ROAD_PAINT[cityId];
  for (const [extra, alpha] of [[6, 0.2], [0, 0.88]] as const) {
    for (const r of roads) {
      if (r.points.length < 4) continue;
      if (lod > 0 && r.kind === 0) continue;
      ng.beginPath();
      ng.moveTo(r.points[0], r.points[1]);
      for (let i = 2; i < r.points.length; i += 2) ng.lineTo(r.points[i], r.points[i + 1]);
      ng.lineWidth = r.width * (extra ? 1.2 : 0.32) + extra;
      const [cr, cg, cb] = r.kind === 2 ? paint.major : r.kind === 1 ? paint.mid : paint.minor;
      ng.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha * (r.kind === 2 ? 1 : r.kind === 1 ? 0.7 : 0.4)})`;
      ng.stroke();
    }
  }

  return {
    groundBitmap: canvas.transferToImageBitmap(),
    nightBitmap: nCanvas.transferToImageBitmap(),
  };
}

export function buildTileGeometry(
  tile: DecodedTile,
  cityId: CityId,
  lod: TileLod,
  tileSize = 1000,
  sea: SeaMaskInfo | null = null,
  quality = 2,
  ground: GroundGrid | null = null,
  bridgeNet: BridgeNetIndex | null = null,
): BuiltTileData {
  const out: BuiltTileData = { tx: tile.tx, tz: tile.tz, lod };
  out.lanes = packLanes(buildLanes(tile, ground, bridgeNet && tile.flags & TILE_ROADS_TAGGED ? bridgeNet : null, lod < 2));
  const wet = waterTest(tile, sea);
  const roads = tile.roads.filter((r) => onGround(tile, r));

  // ---------- Ground & Roads: OffscreenCanvas bitmap in browser, vector fallback in Node tests / SwiftShader ----------
  const bitmaps = paintTileGroundBitmaps(tile, cityId, tileSize, lod, sea, quality);
  if (bitmaps) {
    out.groundBitmap = bitmaps.groundBitmap;
    out.nightBitmap = bitmaps.nightBitmap;
  } else if (lod < 2) {
    // Node unit-test fallback (when OffscreenCanvas is absent)
    const rPos: number[] = [];
    const rCol: number[] = [];
    const rMarks: number[] = [];
    for (const road of roads) {
      if (lod === 1 && road.kind === 0) continue;
      pushRibbon(road.points, road.width * 0.5, 1.5, 0.22, 0.22, 0.24, rPos, rCol);
      if (lod === 0 && road.kind === 2) pushRoadDashes(road.points, 1.7, rMarks);
    }
    if (rPos.length) out.roads = { pos: new Float32Array(rPos), color: new Float32Array(rCol) };
    if (rMarks.length) out.roadMarks = new Float32Array(rMarks);
  }

  // Elevated metro viaducts (Dubai Red Line / Namma Metro / Delhi Metro!)
  if (lod < 2 && tile.rails.length) {
    const railPos: number[] = [];
    const railCol: number[] = [];
    for (const rail of tile.rails) {
      if (rail.kind !== 1) continue;
      const from = railPos.length;
      pushRibbon(rail.points, rail.width * 0.5, 8.5, 0.72, 0.74, 0.77, railPos, railCol);
      if (ground) for (let k = from; k + 2 < railPos.length; k += 3) railPos[k + 1] += groundAt(ground, railPos[k], railPos[k + 2]);
    }
    if (railPos.length) out.rails = { pos: new Float32Array(railPos), color: new Float32Array(railCol) };
  }

  // ---------- Road bridges: 3D decks over the water and the streets below ----------
  const bridges = buildBridges(tile, cityId, lod, tileSize, wet, ground, bridgeNet);
  if (bridges) out.bridges = { pos: bridges.pos, color: bridges.color, glow: bridges.glow };

  // ---------- Street lamps: both kerbs of main roads, one side of side streets ----------
  if (lod < 2) {
    const lamps: number[] = [];
    for (const road of roads) {
      if (lod === 1 && road.kind === 0 || road.deck > 0) continue;
      const pts = road.points;
      const spacing = road.kind === 2 ? 30 : road.kind === 1 ? 36 : 46;
      let carry = spacing * 0.5;
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const dx = pts[i + 2] - pts[i];
        const dz = pts[i + 3] - pts[i + 1];
        const len = Math.hypot(dx, dz);
        if (len < 0.5) continue;
        const nx = -dz / len;
        const nz = dx / len;
        const off = road.width * 0.5 + 1.2;
        for (let t = carry; t < len; t += spacing) {
          const x = pts[i] + (dx * t) / len;
          const z = pts[i + 1] + (dz * t) / len;
          // A lamp over the water belongs to a bridge deck, which lights its own.
          if (!wet(x + nx * off, z + nz * off)) lamps.push(x + nx * off, z + nz * off, road.kind, 0);
          if (road.kind > 0 && !wet(x - nx * off, z - nz * off)) lamps.push(x - nx * off, z - nz * off, road.kind, 0);
        }
        carry = (carry - len) % spacing;
        if (carry < 0) carry += spacing;
      }
    }
    if (bridges) lamps.push(...bridges.lamps);
    if (lamps.length) out.lights = new Float32Array(lamps);
  }

  // ---------- Buildings: one buffer for every LOD, drawn by one facade shader ----------
  const bld = buildingBuffers(tile, cityId, lod, ground);
  if (bld) out.buildings = bld;
  // Trees on near and mid tiles alike, so they never pop in as a tile sharpens.
  if (lod > 1) return out;

  // ---------- Trees (lush Garden City canopy in Bengaluru, Lutyens avenues in Delhi, palms in Dubai) ----------
  const rand = seeded(tile.tx * 73856093 ^ tile.tz * 19349663 ^ cityId.length * 83492791);
  const leafyTile = tileLeafy(cityId, tile.tx * tileSize, tile.tz * tileSize, tileSize);
  const maxTrees = cityId === "bengaluru" ? 560 : cityId === "delhi" ? 400 : 140;
  const treeSpots: number[] = [];

  const clearOfBuildings = (x: number, z: number) => {
    for (const b of tile.buildings) {
      const [x0, z0, x1, z1] = b.bbox;
      if (x >= x0 - 2 && x <= x1 + 2 && z >= z0 - 2 && z <= z1 + 2) return false;
    }
    return true;
  };

  for (const ring of tile.green) {
    if (treeSpots.length / 5 >= maxTrees * 0.68) break;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      if (ring[i] < x0) x0 = ring[i]; if (ring[i] > x1) x1 = ring[i];
      if (ring[i + 1] < z0) z0 = ring[i + 1]; if (ring[i + 1] > z1) z1 = ring[i + 1];
    }
    const count = Math.min(cityId === "dubai" ? 95 : 200, Math.floor(((x1 - x0) * (z1 - z0)) / (cityId === "dubai" ? 1400 : 300)));
    for (let k = 0; k < count && treeSpots.length / 5 < maxTrees * 0.68; k++) {
      const x = x0 + rand() * (x1 - x0);
      const z = z0 + rand() * (z1 - z0);
      if (pointInRingF32(x, z, ring) && clearOfBuildings(x, z) && !wet(x, z)) {
        treeSpots.push(x, z, 0.85 + rand() * 0.8, rand() * 6.283, Math.floor(rand() * 8));
      }
    }
  }

  const spacing = cityId === "bengaluru" ? 18 : cityId === "delhi" ? 22 : 34;
  for (const road of roads) {
    if (treeSpots.length / 5 >= maxTrees) break;
    if (cityId === "dubai" && road.kind === 0) continue;
    if (road.deck > 0) continue;
    const pts = road.points;
    for (let i = 0; i + 3 < pts.length && treeSpots.length / 5 < maxTrees; i += 2) {
      const dx = pts[i + 2] - pts[i], dz = pts[i + 3] - pts[i + 1];
      const len = Math.hypot(dx, dz);
      if (len < spacing) continue;
      for (let s = rand() * spacing; s < len && treeSpots.length / 5 < maxTrees; s += spacing) {
        const side = rand() < 0.5 ? -1 : 1;
        const off = road.width * 0.5 + 3.8;
        const x = pts[i] + (dx * s) / len + (-dz / len) * off * side;
        const z = pts[i + 1] + (dz * s) / len + (dx / len) * off * side;
        if (clearOfBuildings(x, z) && !wet(x, z)) {
          treeSpots.push(x, z, 0.8 + rand() * 0.55, rand() * 6.283, Math.floor(rand() * 8));
        }
      }
    }
  }

  // Leafy districts: an extra avenue row on both sides of every street there,
  // main roads included, from a budget and random stream of its own so the
  // trees placed above stay exactly where they were. Skips spots that already
  // have a tree close by.
  if (leafyTile) {
    const lrand = seeded(tile.tx * 19349663 ^ tile.tz * 73856093 ^ 0x5eed);
    const base = treeSpots.length;
    const cap = base / 5 + maxTrees;
    const step = spacing * 0.6;
    const near = (x: number, z: number) => {
      for (let k = 0; k < treeSpots.length; k += 5) {
        const ddx = treeSpots[k] - x, ddz = treeSpots[k + 1] - z;
        if (ddx * ddx + ddz * ddz < step * step * 0.25) return true;
      }
      return false;
    };
    for (const road of roads) {
      if (treeSpots.length / 5 >= cap) break;
      if (road.deck > 0) continue;
      const pts = road.points;
      if (pts.length < 4 || !inLeafy(cityId, pts[0], pts[1])) continue;
      for (let i = 0; i + 3 < pts.length && treeSpots.length / 5 < cap; i += 2) {
        const dx = pts[i + 2] - pts[i], dz = pts[i + 3] - pts[i + 1];
        const len = Math.hypot(dx, dz);
        if (len < step) continue;
        for (let s = lrand() * step; s < len && treeSpots.length / 5 < cap; s += step) {
          for (const side of [-1, 1]) {
            const off = road.width * 0.5 + 3.8;
            const x = pts[i] + (dx * s) / len + (-dz / len) * off * side;
            const z = pts[i + 1] + (dz * s) / len + (dx / len) * off * side;
            if (clearOfBuildings(x, z) && !wet(x, z) && !near(x, z)) {
              treeSpots.push(x, z, 0.95 + lrand() * 0.55, lrand() * 6.283, Math.floor(lrand() * 8));
            }
          }
        }
      }
    }
  }
  if (treeSpots.length) out.trees = new Float32Array(treeSpots);

  return out;
}
