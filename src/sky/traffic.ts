// A city that moves: cars, buses and autos on the real streets and flyovers,
// metro trains on their viaducts and trains on the surface lines, all running
// on the lanes each tile brings (lanes.ts). Only the stretch around the plane
// is alive; a vehicle that falls behind comes back somewhere ahead. Each kind
// of vehicle is one instanced draw call, so this costs a few draws a frame.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { withAtmosphere, type Atmosphere } from "./look";
import { LANE_METRO, LANE_RAIL, type Lane } from "./lanes";
import type { CityId } from "./tileformat";

interface RLane extends Lane {
  id: number;
  tile: string;
  d: Float32Array;
  len: number;
  alive: boolean;
}

type Kind = 0 | 1 | 2 | 3; // car, bus, auto rickshaw, train carriage

interface Mover {
  kind: Kind;
  slot: number;
  lane: RLane | null;
  s: number;
  dir: 1 | -1;
  seg: number;
  speed: number;
  yaw: number;
  /** Direction of travel. */
  hx: number;
  hz: number;
  x: number;
  y: number;
  z: number;
  train?: Train;
}

interface Train {
  cars: Mover[];
  /** Which end leads: 0 the first carriage, 1 the last. */
  head: 0 | 1;
}

const CELL = 8;
const keyOf = (cx: number, cz: number) => (cx + 8192) * 16384 + (cz + 8192);
const CAR_LEN = 20.5; // metro carriage plus coupling

/** Driving side: +1 on the right (Dubai), -1 on the left (India). */
const SIDE: Record<CityId, number> = { dubai: 1, delhi: -1, bengaluru: -1 };

const PALETTE: Record<CityId, { cars: [number, number][]; buses: number[]; autos: number; metro: number[]; rail: number[] }> = {
  // [colour, weight]
  dubai: {
    cars: [[0xf4f4f2, 30], [0xbfc3c7, 16], [0x1c1d21, 13], [0x6c7178, 9], [0x1f3a5f, 6], [0xa3171e, 5], [0xd9c9a3, 4], [0xe8dcc0, 12], [0x8a6d4e, 3]],
    buses: [0xc8102e, 0xf2f2ee],
    autos: 0,
    metro: [0xd5dbe0],
    rail: [0xeef2f6],
  },
  delhi: {
    cars: [[0xf4f4f2, 36], [0xbfc3c7, 18], [0x6c7178, 10], [0x1c1d21, 7], [0xa3171e, 8], [0x1f3a5f, 7], [0xd9a520, 6], [0x3d6b3a, 3]],
    buses: [0x2e8b57, 0xd4562a, 0x2a5fa8],
    autos: 0.22,
    metro: [0xc9ced3],
    rail: [0x2a4f9e, 0xb5392c],
  },
  bengaluru: {
    cars: [[0xf4f4f2, 36], [0xbfc3c7, 18], [0x6c7178, 10], [0x1c1d21, 7], [0xa3171e, 8], [0x1f3a5f, 7], [0xd9a520, 6], [0x3d6b3a, 3]],
    buses: [0x2a5fa8, 0xc8442a, 0x36a46b],
    autos: 0.24,
    metro: [0x7b3fa0, 0x3e9b47],
    rail: [0x2a4f9e, 0xb5392c],
  },
};

