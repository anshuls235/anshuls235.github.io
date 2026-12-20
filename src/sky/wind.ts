// The wind the plane flies in, apart from the physics that uses it (glider.ts).
// Pure functions, so the daily route and missions can give every visitor the
// same wind and the same gusts at the same moment of a flight.
import { seeded } from "./course";

export type Breeze = { x: number; z: number };

/**
 * Wind picks up with height over a city. The power law with an exponent of
 * 0.2 (rough ground, towns) is the usual engineering fit. The breeze a city
 * carries is the wind at 100 m, so this is 1 there, about 0.63 at 10 m and
 * about 1.25 at 300 m. Capped so a dive to the rooftops still feels the wind.
 */
export function shear(heightAboveGround: number) {
  const h = Math.max(4, heightAboveGround);
  return Math.min(1.3, Math.max(0.5, (h / 100) ** 0.2));
}

/**
 * The wind for a daily route or a mission: the city's usual breeze, turned and
 * scaled by the run's seed, so it is the same for everyone flying that run.
 */
export function seededBreeze(base: Breeze, seed: number): Breeze {
  const rand = seeded(seed ^ 0x5a17);
  const turn = (rand() - 0.5) * ((80 * Math.PI) / 180); // up to 40° either way
  const scale = 0.9 + rand() * 0.5;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return { x: (base.x * c - base.z * s) * scale, z: (base.x * s + base.z * c) * scale };
}

export interface Gust {
  /** Seconds into the flight it starts. */
  at: number;
  /** How long it lasts, seconds. */
  dur: number;
  /** Extra wind at its peak, as a share of the breeze, plus a fixed floor (m/s). */
  gain: number;
  /** How far it veers from the breeze, radians. */
  turn: number;
}

/** A flight's gusts, one every 9 to 16 seconds after the first few seconds. */
export function planGusts(seed: number, span = 400): Gust[] {
  const rand = seeded(seed ^ 0x9e37);
  const gusts: Gust[] = [];
  let at = 10 + rand() * 6;
  while (at < span) {
    const dur = 2.6 + rand() * 1.6;
    gusts.push({ at, dur, gain: 0.25 + rand() * 0.2, turn: (rand() - 0.5) * ((60 * Math.PI) / 180) });
    at += dur + 9 + rand() * 7;
  }
  return gusts;
}

/**
 * Floor for a gust, m/s: even a calm day has a few puffs. With the gain above,
 * a gust peaks at about 1.4 to 1.6 times the breeze, the usual gust factor
 * over towns.
 */
export const GUST_FLOOR = 1.5;
/** Ceiling for a gust, m/s, so a gusty headwind slows the plane but never stops it. */
export const GUST_MAX = 4;

/**
 * The gust blowing at a moment of the flight: extra horizontal wind (m/s, at
 * 100 m) and how strong it is now, 0…1. It swells and fades smoothly.
 */
export function gustAt(gusts: Gust[], breeze: Breeze, t: number) {
  const speed = Math.hypot(breeze.x, breeze.z);
  const dir = speed > 0.05 ? Math.atan2(breeze.x, breeze.z) : 0;
  for (const g of gusts) {
    if (t < g.at) break;
    if (t > g.at + g.dur) continue;
    const level = Math.sin((Math.PI * (t - g.at)) / g.dur) ** 2;
    const push = Math.min(GUST_MAX, speed * g.gain + GUST_FLOOR) * level;
    const a = dir + g.turn;
    return { x: Math.sin(a) * push, z: Math.cos(a) * push, level };
  }
  return { x: 0, z: 0, level: 0 };
}

/**
 * How the wind meets the plane, for the wind badge: the angle it blows toward,
 * measured from the plane's track (0 straight ahead, so a tailwind), and the
 * word for it.
 */
export function windSide(breeze: Breeze, trackHeading: number) {
  const toward = Math.atan2(breeze.x, -breeze.z);
  const rel = Math.atan2(Math.sin(toward - trackHeading), Math.cos(toward - trackHeading));
  const deg = Math.abs((rel * 180) / Math.PI);
  const side = deg <= 50 ? "Tailwind" : deg >= 130 ? "Headwind" : "Crosswind";
  return { rel, side };
}
