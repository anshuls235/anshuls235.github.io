// The game: an endless course of rings laid out ahead of the plane. Each ring
// is reachable on a gentle glide and clear of every building on the way, and
// the course prefers lines that thread past tall towers. When it runs low it
// leads into a thermal and stacks a climb ring above it: circle up through it.
import { thermalCore } from "./glider";
import type { City } from "./citydata";

export type PickupKind = "boost" | "lift" | "time";
export interface Pickup {
  x: number;
  y: number;
  z: number;
  kind: PickupKind;
}

export interface Gate {
  /** Something to collect on the way to this gate. */
  pickup?: Pickup;
  x: number;
  y: number;
  z: number;
  /** Direction to fly through it; a climb ring faces up. */
  nx: number;
  ny: number;
  nz: number;
  /** ring: fly through; climb: circle up through it; lift: an updraft ring that
   *  carries the plane up; speed: a gold ring worth more if crossed fast. */
  kind: "ring" | "climb" | "lift" | "speed";
  radius: number;
  /** Seconds the gate adds to the clock. */
  bonus: number;
}

export const START_TIME = 75;
const GLIDE = 9; // a conservative 9:1, the glider manages about 10–11
const CLEAR = 25; // metres above any roof along the line

export function seeded(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Lowest height at which the straight line from a to b clears every roof. */
function clearOver(city: City, ax: number, az: number, bx: number, bz: number) {
  const length = Math.hypot(bx - ax, bz - az);
  let top = 0;
  for (let s = 0; s <= length; s += 18) {
    const t = length ? s / length : 0;
    top = Math.max(top, city.roofAt(ax + (bx - ax) * t, az + (bz - az) * t, 48));
  }
  return top + CLEAR;
}

/** Room to fly on past a gate: the plane carries on straight while it turns for the next one. */
function runOut(city: City, x: number, z: number, heading: number, y: number) {
  return y >= clearOver(city, x, z, x + Math.sin(heading) * 110, z - Math.cos(heading) * 110) - 10;
}

/** Over the built city: a mapped tile with buildings close by (not open sea or desert). */
function overCity(city: City, x: number, z: number) {
  const size = city.index.tileSize;
  return city.tileSet.has(`${Math.floor(x / size)},${Math.floor(z / size)}`) && city.roofAt(x, z, 350) > city.groundAt(x, z) + 1;
}
/** The heart of the city, where its landmarks are: the course heads home from the edges. */
function home(city: City) {
  const l = city.landmarks;
  if (!l.length) return { x: 0, z: 0 };
  return { x: l.reduce((s, p) => s + p.x, 0) / l.length, z: l.reduce((s, p) => s + p.z, 0) / l.length };
}

export function nextGate(
  city: City,
  from: { x: number; y: number; z: number; heading: number },
  rand: () => number,
  difficulty = 0,
  /** A landmark the course should drift toward, so a flight becomes a tour. */
  lure: { x: number; z: number } | null = null,
  /** How hard the lure pulls: a gentle drift in free flight, a firm lead on a mission. */
  pull = 0.45,
): Gate[] {
  const diff = Math.max(0, Math.min(1, difficulty));
  const [hx, hz] = city.data.half;
  const centre = home(city);
  const lost = !overCity(city, from.x, from.z);
  const towardHome = (heading: number) => Math.cos(Math.atan2(centre.x - from.x, -(centre.z - from.z)) - heading);
  const maxTurn = 0.95 + diff * 0.45; // sharper banking turns as difficulty ramps
  const ringRadius = 18 - diff * 5.5; // tightens from 18 m down to 12.5 m
  const timeCushion = Math.round(4 - diff * 2.5); // tighter clock margin at higher streaks
  let best: { gate: Gate; score: number } | null = null;
  for (let i = 0; i < 24; i++) {
    const turn = (rand() - 0.5) * 2 * maxTurn;
    const heading = from.heading + turn;
    const dist = 185 + rand() * 85;
    const x = from.x + Math.sin(heading) * dist;
    const z = from.z - Math.cos(heading) * dist;
    if (Math.abs(x) > hx - 400 || Math.abs(z) > hz - 400) continue;
    const y = from.y - dist / GLIDE - (4 + diff * 2);
    // The whole line, start to gate, must clear the roofs at the height the glide allows there.
    const land = city.groundAt(x, z);
    if (y < land + 52 || y < clearOver(city, from.x, from.z, x, z)) continue;
    // Prefer lines that thread close past tall towers, and sharper turns at higher difficulty.
    const nearby = city.roofAt(x, z, 90) - land;
    const towerBonus = (Math.min(nearby, y - land - CLEAR) / Math.max(1, y - land)) * (1 + diff * 0.6);
    const turnBias = (0.15 - diff * 0.25) * Math.abs(turn);
    const toward = lure ? Math.cos(Math.atan2(lure.x - from.x, -(lure.z - from.z)) - heading) : 0;
    // Rings stay over the built city; off it, the course turns for home.
    const cityScore = (overCity(city, x, z) ? 0 : -3) + (lost ? towardHome(heading) * 1.5 : 0);
    // A tower just past the ring is a trap: the plane flies on while it turns.
    const trap = runOut(city, x, z, heading, y) ? 0 : -2;
    const score = towerBonus + rand() * 0.3 - turnBias + Math.max(0, toward) * pull + cityScore + trap;
    if (!best || score > best.score) {
      best = {
        gate: {
          x,
          y,
          z,
          nx: Math.sin(heading),
          ny: 0,
          nz: -Math.cos(heading),
          kind: "ring",
          radius: ringRadius,
          bonus: Math.max(6, Math.round(dist / (18 + diff * 2.5)) + timeCushion),
        },
        score,
      };
    }
  }
  if (best && best.gate.y - city.groundAt(best.gate.x, best.gate.z) > Math.max(90, Math.min(city.tallest, 420) * 0.44)) {
    // Now and then a gold speed ring, a little further out: boost to it.
    if (rand() < 0.18 + diff * 0.12) {
      best.gate.kind = "speed";
      best.gate.radius = Math.max(12, best.gate.radius - 2);
      return [best.gate];
    }
    // A pickup on the approach, a little off the line: worth a small detour.
    const g = best.gate;
    const t = 0.45 + rand() * 0.2;
    const side = (rand() - 0.5) * 30;
    const roll = rand();
    const kind: PickupKind = roll < 0.5 ? "boost" : roll < 0.75 ? "lift" : "time";
    g.pickup = {
      x: from.x + (g.x - from.x) * t + g.nz * -side,
      y: from.y + (g.y - from.y) * t + 4,
      z: from.z + (g.z - from.z) * t + g.nx * side,
      kind,
    };
    return [g];
  }
  // Running low. A real thermal if one is close; otherwise a lift ring, always
  // within reach, that hands the plane an updraft as it passes through.
  const nearT = [...city.thermals]
    .map((t) => ({ t, r: Math.hypot(t.x - from.x, t.z - from.z) }))
    .filter(({ r }) => r < 650)
    .sort((a, b) => a.r - b.r);
  for (const { t, r: reach } of nearT) {
    const land = city.groundAt(t.x, t.z);
    const baseAt = thermalCore(t, Math.max(land + 55, from.y - reach / GLIDE), city.breeze);
    const entry = Math.max(land + 55, city.roofAt(baseAt.x, baseAt.z, 110) + 30, from.y - reach / GLIDE - 6);
    if (entry > from.y - reach / GLIDE + 8 || clearOver(city, from.x, from.z, baseAt.x, baseAt.z) > from.y + 10) continue;
    const at = thermalCore(t, entry, city.breeze);
    const heading = Math.atan2(at.x - from.x, -(at.z - from.z));
    const top = entry + 110;
    const above = thermalCore(t, top, city.breeze);
    return [
      { x: at.x, y: entry, z: at.z, nx: Math.sin(heading), ny: 0, nz: -Math.cos(heading), kind: "ring", radius: 22, bonus: Math.round(reach / 19) + 4 },
      // A climb of 110 m takes about a minute at 2 m/s; the ring pays for it.
      { x: above.x, y: top, z: above.z, nx: 0, ny: 1, nz: 0, kind: "climb", radius: 120, bonus: 60 },
    ];
  }
  let lift: { gate: Gate; score: number } | null = null;
  for (let i = 0; i < 24; i++) {
    const heading = from.heading + (rand() - 0.5) * 2 * maxTurn;
    const dist = 130 + rand() * 50;
    const x = from.x + Math.sin(heading) * dist;
    const z = from.z - Math.cos(heading) * dist;
    if (Math.abs(x) > hx - 400 || Math.abs(z) > hz - 400) continue;
    // Never above what the plane can glide to (else it is unreachable from the start).
    const land = city.groundAt(x, z);
    const y = Math.max(Math.min(land + 50, from.y - dist / 12 - 2), from.y - dist / GLIDE - 3, land + 15);
    if (y < clearOver(city, from.x, from.z, x, z)) continue;
    if (!runOut(city, x, z, heading, y)) continue;
    // Low among towers is no place to be: lift rings lead out to open ground.
    const crowd = city.roofAt(x, z, 140) - y;
    const score = (overCity(city, x, z) ? 1 : 0) + (lost ? towardHome(heading) : 0) - Math.max(0, crowd + 30) / 8 + rand() * 0.2;
    if (!lift || score > lift.score) lift = { gate: { x, y, z, nx: Math.sin(heading), ny: 0, nz: -Math.cos(heading), kind: "lift", radius: 20, bonus: 8 }, score };
  }
  if (lift) return [lift.gate];
  // Boxed in: of sixteen short hops, the one with the most room above the roofs,
  // leaning toward the city's heart.
  const h = Math.atan2(centre.x - from.x, -(centre.z - from.z));
  let pick = { margin: -Infinity, x: 0, y: 0, z: 0, heading: from.heading };
  for (let k = 0; k < 16; k++) {
    const heading = from.heading + ((k - 7.5) / 8) * Math.PI;
    for (const dist of [140, 190]) {
      const x = from.x + Math.sin(heading) * dist;
      const z = from.z - Math.cos(heading) * dist;
      if (Math.abs(x) > hx - 400 || Math.abs(z) > hz - 400) continue;
      // Never above what the plane can glide to (else it is unreachable from the start).
    const land = city.groundAt(x, z);
    const y = Math.max(Math.min(land + 50, from.y - dist / 12 - 2), from.y - dist / GLIDE - 3, land + 15);
      const margin = y - clearOver(city, from.x, from.z, x, z) + Math.cos(h - heading) * 5 - Math.abs(wrapAngle(heading - from.heading)) * 8;
      if (margin > pick.margin) pick = { margin, x, y, z, heading };
    }
  }
  return [{ x: pick.x, y: pick.y, z: pick.z, nx: Math.sin(pick.heading), ny: 0, nz: -Math.cos(pick.heading), kind: "lift", radius: 24, bonus: 8 }];
}

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Whether the plane can still glide into this gate from where it actually is.
 * Rings are planned from the previous ring's height; a pilot who has sunk below
 * that plan gets a fresh course from their real position instead of a ring
 * they cannot reach (or a tower in the way).
 */
export function reachable(gate: Gate, p: { x: number; y: number; z: number }) {
  if (gate.kind === "climb") return true;
  const dist = Math.hypot(gate.x - p.x, gate.z - p.z);
  return p.y - dist / GLIDE >= gate.y - gate.radius * 0.6;
}

/** Heading out of a gate, for laying the next one. */
export function exitOf(gate: Gate, previous: { x: number; z: number }) {
  const heading = gate.kind === "climb" ? Math.atan2(gate.x - previous.x, -(gate.z - previous.z)) : Math.atan2(gate.nx, -gate.nz);
  // A lift ring's updraft carries the plane up ~40 m; plan the next ring from there
  // (conservatively), or a chain of lift rings would step down into the towers.
  return { x: gate.x, y: gate.y + (gate.kind === "lift" ? 30 : 0), z: gate.z, heading };
}

/** Whether the step from a to b passed through the gate (dead centre counts as perfect), or left it behind. */
export function crossing(gate: Gate, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): "perfect" | "through" | "missed" | null {
  const da = (a.x - gate.x) * gate.nx + (a.y - gate.y) * gate.ny + (a.z - gate.z) * gate.nz;
  const db = (b.x - gate.x) * gate.nx + (b.y - gate.y) * gate.ny + (b.z - gate.z) * gate.nz;
  if (da < 0 && db >= 0) {
    const t = da / (da - db);
    const px = a.x + (b.x - a.x) * t - gate.x;
    const py = a.y + (b.y - a.y) * t - gate.y;
    const pz = a.z + (b.z - a.z) * t - gate.z;
    const off = Math.hypot(px, py, pz);
    if (off <= gate.radius) return off <= gate.radius * 0.35 && (gate.kind === "ring" || gate.kind === "speed") ? "perfect" : "through";
  }
  return db > 60 && gate.kind !== "climb" ? "missed" : null;
}
