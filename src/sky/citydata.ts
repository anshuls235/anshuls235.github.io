// Real cities from OpenStreetMap, prepared for tiled flight. Pure data work, no DOM:
// decodes the compact CityIndex, manages zero-allocation integer-keyed building/water
// collision grids as tiles stream in and out, and exposes hits(), roofAt(), isWater().
import type { Obstacle, Thermal } from "./glider";
import { groundAt as sampleGround, groundUnder, type GroundGrid } from "./ground";
import { decodeRle, type CityId, type CityIndex, type CityLandmark, type DecodedTile, type TileBuilding } from "./tileformat";

export type { CityId, CityIndex, CityLandmark, DecodedTile };

export interface Leg {
  from: [number, number];
  to: [number, number];
  /** Height that clears everything within reach of the leg, plus what the glide will cost. */
  depart: number;
}

export interface City {
  index: CityIndex;
  data: {
    id: CityId;
    name: string;
    half: [number, number];
    attribution: string;
  };
  breeze: { x: number; z: number };
  thermals: Thermal[];
  obstacles: Obstacle[];
  landmarks: CityLandmark[];
  tallest: number;
  legs: Leg[];
  sea: { cell: number; cols: number; rows: number; mask: Uint8Array } | null;
  tileSet: Set<string>;
  addTile(tile: DecodedTile): void;
  removeTile(tx: number, tz: number): void;
  hasTile(tx: number, tz: number): boolean;
  /** The land's height here (0 where the city has no ground grid). */
  groundAt(x: number, z: number): number;
  ground: GroundGrid | null;
  /** The city's bridge network file (bridges.bin), when it has one. */
  bridges: ArrayBuffer | null;
  hits(x: number, y: number, z: number): boolean;
  /** The highest roof within reach, as a world height (never below the ground here). */
  roofAt(x: number, z: number, radius: number): number;
  isWater(x: number, z: number): boolean;
}

export const BREEZE: Record<CityId, { x: number; z: number }> = {
  dubai: { x: 3.2, z: 3.2 }, // the afternoon sea breeze, off the Gulf to the north-west
  bengaluru: { x: 3, z: 0.6 }, // the westerly that keeps the Garden City mild
  delhi: { x: 2.2, z: 1.6 }, // the dry north-westerly
};

