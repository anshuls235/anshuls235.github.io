// Converts OpenStreetMap extracts (Overpass JSON, `out tags geom`) into
// tiled binary city maps (SKY1) + index.json for the glider game.
// Run: node --import tsx scripts/build-cities.ts <osm-dir> [dubai|bengaluru|delhi] [--postcards-only]
// Data © OpenStreetMap contributors, ODbL. The output keeps that attribution.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { buildBridgeFile } from "./build-bridges";
import { pickPostcards, type PostcardPick } from "./postcards";
import {
  TILE_SIZE,
  TILE_ROADS_TAGGED,
  ROAD_TUNNEL,
  encodeTile,
  encodeRle,
  type CityId,
  type CityIndex,
  type CityLandmark,
  type LandmarkKind,
  type TileBuildingInput,
  type TileInput,
  type TileRailInput,
  type TileRoadInput,
} from "../src/sky/tileformat";

type LatLon = { lat: number; lon: number };
interface Element {
  type: "way" | "relation" | "node";
  id?: number;
  tags?: Record<string, string>;
  geometry?: LatLon[];
  members?: { role: string; geometry?: LatLon[] }[];
}

interface LandmarkSpec {
  name: string;
  lat: number;
  lon: number;
  height: number;
  radius: number;
  kind: LandmarkKind;
  color: number;
  yaw?: number;
  /** Half depth of a long "block" landmark; radius is then its half length. */
  depth?: number;
  /** Keep underlying OSM buildings (e.g. around Connaught Place / Stadium) if false */
  clearFootprint?: boolean;
  /** Clear OSM footprints this far from the centre, when the model spans more than its radius. */
  clearRadius?: number;
  /** Clear only footprints up to this height (taller ones under the model stay as they are). */
  clearMaxHeight?: number;
  /** Other footprints to clear, by a point inside them: [lat, lon, radius in metres]. */
  clearAlso?: [number, number, number][];
  /** Footprints nearby with no height in the data that the size-based guess makes far too tall,
   * by a point inside them: [lat, lon, radius in metres, height to use]. */
  lowerAlso?: [number, number, number, number][];
}

interface Spec {
  id: CityId;
  name: string;
  /** Largest area fetched [s, w, n, e]; the map is this, cut to the city's own boundary. */
  bounds: [number, number, number, number];
  /** Which administrative area is the city: matched by name and size (km²). */
  boundary: { name: RegExp; minKm2: number; maxKm2: number };
  /** Exact scenic launch point [lat, lon, headingDeg]. */
  spawnLatLon: [number, number, number];
  /** Facade styles: 0 glass tower, 1 residential tower, 2 office glass, 3 Indian mid-rise. */
  style: (h: number, area: number, tags: Record<string, string>, r: number) => number;
  /**
   * Height for a building that OpenStreetMap gives no height, no floor count, no
   * tagged building parts and too few tagged neighbours to learn from. Kept low
   * on purpose: towers come from the data, never from a guess about a place.
   */
  fallback: (area: number, tags: Record<string, string>, r: number) => number;
  landmarks: LandmarkSpec[];
}