/** Box with flat per-vertex colour, base at y0. */
function box(w: number, h: number, l: number, y0: number, z0: number, rgb: [number, number, number]) {
  const g = new THREE.BoxGeometry(w, h, l).toNonIndexed();
  g.translate(0, y0 + h / 2, z0);
  const n = g.getAttribute("position").count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(rgb, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}

const WHITE: [number, number, number] = [1, 1, 1];
const GLASS: [number, number, number] = [0.05, 0.06, 0.08];

function carGeometry() {
  return mergeGeometries([
    box(1.85, 0.72, 4.5, 0.28, 0, WHITE),
    box(1.62, 0.56, 2.3, 1.0, -0.25, GLASS),
    box(1.56, 0.07, 2.1, 1.56, -0.25, WHITE),
  ])!;
}
function busGeometry() {
  return mergeGeometries([
    box(2.55, 1.35, 12, 0.35, 0, WHITE),
    box(2.6, 0.95, 11.4, 1.7, 0.1, GLASS),
    box(2.55, 0.5, 12, 2.65, 0, WHITE),
  ])!;
}
function autoGeometry() {
  return mergeGeometries([
    box(1.35, 0.75, 2.6, 0.25, 0, [0.06, 0.32, 0.1]),
    box(1.3, 0.12, 2.3, 1.0, -0.1, [0.02, 0.02, 0.02]),
    box(1.4, 0.55, 2.1, 1.12, -0.2, [0.92, 0.62, 0.02]),
  ])!;
}
function carriageGeometry() {
  return mergeGeometries([
    box(2.9, 1.2, 19.6, 0.25, 0, WHITE),
    box(2.95, 1.15, 18.6, 1.45, 0, GLASS),
    box(2.9, 0.75, 19.6, 2.6, 0, [0.82, 0.84, 0.86]),
  ])!;
}
/** The carriages' window band, lit at night. */
function windowGeometry() {
  return box(3.0, 0.9, 18.4, 1.58, 0, WHITE);
}

export interface Traffic {
  group: THREE.Group;
  addTile(key: string, lanes: Lane[] | null, full: boolean): void;
  hasFullTile(key: string): boolean;
  removeTile(key: string): void;
  update(dt: number, camX: number, camY: number, camZ: number): void;
  setNight(night: boolean): void;
  setQuality(quality: number): void;
  dispose(): void;
  /** For tests and the debug page: how many are moving. */
  stats(): { cars: number; trains: number; lanes: number };
}

export function createTraffic(cityId: CityId, atmo: Atmosphere, quality: number, seed = 1): Traffic {
  let rs = seed * 7919 + 13;
  const rand = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
  const pal = PALETTE[cityId];
  const side = SIDE[cityId];

  const group = new THREE.Group();
  const lanes = new Map<number, RLane>();
  const byTile = new Map<string, { lanes: RLane[]; full: boolean; road: number; rail: number }>();
  const hash = new Map<number, number[]>();
  let nextId = 1;

  // ---------- meshes ----------
  const MAX_CARS = 1000;
  const MAX_BUSES = 100;
  const MAX_AUTOS = 300;
  const MAX_CARRIAGES = 60;
  const bodyMat = withAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25 }), atmo, "traffic");
  const make = (geo: THREE.BufferGeometry, max: number) => {
    const m = new THREE.InstancedMesh(geo, bodyMat, max);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.frustumCulled = false;
    group.add(m);
    return m;
  };
  const cars = make(carGeometry(), MAX_CARS);
  const buses = make(busGeometry(), MAX_BUSES);
  const autos = make(autoGeometry(), MAX_AUTOS);
  const carriages = make(carriageGeometry(), MAX_CARRIAGES);
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const windows = new THREE.InstancedMesh(windowGeometry(), windowMat, MAX_CARRIAGES);
  windows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  windows.count = 0;
  windows.frustumCulled = false;
  windows.visible = false;
  group.add(windows);
  const meshOf = [cars, buses, autos, carriages];

  // Head and tail lights: two glowing points a vehicle, shown at night.
  const MAX_LIGHTS = (MAX_CARS + MAX_BUSES + MAX_AUTOS + 2 * MAX_CARRIAGES) * 2;
  const lightPos = new Float32Array(MAX_LIGHTS * 3);
  const lightCol = new Float32Array(MAX_LIGHTS * 3);
  const lightGeo = new THREE.BufferGeometry();
  lightGeo.setAttribute("position", new THREE.BufferAttribute(lightPos, 3).setUsage(THREE.DynamicDrawUsage));
  lightGeo.setAttribute("color", new THREE.BufferAttribute(lightCol, 3).setUsage(THREE.DynamicDrawUsage));
  lightGeo.setDrawRange(0, 0);
  const lightMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 600 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uScale;
      attribute vec3 color;
      varying vec3 vColor;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float d = -mv.z;
        float px = uScale * 2.4 / max(d, 1.0);
        vFade = smoothstep(3600.0, 900.0, d) * min(1.0, 0.35 + (px * px) / 5.0);
        gl_PointSize = clamp(px, 3.0, 13.0);
        vColor = color;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vFade;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = exp(-r * r * 4.0) * vFade;
        gl_FragColor = vec4(vColor * a * 2.6, a);
      }`,
  });
  const lights = new THREE.Points(lightGeo, lightMat);
  lights.frustumCulled = false;
  lights.visible = false;
  group.add(lights);
  let night = false;

  // ---------- lanes ----------
  const railClass = (type: number) => (type === LANE_METRO ? 1 : type === LANE_RAIL ? 2 : 0);
  const weight = (type: number) => (type === 2 ? 5 : type === 1 ? 2.2 : type === 0 ? 0.35 : 0);

  function addTile(key: string, list: Lane[] | null, full: boolean) {
    const old = byTile.get(key);
    if (old && (old.full || !full)) return;
    const added: RLane[] = [];
    let road = 0, rail = 0;
    for (const l of list ?? []) {
      const n = l.x.length;
      if (n < 2) continue;
      const d = new Float32Array(n);
      for (let i = 1; i < n; i++) d[i] = d[i - 1] + Math.hypot(l.x[i] - l.x[i - 1], l.z[i] - l.z[i - 1]);
      if (d[n - 1] < 1) continue;
      const lane: RLane = { ...l, id: nextId++, tile: key, d, len: d[n - 1], alive: true };
      lanes.set(lane.id, lane);
      added.push(lane);
      if (railClass(l.type)) rail += lane.len;
      else road += lane.len * weight(l.type);
      for (let i = 0; i < n; i++) {
        const k = keyOf(Math.floor(l.x[i] / CELL), Math.floor(l.z[i] / CELL));
        (hash.get(k) ?? hash.set(k, []).get(k)!).push(lane.id, i);
      }
    }
    byTile.set(key, { lanes: added, full, road, rail });
    if (old) {
      // Same streets in more detail: move everyone across where they stand.
      for (const m of movers) if (m.lane && m.lane.tile === key) rehome(m);
      dropLanes(old.lanes);
    }
  }

  function dropLanes(list: RLane[]) {
    for (const lane of list) {
      lane.alive = false;
      lanes.delete(lane.id);
      for (let i = 0; i < lane.x.length; i++) {
        const k = keyOf(Math.floor(lane.x[i] / CELL), Math.floor(lane.z[i] / CELL));
        const cell = hash.get(k);
        if (!cell) continue;
        for (let j = cell.length - 2; j >= 0; j -= 2) if (cell[j] === lane.id) cell.splice(j, 2);
        if (!cell.length) hash.delete(k);
      }
    }
  }

  function removeTile(key: string) {
    const t = byTile.get(key);
    if (!t) return;
    byTile.delete(key);
    dropLanes(t.lanes);
  }

  // ---------- movement ----------
  const movers: Mover[] = [];
  const trains: Train[] = [];

  /** The lane vertex near (x, z) to carry on from, heading (hx, hz). */
  function pick(x: number, z: number, hx: number, hz: number, cls: number, from: RLane | null, fromIdx: number, strict: boolean) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best: RLane | null = null, bestI = 0, bestDir: 1 | -1 = 1, bestScore = -Infinity;
    let total = 0;
    const cands: [RLane, number, 1 | -1, number][] = [];
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const cell = hash.get(keyOf(cx + a, cz + b));
        if (!cell) continue;
        for (let j = 0; j < cell.length; j += 2) {
          const L = lanes.get(cell[j]);
          const i = cell[j + 1];
          if (!L || railClass(L.type) !== cls) continue;
          if (L === from && Math.abs(i - fromIdx) <= 1) continue;
          const ox = L.x[i] - x, oz = L.z[i] - z;
          if (ox * ox + oz * oz > 36) continue;
          for (const dir of [1, -1] as const) {
            const k = i + dir;
            if (k < 0 || k >= L.x.length) continue;
            const dx = L.x[k] - L.x[i], dz = L.z[k] - L.z[i];
            const l = Math.hypot(dx, dz) || 1;
            const score = (dx * hx + dz * hz) / l;
            if (score < (strict ? 0.5 : -0.15)) continue;
            if (strict) {
              if (score > bestScore) {
                bestScore = score;
                best = L;
                bestI = i;
                bestDir = dir;
              }
            } else {
              const w = 0.15 + Math.max(0, score) ** 3;
              total += w;
              cands.push([L, i, dir, w]);
            }
          }
        }
      }
    }
    if (!strict && cands.length) {
      let r = rand() * total;
      for (const c of cands) {
        r -= c[3];
        if (r <= 0) return { lane: c[0], i: c[1], dir: c[2] };
      }
      const c = cands[cands.length - 1];
      return { lane: c[0], i: c[1], dir: c[2] };
    }
    return best ? { lane: best, i: bestI, dir: bestDir } : null;
  }

  function place(m: Mover, lane: RLane, s: number, dir: 1 | -1) {
    m.lane = lane;
    m.s = Math.min(lane.len, Math.max(0, s));
    m.dir = dir;
    m.seg = segAt(lane, m.s, 0);
  }

  function segAt(lane: RLane, s: number, guess: number) {
    let i = Math.min(Math.max(0, guess), lane.x.length - 2);
    while (i > 0 && lane.d[i] > s) i--;
    while (i < lane.x.length - 2 && lane.d[i + 1] < s) i++;
    return i;
  }

  function rehome(m: Mover) {
    const lane = m.lane!;
    const i = m.seg;
    const hx = (lane.x[i + 1] - lane.x[i]) * m.dir, hz = (lane.z[i + 1] - lane.z[i]) * m.dir;
    const l = Math.hypot(hx, hz) || 1;
    const p = pick(m.x, m.z, hx / l, hz / l, railClass(lane.type), lane, -9, true);
    if (p && p.lane !== lane) place(m, p.lane, p.lane.d[p.i], p.dir);
    else m.lane = null;
  }

  /** Off the end of its lane: on to the next one, or turn round at a dead end. */
  function carryOn(m: Mover): boolean {
    for (let guard = 0; guard < 3; guard++) {
      const lane = m.lane!;
      const over = m.s < 0 ? -m.s : m.s > lane.len ? m.s - lane.len : 0;
      if (over === 0) return true;
      const end = m.s < 0 ? 0 : lane.x.length - 1;
      const prev = end === 0 ? 1 : end - 1;
      const hx = lane.x[end] - lane.x[prev], hz = lane.z[end] - lane.z[prev];
      const l = Math.hypot(hx, hz) || 1;
      const cls = railClass(lane.type);
      const p = pick(lane.x[end], lane.z[end], hx / l, hz / l, cls, lane, end, cls > 0);
      if (p) {
        place(m, p.lane, p.lane.d[p.i] + p.dir * over, p.dir);
        continue;
      }
      if (m.train) return false;
      // Dead end: turn round.
      m.dir = m.dir === 1 ? -1 : 1;
      m.s = end === 0 ? Math.min(over, lane.len) : Math.max(0, lane.len - over);
      return true;
    }
    return true;
  }

  function locate(m: Mover, dt: number) {
    const lane = m.lane!;
    m.seg = segAt(lane, m.s, m.seg);
    const i = m.seg;
    const seg = Math.max(1e-6, lane.d[i + 1] - lane.d[i]);
    const t = Math.min(1, Math.max(0, (m.s - lane.d[i]) / seg));
    let hx = (lane.x[i + 1] - lane.x[i]) / seg, hz = (lane.z[i + 1] - lane.z[i]) / seg;
    if (m.dir < 0) {
      hx = -hx;
      hz = -hz;
    }
    const cls = railClass(lane.type);
    const off = cls ? Math.min(1.8, lane.hw * 0.4) : Math.min(5.5, Math.max(1.4, lane.hw * 0.42));
    // Right of the direction of travel is (-hz, hx); keep to the city's side.
    const sx = -hz * off * (cls ? 1 : side), sz = hx * off * (cls ? 1 : side);
    m.x = lane.x[i] + (lane.x[i + 1] - lane.x[i]) * t + sx;
    m.z = lane.z[i] + (lane.z[i + 1] - lane.z[i]) * t + sz;
    m.y = lane.y[i] + (lane.y[i + 1] - lane.y[i]) * t + (cls === 1 ? 0.1 : 0.12);
    m.hx = hx;
    m.hz = hz;
    // Carriages look the same both ways: face along the track so a train that reverses does not spin.
    const target = cls ? Math.atan2(hx * m.dir, hz * m.dir) : Math.atan2(hx, hz);
    let dy = target - m.yaw;
    dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
    m.yaw += dt > 0 ? dy * Math.min(1, dt * (cls ? 4 : 9)) : dy;
  }

  // ---------- spawning ----------
  let camX = 0, camZ = 0;
  const NEAR = 200;
  const reach = () => (quality === 0 ? 600 : quality === 1 ? 800 : 950);

  function tilesNear(r: number) {
    const tx = Math.floor(camX / 1000), tz = Math.floor(camZ / 1000);
    const out: { lanes: RLane[]; road: number; rail: number }[] = [];
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const t = byTile.get(`${tx + a},${tz + b}`);
      if (t) out.push(t);
    }
    return out;
  }

  function spawnRoad(m: Mover, avoidNear: boolean): boolean {
    const tiles = tilesNear(1);
    let total = 0;
    for (const t of tiles) total += t.road;
    if (total <= 0) return false;
    for (let attempt = 0; attempt < 8; attempt++) {
      let r = rand() * total;
      let tile = tiles[0];
      for (const t of tiles) {
        r -= t.road;
        if (r <= 0) {
          tile = t;
          break;
        }
      }
      let lr = rand() * tile.road;
      let lane: RLane | null = null;
      for (const l of tile.lanes) {
        if (railClass(l.type)) continue;
        lr -= l.len * weight(l.type);
        if (lr <= 0) {
          lane = l;
          break;
        }
      }
      if (!lane) continue;
      if (m.kind === 1 && lane.type === 0) continue; // buses keep to the main roads
      const s = rand() * lane.len;
      const seg = segAt(lane, s, 0);
      const dx = lane.x[seg] - camX, dz = lane.z[seg] - camZ;
      const d2 = dx * dx + dz * dz;
      if (d2 > reach() * reach()) continue;
      if (avoidNear && d2 < NEAR * NEAR && attempt < 6) continue;
      place(m, lane, s, rand() < 0.5 ? 1 : -1);
      locate(m, 0);
      return true;
    }
    return false;
  }

  function spawnTrain(train: Train, avoidNear: boolean): boolean {
    const tiles = tilesNear(2).filter((t) => t.rail > 0);
    let total = 0;
    for (const t of tiles) total += t.rail;
    if (total <= 0) return false;
    const n = train.cars.length;
    for (let attempt = 0; attempt < 10; attempt++) {
      let r = rand() * total;
      let tile = tiles[0];
      for (const t of tiles) {
        r -= t.rail;
        if (r <= 0) {
          tile = t;
          break;
        }
      }
      const rails = tile.lanes.filter((l) => railClass(l.type) && l.len > n * CAR_LEN + 10);
      if (!rails.length) continue;
      const lane = rails[Math.floor(rand() * rails.length)];
      const dir: 1 | -1 = rand() < 0.5 ? 1 : -1;
      const room = n * CAR_LEN;
      const s = room + rand() * (lane.len - room);
      const dx = lane.x[segAt(lane, s, 0)] - camX, dz = lane.z[segAt(lane, s, 0)] - camZ;
      if (avoidNear && dx * dx + dz * dz < 500 * 500 && attempt < 8) continue;
      const colors = lane.type === LANE_METRO ? pal.metro : pal.rail;
      const color = colors[Math.floor(rand() * colors.length)];
      train.head = 0;
      train.cars.forEach((m, k) => {
        // The first carriage leads; the rest follow behind it.
        place(m, lane, dir > 0 ? s - k * CAR_LEN : lane.len - s + k * CAR_LEN, dir);
        m.speed = lane.type === LANE_METRO ? 21 : 17;
        locate(m, 0);
        carriages.setColorAt(m.slot, tmpColor.setHex(color));
      });
      if (carriages.instanceColor) carriages.instanceColor.needsUpdate = true;
      return true;
    }
    return false;
  }

  const tmpColor = new THREE.Color();
  function pickCarColor() {
    let total = 0;
    for (const [, w] of pal.cars) total += w;
    let r = rand() * total;
    for (const [c, w] of pal.cars) {
      r -= w;
      if (r <= 0) return c;
    }
    return pal.cars[0][0];
  }

  function counts() {
    const roadN = quality === 0 ? 260 : quality === 1 ? 650 : 1100;
    const trainsN = quality === 0 ? 2 : quality === 1 ? 4 : 6;
    return { roadN, trainsN };
  }

  function rebuild() {
    movers.length = 0;
    trains.length = 0;
    const { roadN, trainsN } = counts();
    let nCar = 0, nBus = 0, nAuto = 0, nCarriage = 0;
    for (let i = 0; i < roadN; i++) {
      const r = rand();
      let kind: Kind = 0;
      if (r < 0.07) kind = 1;
      else if (r < 0.07 + pal.autos) kind = 2;
      const slot = kind === 1 ? nBus++ : kind === 2 ? nAuto++ : nCar++;
      if ((kind === 1 && slot >= MAX_BUSES) || (kind === 2 && slot >= MAX_AUTOS) || (kind === 0 && slot >= MAX_CARS)) continue;
      const m: Mover = { kind, slot, lane: null, s: 0, dir: 1, seg: 0, speed: 0, yaw: 0, hx: 0, hz: 1, x: 0, y: -1000, z: 0 };
      if (kind === 0) cars.setColorAt(slot, tmpColor.setHex(pickCarColor()));
      if (kind === 1) buses.setColorAt(slot, tmpColor.setHex(pal.buses[Math.floor(rand() * pal.buses.length)]));
      if (kind === 2) autos.setColorAt(slot, tmpColor.setHex(0xffffff));
      movers.push(m);
    }
    for (let t = 0; t < trainsN; t++) {
      const len = cityId === "dubai" ? 5 : t % 2 ? 6 : 4;
      if (nCarriage + len > MAX_CARRIAGES) break;
      const train: Train = { cars: [], head: 0 };
      for (let k = 0; k < len; k++) {
        const m: Mover = { kind: 3, slot: nCarriage++, lane: null, s: 0, dir: 1, seg: 0, speed: 0, yaw: 0, hx: 0, hz: 1, x: 0, y: -1000, z: 0, train };
        train.cars.push(m);
        movers.push(m);
      }
      trains.push(train);
    }
    cars.count = Math.min(nCar, MAX_CARS);
    buses.count = Math.min(nBus, MAX_BUSES);
    autos.count = Math.min(nAuto, MAX_AUTOS);
    carriages.count = windows.count = nCarriage;
    for (const mesh of meshOf) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    lightGeo.setDrawRange(0, 0);
  }
  rebuild();

  function roadSpeed(m: Mover) {
    const t = m.lane!.type;
    const base = t === 2 ? 24 : t === 1 ? 15 : 9;
    const kindF = m.kind === 1 ? 0.75 : m.kind === 2 ? 0.6 : 1;
    return base * kindF * (0.85 + rand() * 0.3);
  }

  const mat = new THREE.Matrix4();
  function write(m: Mover) {
    const e = mat.elements;
    const c = Math.cos(m.yaw), s = Math.sin(m.yaw);
    e[0] = c; e[1] = 0; e[2] = -s; e[3] = 0;
    e[4] = 0; e[5] = 1; e[6] = 0; e[7] = 0;
    e[8] = s; e[9] = 0; e[10] = c; e[11] = 0;
    e[12] = m.x; e[13] = m.y; e[14] = m.z; e[15] = 1;
    meshOf[m.kind].setMatrixAt(m.slot, mat);
    if (m.kind === 3) windows.setMatrixAt(m.slot, mat);
  }
  function hide(m: Mover) {
    m.y = -1000;
    mat.makeTranslation(0, -1000, 0);
    meshOf[m.kind].setMatrixAt(m.slot, mat);
    if (m.kind === 3) windows.setMatrixAt(m.slot, mat);
  }

  let lightN = 0;
  function light(x: number, y: number, z: number, r: number, g: number, b: number) {
    if (lightN >= MAX_LIGHTS) return;
    lightPos[lightN * 3] = x;
    lightPos[lightN * 3 + 1] = y;
    lightPos[lightN * 3 + 2] = z;
    lightCol[lightN * 3] = r;
    lightCol[lightN * 3 + 1] = g;
    lightCol[lightN * 3 + 2] = b;
    lightN++;
  }
  const HALF_LEN = [2.25, 6, 1.3, 9.8];
  const LIGHT_Y = [0.7, 1.0, 0.7, 1.2];

  function update(dt: number, cx: number, _cy: number, cz: number) {
    camX = cx;
    camZ = cz;
    dt = Math.min(dt, 0.1);
    const R = reach() + 150;
    const far2 = R * R;
    for (const m of movers) {
      if (m.kind === 3) continue;
      if (!m.lane || !m.lane.alive) {
        if (!spawnRoad(m, m.y > -999)) {
          hide(m);
          continue;
        }
        m.speed = roadSpeed(m);
      }
      m.s += m.dir * m.speed * dt;
      if (m.s < 0 || m.s > m.lane!.len) {
        const lt = m.lane!.type;
        carryOn(m);
        if (m.lane!.type !== lt) m.speed = roadSpeed(m);
      }
      locate(m, dt);
      const dx = m.x - camX, dz = m.z - camZ;
      if (dx * dx + dz * dz > far2) {
        if (!spawnRoad(m, true)) {
          m.lane = null;
          hide(m);
          continue;
        }
        m.speed = roadSpeed(m);
      }
      write(m);
    }
    for (const train of trains) {
      const first = train.cars[0];
      let ok = !!first.lane && train.cars.every((m) => m.lane && m.lane.alive);
      if (!ok) {
        ok = spawnTrain(train, first.y > -999);
        if (!ok) {
          for (const m of train.cars) hide(m);
          continue;
        }
      }
      // The leading carriage goes first: at a terminus the whole train reverses.
      const order = train.head === 0 ? train.cars : [...train.cars].reverse();
      let reversed = false;
      for (const m of order) {
        m.s += m.dir * m.speed * dt;
        if ((m.s < 0 || m.s > m.lane!.len) && !carryOn(m)) {
          if (m === order[0] && !reversed) {
            // Terminus: everyone turns round where they stand.
            reversed = true;
            for (const c of train.cars) {
              c.dir = c.dir === 1 ? -1 : 1;
              c.s = Math.min(c.lane!.len, Math.max(0, c.s));
            }
            train.head = train.head === 0 ? 1 : 0;
            break;
          }
          m.lane = null;
        }
      }
      if (train.cars.some((m) => !m.lane)) {
        for (const m of train.cars) m.lane = null;
        continue;
      }
      for (const m of train.cars) locate(m, dt);
      const dx = first.x - camX, dz = first.z - camZ;
      if (dx * dx + dz * dz > (R + 900) * (R + 900)) {
        for (const m of train.cars) m.lane = null;
        continue;
      }
      for (const m of train.cars) write(m);
    }
    for (const mesh of meshOf) mesh.instanceMatrix.needsUpdate = true;
    windows.instanceMatrix.needsUpdate = true;

    if (night) {
      lightN = 0;
      for (const m of movers) {
        if (!m.lane || m.y < -999) continue;
        const hx = Math.sin(m.yaw), hz = Math.cos(m.yaw);
        const h = HALF_LEN[m.kind], y = m.y + LIGHT_Y[m.kind];
        if (m.kind === 3) {
          const t = m.train!;
          const idx = t.cars.indexOf(m);
          const leads = t.head === 0 ? idx === 0 : idx === t.cars.length - 1;
          const tails = t.head === 0 ? idx === t.cars.length - 1 : idx === 0;
          if (leads) light(m.x + m.hx * h, y, m.z + m.hz * h, 1, 0.95, 0.8);
          if (tails) light(m.x - m.hx * h, y, m.z - m.hz * h, 1, 0.12, 0.08);
          continue;
        }
        light(m.x + hx * h, y, m.z + hz * h, 1, 0.9, 0.7);
        light(m.x - hx * h, y, m.z - hz * h, 1, 0.12, 0.06);
      }
      lightGeo.setDrawRange(0, lightN);
      (lightGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      (lightGeo.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  return {
    group,
    addTile,
    hasFullTile: (key) => !!byTile.get(key)?.full,
    removeTile,
    update,
    setNight(n) {
      night = n;
      lights.visible = n;
      windows.visible = n;
    },
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      rebuild();
    },
    dispose() {
      for (const mesh of meshOf) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      windows.geometry.dispose();
      windows.dispose();
      bodyMat.dispose();
      windowMat.dispose();
      lightGeo.dispose();
      lightMat.dispose();
    },
    stats: () => ({ cars: movers.filter((m) => m.kind !== 3 && m.lane).length, trains: trains.filter((t) => t.cars[0].lane).length, lanes: lanes.size }),
  };
}