export function pointInRing(x: number, z: number, ring: ArrayLike<number>, offset = 0) {
  let inside = false;
  for (let i = offset, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i];
    const zi = ring[i + 1];
    const xj = ring[j];
    const zj = ring[j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

interface TileCollision {
  buildings: TileBuilding[];
  /** Where each building stands (see groundUnder). */
  bases: Float32Array;
  grid: Map<number, number[]>;
  water: Float32Array[];
  islands: Float32Array[];
}

const CELL = 50;
// Pack signed 16-bit integer grid coords into a single 32-bit SMI (zero string GC!)
const packKey = (a: number, b: number) => (((a + 16384) & 0x7fff) << 15) | ((b + 16384) & 0x7fff);

export function prepareCity(index: CityIndex, ground: GroundGrid | null = null, bridges: ArrayBuffer | null = null): City {
  const groundAt = (x: number, z: number) => sampleGround(ground, x, z);
  const lmBase = index.landmarks.map((lm) => groundAt(lm.x, lm.z));
  // The autopilot's legs were planned over flat ground: lift each by the highest land under it.
  for (const leg of index.legs) {
    let top = 0;
    for (let t = 0; t <= 1; t += 0.05) top = Math.max(top, groundAt(leg.from[0] + (leg.to[0] - leg.from[0]) * t, leg.from[1] + (leg.to[1] - leg.from[1]) * t));
    leg.depart += top;
  }
  const sea = index.sea
    ? {
        cell: index.sea.cell,
        cols: index.sea.cols,
        rows: index.sea.rows,
        mask: decodeRle(index.sea.rle, index.sea.cols * index.sea.rows),
      }
    : null;

  const obstacles: Obstacle[] = [];
  for (let i = 0; i + 4 < index.obstacles.length; i += 5) {
    obstacles.push({
      x: index.obstacles[i],
      z: index.obstacles[i + 1],
      w: index.obstacles[i + 2],
      d: index.obstacles[i + 3],
      h: index.obstacles[i + 4],
      base: groundAt(index.obstacles[i], index.obstacles[i + 1]),
    });
  }

  const tileSize = index.tileSize;
  const tileSet = new Set<string>(index.tiles);
  const loaded = new Map<number, TileCollision>();

  function addTile(tile: DecodedTile) {
    const tKey = packKey(tile.tx, tile.tz);
    if (loaded.has(tKey)) return;
    const grid = new Map<number, number[]>();
    tile.buildings.forEach((b, i) => {
      const [x0, z0, x1, z1] = b.bbox;
      for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) {
        for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
          const ck = packKey(gx, gz);
          let list = grid.get(ck);
          if (!list) {
            list = [];
            grid.set(ck, list);
          }
          list.push(i);
        }
      }
    });
    loaded.set(tKey, {
      buildings: tile.buildings,
      bases: Float32Array.from(tile.buildings, (b) => groundUnder(ground, b.ring)),
      grid,
      water: tile.water,
      islands: tile.islands,
    });
  }

  function removeTile(tx: number, tz: number) {
    loaded.delete(packKey(tx, tz));
  }

  function hasTile(tx: number, tz: number) {
    return loaded.has(packKey(tx, tz));
  }

  function hits(x: number, y: number, z: number): boolean {
    for (let l = 0; l < index.landmarks.length; l++) {
      const lm = index.landmarks[l];
      if (lm.kind === "stadium") {
        // The stands and their roof stand all round; the pitch in the middle is open sky.
        const r = Math.hypot(x - lm.x, z - lm.z);
        if (r > lm.radius * 0.74 && r < lm.radius && y - lmBase[l] < 33) return true;
        continue;
      }
      if (lm.kind === "connaught") {
        // Connaught Place: the ring of low blocks round Central Park (the park and
        // its flag are open to fly over)
        const r = Math.hypot(x - lm.x, z - lm.z);
        if (lm.depth && r >= lm.depth && r <= lm.radius && y - lmBase[l] < 20) return true;
        continue;
      }
      const ly = y - lmBase[l];
      if (lm.kind === "frame") {
        // Dubai Frame: two legs, the bridge on top and the low gallery at the
        // foot, with the picture opening between them free to fly through
        if (ly >= lm.height) continue;
        const c = Math.cos(lm.yaw ?? 0);
        const s = Math.sin(lm.yaw ?? 0);
        const dx = x - lm.x;
        const dz = z - lm.z;
        const u = Math.abs(dx * c - dz * s);
        const w = Math.abs(dx * s + dz * c);
        const half = lm.radius;
        if (w <= 8.5 && u <= half && (ly < 9 || ly > lm.height - 11.5 || u >= half - 10)) return true;
        continue;
      }
      if (lm.kind === "twin") {
        // Emirates Towers: a tower either side, the low Boulevard between them
        if (ly >= lm.height) continue;
        const c = Math.cos(lm.yaw ?? 0);
        const s = Math.sin(lm.yaw ?? 0);
        const dx = x - lm.x;
        const dz = z - lm.z;
        const u = dx * c - dz * s;
        const w = dx * s + dz * c;
        const r = lm.radius * 0.5;
        if ((Math.abs(u) - lm.radius) ** 2 + w * w <= r * r) return true;
        if (ly < 11 && Math.abs(u) <= lm.radius && Math.abs(w) <= 20) return true;
        continue;
      }
      if (lm.kind === "block") {
        // A long low range (the Secretariat blocks): the four-storey body, and the
        // central tower and dome rising from its middle
        if (ly >= lm.height) continue;
        const dx = x - lm.x;
        const dz = z - lm.z;
        if (Math.abs(dx) <= lm.radius && Math.abs(dz) <= (lm.depth ?? lm.radius * 0.3) && (ly < lm.height * 0.42 || dx * dx + dz * dz < 196)) return true;
        continue;
      }
      if (ly < lm.height) {
        const dx = x - lm.x;
        const dz = z - lm.z;
        const frac = Math.max(0, ly / lm.height);
        const r =
          lm.kind === "burj" || lm.kind === "spire" || lm.kind === "twist"
            ? lm.radius * (1 - frac * 0.72)
            : lm.radius * 0.65;
        if (dx * dx + dz * dz <= r * r) return true;
      }
    }
    const tx = Math.floor(x / tileSize);
    const tz = Math.floor(z / tileSize);
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    const ck = packKey(gx, gz);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const tc = loaded.get(packKey(tx + dx, tz + dz));
        if (!tc) continue;
        const list = tc.grid.get(ck);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const b = tc.buildings[list[k]];
          if (y < tc.bases[list[k]] + b.height && x >= b.bbox[0] && x <= b.bbox[2] && z >= b.bbox[1] && z <= b.bbox[3] && pointInRing(x, z, b.ring, 0)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  function roofAt(x: number, z: number, radius: number): number {
    let top = groundAt(x, z);
    for (let l = 0; l < index.landmarks.length; l++) {
      const lm = index.landmarks[l];
      if (Math.hypot(x - lm.x, z - lm.z) <= radius + lm.radius) {
        if (lmBase[l] + lm.height > top) top = lmBase[l] + lm.height;
      }
    }
    const minTx = Math.floor((x - radius) / tileSize) - 1;
    const maxTx = Math.floor((x + radius) / tileSize) + 1;
    const minTz = Math.floor((z - radius) / tileSize) - 1;
    const maxTz = Math.floor((z + radius) / tileSize) + 1;
    const r2 = radius * radius;
    const gx0 = Math.floor((x - radius) / CELL);
    const gx1 = Math.floor((x + radius) / CELL);
    const gz0 = Math.floor((z - radius) / CELL);
    const gz1 = Math.floor((z + radius) / CELL);

    for (let tx = minTx; tx <= maxTx; tx++) {
      for (let tz = minTz; tz <= maxTz; tz++) {
        const tc = loaded.get(packKey(tx, tz));
        if (!tc) continue;
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gz = gz0; gz <= gz1; gz++) {
            const list = tc.grid.get(packKey(gx, gz));
            if (!list) continue;
            for (let k = 0; k < list.length; k++) {
              const b = tc.buildings[list[k]];
              const roof = tc.bases[list[k]] + b.height;
              if (roof <= top) continue;
              const dx = Math.max(b.bbox[0] - x, 0, x - b.bbox[2]);
              const dz = Math.max(b.bbox[1] - z, 0, z - b.bbox[3]);
              if (dx * dx + dz * dz <= r2) top = roof;
            }
          }
        }
      }
    }
    return top;
  }

  function isWater(x: number, z: number): boolean {
    if (sea) {
      const c = Math.floor((x + index.half[0]) / sea.cell);
      const r = Math.floor((z + index.half[1]) / sea.cell);
      if (c >= 0 && r >= 0 && c < sea.cols && r < sea.rows && sea.mask[r * sea.cols + c]) return true;
    }
    const tx = Math.floor(x / tileSize);
    const tz = Math.floor(z / tileSize);
    const tc = loaded.get(packKey(tx, tz));
    if (!tc) return false;
    return tc.water.some((w) => pointInRing(x, z, w)) && !tc.islands.some((w) => pointInRing(x, z, w));
  }

  return {
    index,
    data: {
      id: index.id,
      name: index.name,
      half: index.half,
      attribution: index.attribution,
    },
    breeze: { ...BREEZE[index.id] }, // live wind may replace it, so each city keeps its own copy
    thermals: index.thermals.map((t) => ({ ...t, base: groundAt(t.x, t.z) })),
    obstacles,
    landmarks: index.landmarks,
    tallest: index.tallest,
    legs: index.legs,
    sea,
    tileSet,
    addTile,
    removeTile,
    hasTile,
    groundAt,
    ground,
    bridges,
    hits,
    roofAt,
    isWater,
  };
}