export const SPECS: Spec[] = [
  {
    id: "dubai",
    name: "Dubai",
    bounds: [24.96, 54.98, 25.31, 55.44], // Jebel Ali to Deira and Mirdif, not the inland desert
    boundary: { name: /^Dubai( Emirate)?$|Emirate of Dubai/i, minKm2: 1500, maxKm2: 8000 }, // the OSM outline takes in sea, about 7,200 km2
    spawnLatLon: [25.0755, 55.1315, 44], // Right off JBR/Marina entrance facing NE into Marina supertalls, Palm, Burj Al Arab & Burj Khalifa!
    style: (h, _a, t, r) => (h > 65 ? (r < 0.62 || /office|commercial|hotel/.test(t.building ?? "") ? 0 : 1) : h > 28 ? (r < 0.45 ? 2 : 1) : 1),
    fallback: (area, t, r) => {
      if (/house|villa|garage|roof|shed/.test(t.building ?? "")) return 8 + r * 4;
      return area > 2000 ? 22 + r * 35 : area > 800 ? 12 + r * 14 : 8 + r * 6;
    },
    landmarks: [
      { name: "Burj Khalifa", lat: 25.1972, lon: 55.2744, height: 828, radius: 58, kind: "burj", color: 0xd6e4f0 },
      { name: "Burj Al Arab", lat: 25.1412, lon: 55.1852, height: 321, radius: 42, kind: "sail", color: 0xf8f6f0, yaw: 0.6 },
      { name: "Ain Dubai", lat: 25.08, lon: 55.1238, height: 250, radius: 36, kind: "wheel", color: 0xf5f5f2, yaw: 0.7, clearRadius: 60 },
      { name: "Cayan Tower", lat: 25.0869, lon: 55.1453, height: 306, radius: 24, kind: "twist", color: 0xc5d6e6 },
      // on its own outline in the map data (it stood 280 m east of it before, beside the real tower's plain box)
      { name: "Princess Tower", lat: 25.088646, lon: 55.146772, height: 413, radius: 25, kind: "spire", color: 0xd0e0ee, clearRadius: 20 },
      { name: "Atlantis The Palm", lat: 25.1304, lon: 55.1171, height: 98, radius: 75, kind: "atlantis", color: 0xe8b49a, yaw: -0.75 },
      { name: "Museum of the Future", lat: 25.2032, lon: 55.2815, height: 78, radius: 44, kind: "torus", color: 0xdde5ec, yaw: 0.5 },
      { name: "JW Marriott Marquis", lat: 25.1857, lon: 55.258, height: 355, radius: 26, kind: "spire", color: 0xaec4d8, clearRadius: 60 },
      // placed and sized from their outlines in the map data (scripts/blender/india_landmarks.py); the
      // second clear drops a 170 m block beside the Frame that the data has by mistake (Zabeel Park is open lawn)
      { name: "Dubai Frame", lat: 25.235455, lon: 55.300367, height: 150, radius: 46.5, kind: "frame", color: 0xd2a548, yaw: -0.375, clearRadius: 50, clearAlso: [[25.23473, 55.3012, 20]],
        lowerAlso: [[25.234324, 55.299990, 30, 12]] }, // the round park building beside it came out 51 m tall; Zabeel Park is low
      // the two towers and the Boulevard between them; the complex's other outlines carry the towers' heights by mistake
      { name: "Emirates Towers", lat: 25.2176, lon: 55.283, height: 355, radius: 63, kind: "twin", color: 0xc8ccd0, clearRadius: 150 },
      // Dubai Marina's crowned towers, each on its own outline in the map data (scripts/blender/dubai-footprints.json)
      { name: "Marina 101", lat: 25.089024, lon: 55.148609, height: 425, radius: 26, kind: "spire", color: 0xc8d2da, clearRadius: 20 },
      { name: "23 Marina", lat: 25.089707, lon: 55.150726, height: 393, radius: 26, kind: "spire", color: 0xc8d2da, clearRadius: 20 },
      { name: "Elite Residence", lat: 25.089519, lon: 55.147896, height: 381, radius: 22, kind: "spire", color: 0x9fb6cc, clearRadius: 20 },
      { name: "The Marina Torch", lat: 25.087962, lon: 55.147436, height: 352, radius: 24, kind: "spire", color: 0xb89f86, clearRadius: 20 },
      // Downtown: the origin is the tower at the east end of the hotel's outline; the second clear takes the podium
      { name: "Address Downtown", lat: 25.194002, lon: 55.279096, height: 306, radius: 30, kind: "spire", color: 0xc8d2da, clearRadius: 12,
        clearAlso: [[25.194288, 55.278609, 25]] },
    ],
  },
  {
    id: "bengaluru",
    name: "Bengaluru",
    bounds: [12.82, 77.45, 13.15, 77.8],
    boundary: { name: /Bengaluru|Bangalore/i, minKm2: 400, maxKm2: 1500 },
    spawnLatLon: [12.9742, 77.6055, -72], // MG Road / Chinnaswamy looking straight across Cubbon Park at Red High Court, Vidhana Soudha & UB City!
    style: (h, _a, t, r) => (h > 28 ? (r < 0.65 ? 2 : 0) : /commercial|office|retail/.test(t.building ?? "") && r < 0.5 ? 2 : 3),
    fallback: (area, _t, r) => (area > 2200 ? 18 + r * 22 : area > 550 ? 10 + r * 11 : 6 + r * 6),
    landmarks: [
      { name: "Vidhana Soudha", lat: 12.9796, lon: 77.5907, height: 52, radius: 75, kind: "vidhana", color: 0xf0eadc, yaw: 0.35, clearRadius: 100 },
      { name: "Karnataka High Court", lat: 12.9776, lon: 77.5928, height: 24, radius: 58, kind: "highcourt", color: 0xb83b2b, yaw: 0.35 },
      { name: "Chinnaswamy Stadium", lat: 12.9788, lon: 77.5996, height: 34, radius: 106, kind: "stadium", color: 0xf2efe9, clearRadius: 108 },
      { name: "UB City", lat: 12.971862, lon: 77.595687, height: 123, radius: 25, kind: "spire", color: 0xdccbb2, clearRadius: 20 }, // UB Tower, on its own outline
      // (The Public Utility Building is left to the map data: its own 106 m outline stands at
      // 12.97417, 77.60982, where it really is; a stand-in tower 230 m east of it was removed.)
      { name: "St Mark's Cathedral", lat: 12.976035, lon: 77.600361, height: 24, radius: 26, kind: "highcourt", color: 0xd6d1c6, clearRadius: 12 },
      // placed and sized from their footprints in the map data (scripts/blender/india_landmarks.py)
      { name: "Bangalore Palace", lat: 12.998585, lon: 77.591983, height: 26, radius: 48, kind: "highcourt", color: 0xb7ab95, yaw: -0.7, clearRadius: 50 },
      { name: "St Mary's Basilica", lat: 12.984409, lon: 77.604226, height: 49, radius: 20, kind: "spire", color: 0xd6d1c6, yaw: -0.13, clearRadius: 22 },
    ],
  },
  {
    id: "delhi",
    name: "Delhi",
    bounds: [28.4, 76.83, 28.89, 77.35],
    boundary: { name: /Delhi/i, minKm2: 1200, maxKm2: 1800 }, // the NCT only, no NCR towns
    spawnLatLon: [28.6126, 77.2368, -88], // East of India Gate looking straight through the Arch down Kartavya Path to Rashtrapati Bhavan & CP!
    style: (h, _a, t, r) => (h > 30 ? (r < 0.7 ? 2 : 0) : /commercial|office/.test(t.building ?? "") && r < 0.45 ? 2 : r < 0.35 ? 1 : 3),
    fallback: (area, t, r) => (/office|commercial/.test(t.building ?? "") || area > 2800 ? 22 + r * 28 : area > 850 ? 12 + r * 12 : 8 + r * 6),
    landmarks: [
      { name: "India Gate", lat: 28.6129, lon: 77.2295, height: 44, radius: 28, kind: "indiagate", color: 0xd99b66 },
      { name: "Rashtrapati Bhavan", lat: 28.6143, lon: 77.1994, height: 58, radius: 95, kind: "rashtrapati", color: 0xc97b53, clearRadius: 110 },
      { name: "Parliament House", lat: 28.6172, lon: 77.2082, height: 30, radius: 82, kind: "parliament", color: 0xd8a878, clearRadius: 92 },
      { name: "New Parliament House", lat: 28.617091, lon: 77.209969, height: 40, radius: 80, kind: "parliament", color: 0xd8a878, clearRadius: 70 },
      // The Secretariat (1931): the model's origin is its dome; the plan is the map outline
      { name: "North Block", lat: 28.615174, lon: 77.205782, height: 60, radius: 178, depth: 70, kind: "block", color: 0xd2ab7d, clearRadius: 60 },
      { name: "South Block", lat: 28.612921, lon: 77.205661, height: 60, radius: 182, depth: 70, kind: "block", color: 0xd2ab7d, clearRadius: 60 },
      // Connaught Place: centred on Central Park as the map's own rings of blocks have it
      // (it stood 130 m south before). The model is every block up to 25 m from the map
      // data; taller buildings among them stay as the map has them.
      { name: "Connaught Place", lat: 28.63267, lon: 77.21984, height: 63, radius: 318, depth: 145, kind: "connaught", color: 0xf5f2ea, clearRadius: 318, clearMaxHeight: 25 },
      { name: "Jama Masjid", lat: 28.6507, lon: 77.2334, height: 44, radius: 55, kind: "mosque", color: 0xc45c44, clearRadius: 75 },
      // the model's origin is the Lahori Gate; its walls, gates and palaces replace their outlines in the map data
      { name: "Red Fort", lat: 28.655897, lon: 77.238723, height: 33, radius: 30, kind: "redfort", color: 0xb54434, clearRadius: 8,
        clearAlso: [
          [28.659174, 77.240945, 8], [28.653274, 77.239044, 8], [28.652533, 77.242818, 8], [28.655947, 77.23827, 8],
          [28.652229, 77.240167, 8], [28.651788, 77.240073, 8], [28.654524, 77.243422, 6], [28.656471, 77.243576, 6],
          [28.656127, 77.243645, 6], [28.655679, 77.243527, 6], [28.65678, 77.243492, 6], [28.656848, 77.243142, 6],
          [28.658507, 77.243734, 6], [28.655721, 77.242351, 6],
        ] },
      { name: "Humayun's Tomb", lat: 28.5933, lon: 77.2507, height: 47, radius: 52, kind: "tomb", color: 0xc86448, clearRadius: 62 },
      { name: "Lotus Temple", lat: 28.5535, lon: 77.2588, height: 35, radius: 45, kind: "tomb", color: 0xeeeae1, clearRadius: 60 },
      { name: "Qutub Minar", lat: 28.5245, lon: 77.1855, height: 73, radius: 26, kind: "spire", color: 0xb0603f, clearRadius: 40 },
      { name: "Civic Centre", lat: 28.6426, lon: 77.2275, height: 112, radius: 24, kind: "spire", color: 0xa8bcc9 },
      // placed and sized from their footprints and roads in the map data (scripts/blender/india_landmarks.py)
      { name: "Signature Bridge", lat: 28.7053, lon: 77.234, height: 165, radius: 28, kind: "spire", color: 0xe4e8ec, yaw: -0.33, clearFootprint: false },
      { name: "Akshardham", lat: 28.612519, lon: 77.277324, height: 43, radius: 40, kind: "tomb", color: 0xd39a82, yaw: 0.52, clearRadius: 45 },
      { name: "Safdarjung's Tomb", lat: 28.589233, lon: 77.210607, height: 33, radius: 30, kind: "tomb", color: 0xd2ab7d, yaw: 0.06, clearRadius: 25 },
      { name: "Gurdwara Bangla Sahib", lat: 28.62636, lon: 77.209133, height: 30, radius: 30, kind: "tomb", color: 0xf3f1ec, yaw: -0.56, clearRadius: 30, clearAlso: [[28.626812, 77.208365, 12]] }, // also the compound outline drawn as a block over the sarovar
    ],
  },
];

const ROADS: Record<string, { width: number; kind: number }> = {
  motorway: { width: 24, kind: 2 },
  trunk: { width: 20, kind: 2 },
  primary: { width: 15, kind: 2 },
  secondary: { width: 12, kind: 1 },
  tertiary: { width: 10, kind: 1 },
  motorway_link: { width: 9, kind: 1 },
  trunk_link: { width: 9, kind: 1 },
  primary_link: { width: 8, kind: 1 },
  residential: { width: 7, kind: 0 },
  unclassified: { width: 7, kind: 0 },
};

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

function metres(tag?: string) {
  if (!tag) return NaN;
  const n = parseFloat(tag.replace(",", "."));
  return /ft|'/.test(tag) ? n * 0.3048 : n;
}

function area(ring: number[][]) {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    a += x1 * z2 - x2 * z1;
  }
  return a / 2;
}

/** Height that OpenStreetMap states for a building or part, from its height or floor count. */
export function taggedHeight(t: Record<string, string>) {
  const h = metres(t.height);
  if (Number.isFinite(h) && h > 2) return h;
  const levels = Number(t["building:levels"]);
  if (levels > 0) return levels * 3.4 + 3 + (Number(t["roof:levels"]) > 0 ? Number(t["roof:levels"]) * 2.5 : 0);
  return NaN;
}

function insideRing(x: number, z: number, ring: number[][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Building types that stay low whatever stands around them. */
const LOW_TYPES = /^(house|detached|semidetached_house|terrace|villa|bungalow|garage|garages|shed|hut|cabin|warehouse|industrial|retail|supermarket|school|kindergarten|mosque|church|temple|service|kiosk|carport|farm_auxiliary|static_caravan)$/;

/**
 * Learns heights from the map data itself. Tagged building parts give an outline
 * its real height, and an untagged building takes the median height of tagged
 * buildings of a similar footprint within 180 m.
 */
export class HeightModel {
  private cell = 180;
  private known = new Map<string, { x: number; z: number; h: number; a: number }[]>();
  private parts = new Map<string, { x: number; z: number; h: number }[]>();
  private key(x: number, z: number) {
    return `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
  }
  addKnown(x: number, z: number, h: number, a: number) {
    const k = this.key(x, z);
    (this.known.get(k) ?? this.known.set(k, []).get(k)!).push({ x, z, h, a });
  }
  addPart(x: number, z: number, h: number) {
    const k = this.key(x, z);
    (this.parts.get(k) ?? this.parts.set(k, []).get(k)!).push({ x, z, h });
  }
  private near<T extends { x: number; z: number }>(grid: Map<string, T[]>, x0: number, z0: number, x1: number, z1: number) {
    const out: T[] = [];
    for (let i = Math.floor(x0 / this.cell); i <= Math.floor(x1 / this.cell); i++)
      for (let j = Math.floor(z0 / this.cell); j <= Math.floor(z1 / this.cell); j++) out.push(...(grid.get(`${i},${j}`) ?? []));
    return out;
  }
  /** Tallest tagged part standing inside the outline, or NaN. */
  partsHeight(ring: number[][], x0: number, z0: number, x1: number, z1: number) {
    let best = NaN;
    for (const p of this.near(this.parts, x0, z0, x1, z1)) if (insideRing(p.x, p.z, ring) && !(p.h <= best)) best = p.h;
    return best;
  }
  /** Median height of tagged neighbours with a similar footprint, or NaN when fewer than three. */
  neighbourHeight(x: number, z: number, a: number) {
    const r = this.cell;
    const hs = this.near(this.known, x - r, z - r, x + r, z + r)
      .filter((b) => Math.hypot(b.x - x, b.z - z) <= r && b.a >= a / 3 && b.a <= a * 3)
      .map((b) => b.h)
      .sort((p, q) => p - q);
    return hs.length >= 3 ? hs[hs.length >> 1] : NaN;
  }
}

/** Ramer–Douglas–Peucker in metres. */
function simplify(points: number[][], tolerance: number): number[][] {
  if (points.length < 4) return points;
  const [a, b] = [points[0], points.at(-1)!];
  let max = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, pz] = points[i];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const d = Math.abs(dz * px - dx * pz + b[0] * a[1] - b[1] * a[0]) / len;
    if (d > max) [max, index] = [d, i];
  }
  if (max <= tolerance) return [a, b];
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}

/** Sutherland–Hodgman polygon clip against axis-aligned rectangle [minX, minZ, maxX, maxZ]. */
function clipPolygonRect(ring: number[][], minX: number, minZ: number, maxX: number, maxZ: number): number[][] {
  let pts = ring;
  const clipEdge = (inside: (p: number[]) => boolean, intersect: (a: number[], b: number[]) => number[]) => {
    const out: number[][] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const aIn = inside(a);
      const bIn = inside(b);
      if (aIn && bIn) out.push(b);
      else if (aIn && !bIn) out.push(intersect(a, b));
      else if (!aIn && bIn) out.push(intersect(a, b), b);
    }
    pts = out;
  };
  clipEdge((p) => p[0] >= minX, (a, b) => [minX, a[1] + ((b[1] - a[1]) * (minX - a[0])) / (b[0] - a[0] || 1e-9)]);
  if (pts.length < 3) return [];
  clipEdge((p) => p[0] <= maxX, (a, b) => [maxX, a[1] + ((b[1] - a[1]) * (maxX - a[0])) / (b[0] - a[0] || 1e-9)]);
  if (pts.length < 3) return [];
  clipEdge((p) => p[1] >= minZ, (a, b) => [a[0] + ((b[0] - a[0]) * (minZ - a[1])) / (b[1] - a[1] || 1e-9), minZ]);
  if (pts.length < 3) return [];
  clipEdge((p) => p[1] <= maxZ, (a, b) => [a[0] + ((b[0] - a[0]) * (maxZ - a[1])) / (b[1] - a[1] || 1e-9), maxZ]);
  return pts.length >= 3 ? pts : [];
}

/** Clip a polyline to a rectangle, returning 0 or more clipped sub-polylines. */
function clipPolylineRect(line: number[][], minX: number, minZ: number, maxX: number, maxZ: number): number[][][] {
  const out: number[][][] = [];
  let cur: number[][] = [];
  const code = (x: number, z: number) =>
    (x < minX ? 1 : x > maxX ? 2 : 0) | (z < minZ ? 4 : z > maxZ ? 8 : 0);

  for (let i = 0; i + 1 < line.length; i++) {
    let [x0, z0] = line[i];
    let [x1, z1] = line[i + 1];
    let c0 = code(x0, z0);
    let c1 = code(x1, z1);
    let accept = false;
    while (true) {
      if (!(c0 | c1)) {
        accept = true;
        break;
      }
      if (c0 & c1) break;
      const cOut = c0 || c1;
      let x = 0;
      let z = 0;
      if (cOut & 8) {
        x = x0 + ((x1 - x0) * (maxZ - z0)) / (z1 - z0 || 1e-9);
        z = maxZ;
      } else if (cOut & 4) {
        x = x0 + ((x1 - x0) * (minZ - z0)) / (z1 - z0 || 1e-9);
        z = minZ;
      } else if (cOut & 2) {
        z = z0 + ((z1 - z0) * (maxX - x0)) / (x1 - x0 || 1e-9);
        x = maxX;
      } else {
        z = z0 + ((z1 - z0) * (minX - x0)) / (x1 - x0 || 1e-9);
        x = minX;
      }
      if (cOut === c0) {
        x0 = x; z0 = z; c0 = code(x0, z0);
      } else {
        x1 = x; z1 = z; c1 = code(x1, z1);
      }
    }
    if (accept) {
      if (!cur.length) {
        cur.push([x0, z0], [x1, z1]);
      } else {
        const last = cur.at(-1)!;
        if (Math.hypot(last[0] - x0, last[1] - z0) < 0.5) cur.push([x1, z1]);
        else {
          if (cur.length >= 2) out.push(cur);
          cur = [[x0, z0], [x1, z1]];
        }
      }
    } else if (cur.length >= 2) {
      out.push(cur);
      cur = [];
    } else {
      cur = [];
    }
  }
  if (cur.length >= 2) out.push(cur);
  return out;
}

export function pointInFlatRing(x: number, z: number, ring: number[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i], zi = ring[i + 1];
    const xj = ring[j], zj = ring[j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function floodSeaMask(half: [number, number], coastLines: number[][][], seaSeed: [number, number]) {
  const cell = 10; // 10 m grid -> preserves narrow 35 m Marina canal mouths & Palm Jumeirah fronds!
  const cols = Math.ceil((half[0] * 2) / cell);
  const rows = Math.ceil((half[1] * 2) / cell);
  const wall = new Uint8Array(cols * rows);
  const toCell = (x: number, z: number) => [Math.floor((x + half[0]) / cell), Math.floor((z + half[1]) / cell)];
  for (const line of coastLines) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i];
      const [bx, bz] = line[i + 1];
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / (cell * 0.45)) + 1;
      let prevC = -1, prevR = -1;
      for (let s = 0; s <= steps; s++) {
        const [c, r] = toCell(ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps);
        if (c >= 0 && r >= 0 && c < cols && r < rows) wall[r * cols + c] = 1;
        // 4-connected corner bridge so diagonal steps never leak without bloating wall width to 32 m
        if (prevC >= 0 && c !== prevC && r !== prevR) {
          if (prevC >= 0 && r >= 0 && prevC < cols && r < rows) wall[r * cols + prevC] = 1;
        }
        prevC = c; prevR = r;
      }
    }
  }
  const mask = new Uint8Array(cols * rows);
  const [sc, sr] = toCell(seaSeed[0], seaSeed[1]);
  const stack: number[] = [];
  if (sc >= 0 && sr >= 0 && sc < cols && sr < rows) stack.push(sr * cols + sc);
  while (stack.length) {
    const i = stack.pop()!;
    if (mask[i] || wall[i]) continue;
    mask[i] = 1;
    const c = i % cols;
    const r = (i - c) / cols;
    if (c > 0) stack.push(i - 1);
    if (c < cols - 1) stack.push(i + 1);
    if (r > 0) stack.push(i - cols);
    if (r < rows - 1) stack.push(i + cols);
  }
  for (let i = 0; i < mask.length; i++) {
    if (wall[i] && (mask[i - 1] || mask[i + 1] || mask[i - cols] || mask[i + cols])) mask[i] = 2;
  }
  for (let i = 0; i < mask.length; i++) if (mask[i] === 2) mask[i] = 1;
  return { cell, cols, rows, mask };
}

export interface FlightBuilding {
  h: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** Thermal sites and the autopilot's tour between them, from the city's roofs and water. */
export function planFlight(
  spec: Spec,
  half: [number, number],
  spawnX: number,
  spawnZ: number,
  spawnHeading: number,
  allBuildings: FlightBuilding[],
  isWater: (x: number, z: number) => boolean,
  tallest: number,
) {
  // Spatial roof grid for thermals + autopilot legs
  const GRID = 80;
  const bGrid = new Map<string, number[]>();
  allBuildings.forEach((b, idx) => {
    for (let gx = Math.floor(b.x0 / GRID); gx <= Math.floor(b.x1 / GRID); gx++) {
      for (let gz = Math.floor(b.z0 / GRID); gz <= Math.floor(b.z1 / GRID); gz++) {
        const k = `${gx},${gz}`;
        if (!bGrid.has(k)) bGrid.set(k, []);
        bGrid.get(k)!.push(idx);
      }
    }
  });
  const roofAt = (x: number, z: number, radius: number) => {
    let top = 0;
    const seen = new Set<number>();
    for (let gx = Math.floor((x - radius) / GRID); gx <= Math.floor((x + radius) / GRID); gx++) {
      for (let gz = Math.floor((z - radius) / GRID); gz <= Math.floor((z + radius) / GRID); gz++) {
        for (const i of bGrid.get(`${gx},${gz}`) ?? []) {
          if (seen.has(i)) continue;
          seen.add(i);
          const b = allBuildings[i];
          const dx = Math.max(b.x0 - x, 0, x - b.x1);
          const dz = Math.max(b.z0 - z, 0, z - b.z1);
          if (dx * dx + dz * dz <= radius * radius) top = Math.max(top, b.h);
        }
      }
    }
    return top;
  };


  // Exact breeze matching src/sky/citydata.ts so thermalCore(t0, launchY) lands right on (spawnX, spawnZ)!
  const CITY_BREEZE: Record<CityId, [number, number]> = {
    dubai: [3.2, 3.2],
    bengaluru: [3, 0.6],
    delhi: [2.2, 1.6],
  };
  const [bx, bz] = CITY_BREEZE[spec.id];
  const t0Strength = 4.8;
  // Target scenic launch altitude (~240 m in Dubai Marina, ~175 m in Bengaluru & Delhi)
  const targetLaunchY = Math.max(spec.id === "dubai" ? 245 : 175, roofAt(spawnX, spawnZ, 75) + 55);
  const rise0 = targetLaunchY / t0Strength;
  const t0Base: [number, number] = [spawnX - bx * rise0, spawnZ - bz * rise0];

  // Second thermal: ~850 m ahead along the exact scenic spawnHeading so Frame 1 points dead at the landmarks!
  const fwdX = Math.sin(spawnHeading);
  const fwdZ = -Math.cos(spawnHeading);
  const t1Target: [number, number] = [t0Base[0] + fwdX * 850, t0Base[1] + fwdZ * 850];

  const candidates: [number, number][] = [];
  const inset = 500;
  for (let x = -half[0] + inset; x <= half[0] - inset; x += 200) {
    for (let z = -half[1] + inset; z <= half[1] - inset; z += 200) {
      if (!isWater(x, z) && roofAt(x, z, 95) < 40) candidates.push([x, z]);
    }
  }
  const sites: [number, number][] = [t0Base, t1Target];
  if (candidates.length) {
    // About one thermal per 11 km², so legs stay glideable on bigger maps.
    const maxSites = Math.max(22, Math.round((half[0] * half[1] * 4) / 10.7e6));
    while (sites.length < maxSites) {
      let best: [number, number] | null = null;
      let bestD = 0;
      for (const c of candidates) {
        const d = Math.min(...sites.map((st) => Math.hypot(st[0] - c[0], st[1] - c[1])));
        if (d > bestD) [best, bestD] = [c, d];
      }
      if (!best || bestD < 750) break;
      sites.push(best);
    }
  }
  const tour = [sites[0], sites[1]];
  const left = sites.slice(2);
  while (left.length) {
    const last = tour.at(-1)!;
    left.sort((a, b) => Math.hypot(a[0] - last[0], a[1] - last[1]) - Math.hypot(b[0] - last[0], b[1] - last[1]));
    tour.push(left.shift()!);
  }
  const path = tour.length > 2 ? [...tour, ...tour.slice(1, -1).reverse()] : tour;
  const legs = path.map((from, i) => {
    const to = path[(i + 1) % path.length];
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    let clear = 0;
    for (let d = 0; d <= length; d += 25) {
      const f = length ? d / length : 0;
      // Check clearance along the downwind-drifted glide line (around ~220 m height)
      const drift = 220 / t0Strength;
      clear = Math.max(clear, roofAt(from[0] + bx * drift + (to[0] - from[0]) * f, from[1] + bz * drift + (to[1] - from[1]) * f, 65));
    }
    const depart = i === 0 ? Math.max(targetLaunchY - 20, clear + 35 + length / 7) : Math.min(440, clear + 38 + length / 6.2);
    return {
      from: [Math.round(from[0]), Math.round(from[1])] as [number, number],
      to: [Math.round(to[0]), Math.round(to[1])] as [number, number],
      depart: Math.round(depart),
    };
  });
  const thermalTop = Math.max(Math.min(tallest, 480) + 140, ...legs.map((l) => l.depart + 90));
  const thermals = sites.map(([x, z], i) => ({
    x: Math.round(x),
    z: Math.round(z),
    radius: 220,
    strength: +(4.8 + (i % 3) * 0.4).toFixed(1),
    top: Math.round(thermalTop),
  }));

  return { thermals, legs };
}

/** The tallest buildings, flattened for ridge lift. */
export function planObstacles(allBuildings: FlightBuilding[]): number[] {
  const topObstacles = allBuildings
    .filter((b) => b.h > 45)
    .sort((a, b) => b.h - a.h)
    .slice(0, 220);
  const obstacles: number[] = [];
  for (const b of topObstacles) {
    obstacles.push(
      Math.round((b.x0 + b.x1) / 2),
      Math.round((b.z0 + b.z1) / 2),
      Math.round(b.x1 - b.x0),
      Math.round(b.z1 - b.z0),
      Math.round(b.h),
    );
  }

  return obstacles;
}

/** Reads a city's extract: the cell list written by fetch-osm.ts, or an older single <id>.json. */
export function loadElements(dir: string, name: string): Element[] {
  const manifest = join(dir, `${name}.cells.json`);
  if (existsSync(manifest)) {
    const m = JSON.parse(readFileSync(manifest, "utf8")) as { cells: string[] };
    const byKey = new Map<string, Element>();
    for (const cell of m.cells) {
      const data = JSON.parse(readFileSync(join(dir, cell), "utf8")) as { elements: Element[] };
      for (const el of data.elements) {
        const key = `${el.type}:${el.id ?? byKey.size}`;
        if (!byKey.has(key)) byKey.set(key, el);
      }
    }
    return [...byKey.values()];
  }
  const single = join(dir, `${name}.json`);
  return existsSync(single) ? (JSON.parse(readFileSync(single, "utf8")) as { elements: Element[] }).elements : [];
}

/** Joins way pieces into closed rings. */
function stitchRings(parts: LatLon[][]): LatLon[][] {
  const same = (a: LatLon, b: LatLon) => Math.abs(a.lat - b.lat) < 1e-7 && Math.abs(a.lon - b.lon) < 1e-7;
  const pool = parts.map((p) => [...p]);
  const out: LatLon[][] = [];
  while (pool.length) {
    let ring = pool.shift()!;
    for (let grew = true; grew && !same(ring[0], ring.at(-1)!); ) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        const c = pool[i];
        if (same(ring.at(-1)!, c[0])) ring = [...ring, ...c.slice(1)];
        else if (same(ring.at(-1)!, c.at(-1)!)) ring = [...ring, ...[...c].reverse().slice(1)];
        else if (same(ring[0], c.at(-1)!)) ring = [...c, ...ring.slice(1)];
        else if (same(ring[0], c[0])) ring = [...[...c].reverse(), ...ring.slice(1)];
        else continue;
        pool.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (same(ring[0], ring.at(-1)!)) out.push(ring);
  }
  return out;
}

const ringKm2 = (ring: LatLon[]) => {
  const lat0 = ring.reduce((a, p) => a + p.lat, 0) / ring.length;
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111.32;
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j].lon * kx * ring[i].lat * 110.54 - ring[i].lon * kx * ring[j].lat * 110.54;
  return Math.abs(a / 2);
};

/** The city's own administrative outline (outer and inner rings), from <id>-boundary.json. */
export function pickBoundary(els: Element[], want: Spec["boundary"]) {
  let best: { name: string; km2: number; outer: LatLon[][]; inner: LatLon[][] } | null = null;
  for (const el of els) {
    if (el.type !== "relation") continue;
    const t = el.tags ?? {};
    const name = t["name:en"] ?? t.name ?? "";
    if (!want.name.test(name) && !want.name.test(t.name ?? "") && !want.name.test(t.official_name ?? "")) continue;
    const outer = stitchRings((el.members ?? []).filter((m) => m.role === "outer" && m.geometry).map((m) => m.geometry!));
    const inner = stitchRings((el.members ?? []).filter((m) => m.role === "inner" && m.geometry).map((m) => m.geometry!));
    const km2 = outer.reduce((a, r) => a + ringKm2(r), 0) - inner.reduce((a, r) => a + ringKm2(r), 0);
    if (km2 < want.minKm2 || km2 > want.maxKm2) continue;
    if (!best || km2 > best.km2) best = { name, km2, outer, inner };
  }
  return best;
}

/** A 25 m raster of "inside the city", filled row by row, so a million buildings test in no time. */
export function cityMask(half: [number, number], rings: number[][][], cell = 25) {
  const cols = Math.ceil((half[0] * 2) / cell);
  const rows = Math.ceil((half[1] * 2) / cell);
  const mask = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const z = -half[1] + (r + 0.5) * cell;
    const xs: number[] = [];
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, zi] = ring[i];
        const [xj, zj] = ring[j];
        if (zi > z !== zj > z) xs.push(xi + ((z - zi) * (xj - xi)) / (zj - zi));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((xs[k] + half[0]) / cell - 0.5));
      const c1 = Math.min(cols - 1, Math.floor((xs[k + 1] + half[0]) / cell - 0.5));
      for (let c = c0; c <= c1; c++) mask[r * cols + c] = 1;
    }
  }
  return (x: number, z: number) => {
    const c = Math.floor((x + half[0]) / cell);
    const r = Math.floor((z + half[1]) / cell);
    return c >= 0 && r >= 0 && c < cols && r < rows && mask[r * cols + c] === 1;
  };
}

/** Splits a line into the runs that lie inside the city. */
function insideRuns(line: number[][], inCity: (x: number, z: number) => boolean) {
  const runs: number[][][] = [];
  let cur: number[][] = [];
  for (const p of line) {
    if (inCity(p[0], p[1])) cur.push(p);
    else {
      if (cur.length >= 2) runs.push(cur);
      cur = [];
    }
  }
  if (cur.length >= 2) runs.push(cur);
  return runs;
}

function build(spec: Spec, dir: string, options: { postcardsOnly?: boolean } = {}) {
  const elements = loadElements(dir, spec.id);
  if (!elements.length) throw new Error(`${spec.id}: no extract in ${dir} (run scripts/fetch-osm.ts first)`);
  const raw = { elements };
  const partEls = loadElements(dir, `${spec.id}-parts`);
  if (!partEls.length) console.warn(`${spec.id}: no building parts extract, so towers mapped as building parts keep their outline height`);

  // The map is the fetched area cut to the city's own boundary (Delhi without the NCR towns).
  const boundaryPath = join(dir, `${spec.id}-boundary.json`);
  const city = existsSync(boundaryPath)
    ? pickBoundary((JSON.parse(readFileSync(boundaryPath, "utf8")) as { elements: Element[] }).elements, spec.boundary)
    : null;
  if (!city) console.warn(`${spec.id}: no city boundary found, so the whole fetched area is kept`);
  else console.log(`${spec.id}: boundary "${city.name}", ${Math.round(city.km2)} km²`);
  let [s, w, n, e] = spec.bounds;
  if (city) {
    const pts = city.outer.flat();
    const pad = 0.004;
    s = Math.max(s, Math.min(...pts.map((p) => p.lat)) - pad);
    n = Math.min(n, Math.max(...pts.map((p) => p.lat)) + pad);
    w = Math.max(w, Math.min(...pts.map((p) => p.lon)) - pad);
    e = Math.min(e, Math.max(...pts.map((p) => p.lon)) + pad);
  }
  const lat0 = (s + n) / 2;
  const lon0 = (w + e) / 2;
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111320;
  const kz = 110540;
  const local = (p: LatLon): [number, number] => [(p.lon - lon0) * kx, -(p.lat - lat0) * kz];
  const half: [number, number] = [Math.round(((e - w) / 2) * kx), Math.round(((n - s) / 2) * kz)];
  const cityRings = city ? [...city.outer, ...city.inner].map((r) => r.map(local)) : [];
  const inCity = city ? cityMask(half, cityRings) : () => true;
  const inside = (q: number[]) => Math.abs(q[0]) <= half[0] && Math.abs(q[1]) <= half[1];
  const flat = (ring: number[][]) => ring.flatMap(([x, z]) => [Math.round(x * 4) / 4, Math.round(z * 4) / 4]);

  const members = (el: Element, role: string) =>
    stitchRings((el.members ?? []).filter((m) => m.role === role && m.geometry).map((m) => m.geometry!));
  const rings = (el: Element) => (el.type === "way" ? (el.geometry ? [el.geometry] : []) : members(el, "outer"));
  const closedRing = (g: LatLon[]) => {
    const pts = g.map(local);
    if (pts.length > 2 && Math.hypot(pts[0][0] - pts.at(-1)![0], pts[0][1] - pts.at(-1)![1]) < 0.5) pts.pop();
    return pts;
  };

  const tileMap = new Map<string, TileInput>();
  const getTile = (tx: number, tz: number) => {
    const key = `${tx},${tz}`;
    let t = tileMap.get(key);
    if (!t) {
      t = { tx, tz, buildings: [], roads: [], rails: [], water: [], islands: [], green: [], sand: [], flags: TILE_ROADS_TAGGED };
      tileMap.set(key, t);
    }
    return t;
  };

  const minTx = Math.floor(-half[0] / TILE_SIZE);
  const maxTx = Math.floor((half[0] - 1) / TILE_SIZE);
  const minTz = Math.floor(-half[1] / TILE_SIZE);
  const maxTz = Math.floor((half[1] - 1) / TILE_SIZE);

  // Landmarks in local coordinates
  const landmarks: CityLandmark[] = spec.landmarks.map((lm) => {
    const [x, z] = local({ lat: lm.lat, lon: lm.lon });
    return {
      name: lm.name,
      x: Math.round(x),
      z: Math.round(z),
      height: lm.height,
      radius: lm.radius,
      kind: lm.kind,
      color: lm.color,
      yaw: lm.yaw,
      depth: lm.depth,
    };
  });
  const clearLandmarks = spec.landmarks
    .map((lm, i) => ({ lm, local: landmarks[i] }))
    .filter(({ lm }) => lm.clearFootprint !== false)
    .flatMap(({ lm, local: l }) => [
      { x: l.x, z: l.z, clear: lm.clearRadius ?? l.radius * 0.85, maxH: lm.clearMaxHeight ?? Infinity },
      ...(lm.clearAlso ?? []).map(([lat, lon, r]) => {
        const [x, z] = local({ lat, lon });
        return { x, z, clear: r, maxH: Infinity };
      }),
    ]);
  const lowerFootprints = spec.landmarks.flatMap((lm) =>
    (lm.lowerAlso ?? []).map(([lat, lon, r, h]) => {
      const [x, z] = local({ lat, lon });
      return { x, z, r, h };
    }),
  );

  function pickCityPostcards() {
    // Postcards: named places worth a detour — heritage, monuments, places of
    // worship, museums, stadiums, big parks, named towers — spread across the map.
    const picks: PostcardPick[] = [];
    for (const el of raw.elements) {
      const t = el.tags ?? {};
      const name = (t["name:en"] ?? t.name ?? "").trim();
      if (!name || !/^[A-Z0-9][\x20-\x7E]+$/.test(name) || name.length > 34) continue;
      if (/^(mosque|masjid|temple|church|park|garden|stadium|mandir)$/i.test(name)) continue;
      const pts: LatLon[] = el.geometry ?? el.members?.flatMap((m) => m.geometry ?? []) ?? [];
      if (pts.length < 3) continue;
      const loc = pts.map(local);
      const xs = loc.map((q) => q[0]);
      const zs = loc.map((q) => q[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      if (Math.abs(cx) > half[0] - 300 || Math.abs(cz) > half[1] - 300 || !inCity(cx, cz)) continue;
      const span = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 2;
      const levels = Number(t["building:levels"]) || 0;
      const height = Number.parseFloat(t.height ?? "") || levels * 3.4 || 0;
      const classify = (): [string, number] | null => {
        if (t.historic && t.historic !== "yes") return ["heritage", 7];
        if (/^(attraction|museum|viewpoint|zoo|theme_park|gallery|aquarium)$/.test(t.tourism ?? "")) return ["sight", 6];
        if (t.amenity === "place_of_worship" || /^(temple|mosque|church|cathedral|gurudwara)$/.test(t.building ?? "")) return ["worship", 5];
        if (t.leisure === "stadium") return ["stadium", 5];
        if (/^(park|garden|nature_reserve)$/.test(t.leisure ?? "") && span > 160) return ["park", 3 + Math.min(3, span / 400)];
        if (height >= 250 || (height >= 120 && (t.wikidata || t.wikipedia))) return ["tower", 3 + Math.min(3, height / 200)];
        if (t.shop === "mall") return ["market", 3];
        return null;
      };
      const found = classify();
      if (!found) continue;
      const kind = found[0];
      let score = found[1];
      if (t.wikidata || t.wikipedia) score += 3;
      if (kind === "worship" && !(t.wikidata || t.wikipedia)) score -= 2.5;
      picks.push({ name, x: Math.round(cx), z: Math.round(cz), radius: Math.round(Math.min(160, Math.max(30, span))), height: Math.round(Math.max(height, kind === "park" ? 0 : 25)), kind, score, wiki: Boolean(t.wikidata || t.wikipedia) });
    }
    return pickPostcards(picks, landmarks);
  }
  if (options.postcardsOnly) {
    // Only the postcards change: the tiles and the rest of the index stay as they are.
    const indexPath = join("public/assets/sky", spec.id, "index.json");
    const current = JSON.parse(readFileSync(indexPath, "utf8")) as CityIndex;
    if (!current.origin || Math.abs(current.origin[0] - lat0) > 1e-5 || Math.abs(current.origin[1] - lon0) > 1e-5) {
      throw new Error(`${spec.id}: the extract in ${dir} gives a different map origin than the built city, so its postcards would land in the wrong places. Rebuild the whole city instead.`);
    }
    const postcards = pickCityPostcards();
    current.postcards = postcards.map((p) => ({ name: p.name, x: p.x, z: p.z, radius: p.radius, height: p.height, kind: p.kind }));
    writeFileSync(indexPath, JSON.stringify(current));
    console.log(`${spec.id}: ${postcards.length} postcards, ${new Set(postcards.map((p) => `${Math.floor(p.x / 5000)}:${Math.floor(p.z / 5000)}`)).size} districts`);
    return;
  }

  // Track all buildings for spatial grid (thermals / legs / obstacles)
  const allBuildings: { h: number; x0: number; z0: number; x1: number; z1: number }[] = [];
  const allWater: number[][] = [];
  const allIslands: number[][] = [];
  const coast: number[][][] = [];
  let tallest = 0;

  for (const lm of landmarks) {
    tallest = Math.max(tallest, lm.height);
    allBuildings.push({
      h: lm.height,
      x0: lm.x - lm.radius,
      z0: lm.z - lm.radius,
      x1: lm.x + lm.radius,
      z1: lm.z + lm.radius,
    });
  }

  // First pass: what the data says about heights.
  const heights = new HeightModel();
  const centre = (ring: number[][]) => ring.reduce((c, [x, z]) => [c[0] + x / ring.length, c[1] + z / ring.length], [0, 0]);
  for (const el of partEls) {
    const h = taggedHeight(el.tags ?? {});
    if (!(h > 2)) continue;
    for (const g of rings(el)) {
      const ring = closedRing(g);
      if (ring.length < 3) continue;
      const [x, z] = centre(ring);
      heights.addPart(x, z, h);
      heights.addKnown(x, z, h, Math.abs(area(ring)));
    }
  }
  for (const el of raw.elements) {
    const t = el.tags ?? {};
    const h = t.building ? taggedHeight(t) : NaN;
    if (!(h > 2)) continue;
    for (const g of rings(el)) {
      const ring = closedRing(g);
      if (ring.length < 3) continue;
      const [x, z] = centre(ring);
      heights.addKnown(x, z, h, Math.abs(area(ring)));
    }
  }
  const counts = { tagged: 0, parts: 0, neighbours: 0, fallback: 0 };

  for (const el of raw.elements) {
    const t = el.tags ?? {};
    if (t.building) {
      if (Number(t.layer) < 0 || t.location === "underground" || t.building === "roof") continue;
      for (const g of rings(el)) {
        let ring = simplify(closedRing(g), 1.1);
        if (ring.length < 3 || !ring.some(inside)) continue;
        const a = Math.abs(area(ring));
        if (a < 55) continue; // skip tiny shacks/garages to keep tiles lean
        if (area(ring) < 0) ring = ring.reverse(); // counter-clockwise in x/z
        let cx = 0, cz = 0;
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const [x, z] of ring) {
          cx += x; cz += z;
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (z < z0) z0 = z; if (z > z1) z1 = z;
        }
        cx /= ring.length; cz /= ring.length;
        if (!inCity(cx, cz)) continue;
        // Skip generic OSM footprints directly under a procedural hero landmark so they don't z-fight
        if (clearLandmarks.some((lm) => lm.maxH === Infinity && Math.hypot(cx - lm.x, cz - lm.z) < lm.clear)) continue;

        const r = hash(String(g[0].lat) + String(g[0].lon));
        const tagged = taggedHeight(t);
        const fromParts = heights.partsHeight(ring, x0, z0, x1, z1);
        let raw: number;
        if (fromParts > 2 && !(tagged >= fromParts)) {
          raw = fromParts;
          counts.parts++;
        } else if (tagged > 2) {
          raw = tagged;
          counts.tagged++;
        } else {
          const nb = LOW_TYPES.test(t.building) ? NaN : heights.neighbourHeight(cx, cz, a);
          if (nb > 2) {
            raw = nb * (0.85 + r * 0.3);
            counts.neighbours++;
          } else {
            raw = spec.fallback(a, t, r);
            counts.fallback++;
          }
        }
        const low = lowerFootprints.find((f) => Math.hypot(cx - f.x, cz - f.z) < f.r);
        const h = Math.round(Math.min(500, low && !(tagged > 2) ? low.h : raw));
        if (clearLandmarks.some((lm) => h <= lm.maxH && Math.hypot(cx - lm.x, cz - lm.z) < lm.clear)) continue;
        tallest = Math.max(tallest, h);
        const style = spec.style(h, a, t, r);
        const roofType = h > 55 ? 1 : 0; // parapet/stepped roof on towers
        const tint = Math.floor(r * 8) & 7;
        const tx = Math.floor(cx / TILE_SIZE);
        const tz = Math.floor(cz / TILE_SIZE);
        if (tx < minTx || tx > maxTx || tz < minTz || tz > maxTz) continue;
        const bInput: TileBuildingInput = { height: h, style, roofType, tint, ring: flat(ring) };
        getTile(tx, tz).buildings.push(bInput);
        allBuildings.push({ h, x0, z0, x1, z1 });
      }
      continue;
    }

    if (t.highway && el.geometry) {
      const roadSpec = ROADS[t.highway];
      if (!roadSpec) continue;
      // Bridges stand on their layer; tunnels are left off the ground.
      const isTunnel = !!t.tunnel && t.tunnel !== "no";
      const isBridge = !isTunnel && !!t.bridge && t.bridge !== "no";
      const deck = isTunnel ? ROAD_TUNNEL : isBridge ? Math.max(1, Math.min(6, Math.round(Number(t.layer)) || 1)) : 0;
      for (const line of insideRuns(simplify(el.geometry.map(local), roadSpec.kind === 0 ? 2.5 : 1.5), inCity)) {
      if (line.length < 2 || !line.some(inside)) continue;
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of line) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const tX0 = Math.max(minTx, Math.floor(x0 / TILE_SIZE));
      const tX1 = Math.min(maxTx, Math.floor(x1 / TILE_SIZE));
      const tZ0 = Math.max(minTz, Math.floor(z0 / TILE_SIZE));
      const tZ1 = Math.min(maxTz, Math.floor(z1 / TILE_SIZE));
      for (let tx = tX0; tx <= tX1; tx++) {
        for (let tz = tZ0; tz <= tZ1; tz++) {
          const rx0 = tx * TILE_SIZE - 8;
          const rz0 = tz * TILE_SIZE - 8;
          const rx1 = (tx + 1) * TILE_SIZE + 8;
          const rz1 = (tz + 1) * TILE_SIZE + 8;
          for (const seg of clipPolylineRect(line, rx0, rz0, rx1, rz1)) {
            const roadIn: TileRoadInput = { width: roadSpec.width, kind: roadSpec.kind, deck, points: flat(seg) };
            getTile(tx, tz).roads.push(roadIn);
          }
        }
      }
      }
      continue;
    }

    if (t.railway && el.geometry) {
      const elevated = t.railway === "monorail" || t.bridge === "yes" || Number(t.layer) > 0;
      for (const line of insideRuns(simplify(el.geometry.map(local), 2), inCity)) {
      if (line.length < 2 || !line.some(inside)) continue;
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of line) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const tX0 = Math.max(minTx, Math.floor(x0 / TILE_SIZE));
      const tX1 = Math.min(maxTx, Math.floor(x1 / TILE_SIZE));
      const tZ0 = Math.max(minTz, Math.floor(z0 / TILE_SIZE));
      const tZ1 = Math.min(maxTz, Math.floor(z1 / TILE_SIZE));
      for (let tx = tX0; tx <= tX1; tx++) {
        for (let tz = tZ0; tz <= tZ1; tz++) {
          const rx0 = tx * TILE_SIZE - 8;
          const rz0 = tz * TILE_SIZE - 8;
          const rx1 = (tx + 1) * TILE_SIZE + 8;
          const rz1 = (tz + 1) * TILE_SIZE + 8;
          for (const seg of clipPolylineRect(line, rx0, rz0, rx1, rz1)) {
            const railIn: TileRailInput = { width: elevated ? 8 : 5, kind: elevated ? 1 : 0, points: flat(seg) };
            getTile(tx, tz).rails.push(railIn);
          }
        }
      }
      }
      continue;
    }

    if (t.natural === "coastline" && el.geometry) {
      coast.push(el.geometry.map(local));
      continue;
    }

    const addPolygonToTiles = (ring: number[][], bucket: "water" | "islands" | "green" | "sand") => {
      if (ring.length < 3 || !ring.some(inside)) return;
      if (Math.abs(area(ring)) < 150) return;
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of ring) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const tX0 = Math.max(minTx, Math.floor(x0 / TILE_SIZE));
      const tX1 = Math.min(maxTx, Math.floor(x1 / TILE_SIZE));
      const tZ0 = Math.max(minTz, Math.floor(z0 / TILE_SIZE));
      const tZ1 = Math.min(maxTz, Math.floor(z1 / TILE_SIZE));
      for (let tx = tX0; tx <= tX1; tx++) {
        for (let tz = tZ0; tz <= tZ1; tz++) {
          const clipped = clipPolygonRect(ring, tx * TILE_SIZE - 2, tz * TILE_SIZE - 2, (tx + 1) * TILE_SIZE + 2, (tz + 1) * TILE_SIZE + 2);
          if (clipped.length >= 3 && Math.abs(area(clipped)) >= 80) {
            getTile(tx, tz)[bucket].push(flat(clipped));
          }
        }
      }
    };

    if ((t.natural === "water" || t.waterway === "riverbank") && el.type === "relation") {
      for (const g of members(el, "outer")) {
        const ring = simplify(closedRing(g), 2);
        if (ring.length >= 3 && ring.some(inside)) {
          allWater.push(flat(ring));
          addPolygonToTiles(ring, "water");
        }
      }
      for (const g of members(el, "inner")) {
        const ring = simplify(closedRing(g), 2);
        if (ring.length >= 3 && ring.some(inside)) {
          allIslands.push(flat(ring));
          addPolygonToTiles(ring, "islands");
        }
      }
      continue;
    }

    const bucket =
      t.natural === "water" || t.waterway === "riverbank" ? "water"
      : t.natural === "beach" || t.natural === "sand" ? "sand"
      : t.leisure || t.landuse || t.natural ? "green" : null;
    if (!bucket) continue;
    for (const g of rings(el)) {
      const ring = simplify(closedRing(g), 2);
      if (bucket !== "water" && ring.length >= 3 && !inCity(centre(ring)[0], centre(ring)[1])) continue;
      if (bucket === "water" && ring.length >= 3 && ring.some(inside)) allWater.push(flat(ring));
      addPolygonToTiles(ring, bucket);
    }
  }

  // Sea flood mask for Dubai
  const seaSeed: [number, number] | null = spec.id === "dubai" ? [-half[0] + 200, -half[1] + 200] : null;
  const sea = seaSeed && coast.length ? floodSeaMask(half, coast, seaSeed) : null;

  const isWater = (x: number, z: number) => {
    if (sea) {
      const c = Math.floor((x + half[0]) / sea.cell);
      const r = Math.floor((z + half[1]) / sea.cell);
      if (c >= 0 && r >= 0 && c < sea.cols && r < sea.rows && sea.mask[r * sea.cols + c]) return true;
    }
    return allWater.some((w) => pointInFlatRing(x, z, w)) && !allIslands.some((w) => pointInFlatRing(x, z, w));
  };
  // Spawn coordinates
  const [spawnX, spawnZ] = local({ lat: spec.spawnLatLon[0], lon: spec.spawnLatLon[1] });
  const spawnHeading = (spec.spawnLatLon[2] * Math.PI) / 180;
  const { thermals, legs } = planFlight(spec, half, spawnX, spawnZ, spawnHeading, allBuildings, isWater, tallest);
  const obstacles = planObstacles(allBuildings);

  // Write binary tiles
  const outDir = join("public/assets/sky", spec.id);
  // Clear old tiles only; landmarks.glb and skyline.bin live here too.
  mkdirSync(outDir, { recursive: true });
  for (const f of readdirSync(outDir)) if (/^t_-?\d+_-?\d+\.bin$/.test(f)) rmSync(join(outDir, f));

  const tileKeys: string[] = [];
  let totalRaw = 0;
  let totalGz = 0;
  let totalBld = 0;
  let totalRoads = 0;
  let totalRails = 0;
  let maxTileGz = 0;

  for (const [key, tile] of tileMap.entries()) {
    const empty =
      !tile.buildings.length && !tile.roads.length && !tile.rails.length &&
      !tile.water.length && !tile.islands.length && !tile.green.length && !tile.sand.length;
    if (empty) continue;
    const bin = encodeTile(tile, TILE_SIZE);
    const gz = gzipSync(bin, { level: 9 }).length;
    writeFileSync(join(outDir, `t_${tile.tx}_${tile.tz}.bin`), bin);
    tileKeys.push(key);
    totalRaw += bin.length;
    totalGz += gz;
    maxTileGz = Math.max(maxTileGz, gz);
    totalBld += tile.buildings.length;
    totalRoads += tile.roads.length;
    totalRails += tile.rails.length;
  }

  const index: CityIndex = {
    version: 2,
    id: spec.id,
    name: spec.name,
    attribution: "Map data © OpenStreetMap contributors (ODbL)",
    half,
    origin: [+lat0.toFixed(6), +lon0.toFixed(6)],
    tileSize: TILE_SIZE,
    minTx,
    maxTx,
    minTz,
    maxTz,
    tallest: Math.round(tallest),
    spawn: [Math.round(spawnX), Math.round(spawnZ), +spawnHeading.toFixed(3)],
    tiles: tileKeys.sort(),
    thermals,
    legs,
    obstacles,
    landmarks,
    sea: sea ? { cell: sea.cell, cols: sea.cols, rows: sea.rows, rle: encodeRle(sea.mask) } : null,
    border: city ? city.outer.map((r) => flat(simplify(r.map(local), 40)).map(Math.round)).filter((r) => r.length >= 6) : undefined,
  };

  const postcards = pickCityPostcards();
  index.postcards = postcards.map((p) => ({ name: p.name, x: p.x, z: p.z, radius: p.radius, height: p.height, kind: p.kind }));

  console.log(`${spec.id} heights: ${counts.tagged} tagged, ${counts.parts} from building parts, ${counts.neighbours} from tagged neighbours, ${counts.fallback} low default`);
  const indexJson = JSON.stringify(index);
  writeFileSync(join(outDir, "index.json"), indexJson);
  const indexGz = gzipSync(indexJson, { level: 9 }).length;
  console.log(
    `${spec.id}: ${(half[0] * 2 / 1000).toFixed(1)}×${(half[1] * 2 / 1000).toFixed(1)} km, ` +
    `${tileKeys.length} tiles, ${totalBld} buildings (tallest ${tallest} m), ${totalRoads} road segs, ${totalRails} rail segs, ` +
    `${landmarks.length} landmarks, ${index.postcards?.length ?? 0} postcards, index ${(indexGz / 1024).toFixed(1)} KB gz, ` +
    `tiles ${(totalRaw / 1024).toFixed(0)} KB raw / ${(totalGz / 1024).toFixed(0)} KB gz (avg ${(totalGz / Math.max(1, tileKeys.length) / 1024).toFixed(1)} KB gz, max ${(maxTileGz / 1024).toFixed(1)} KB gz)`,
  );
  // The bridges, stitched across the new tiles into one network.
  buildBridgeFile(spec.id);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const dir = process.argv[2];
  if (!dir) throw new Error("Pass the folder holding <city>.json Overpass extracts");
  const args = process.argv.slice(3);
  const postcardsOnly = args.includes("--postcards-only");
  const filter = args.filter((a) => !a.startsWith("--"));
  const list = filter.length ? SPECS.filter((s) => filter.includes(s.id)) : SPECS;
  for (const spec of list) build(spec, dir, { postcardsOnly });
}
