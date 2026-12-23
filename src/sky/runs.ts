// Timed runs on a fixed course: the daily route (the same rings for everyone
// in a city on a given day) and landmark missions (short tours with photo
// stops). Both are raced against the clock and against your own best run,
// which flies beside you as a see-through ghost plane.
import type { CityId } from "./tileformat";

export type RunKind = "free" | "daily" | "mission";

/** Rings on the daily route. */
export const DAILY_RINGS = 12;
/** Seconds added for a missed ring on the daily route. */
export const MISS_PENALTY = 5;
/** Seconds a time orb takes off a timed run. */
export const ORB_CREDIT = 2;
/** A timed run that goes on this long ends. */
export const RUN_LIMIT = 600;

/** Today's date in UTC, so the route is the same wherever the player is. */
export function utcDay(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

/** A stable seed for the course random generator (FNV-1a, folded into 1…2^31−2). */
export function hashSeed(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h % 2147483646) + 1;
}

export const dailySeed = (city: CityId, day: string) => hashSeed(`sky-daily:${city}:${day}`);

export interface Place {
  name: string;
  x: number;
  z: number;
  height: number;
  radius: number;
}

export interface Mission {
  id: string;
  city: CityId;
  title: string;
  /** Photo stops in order, by the names the city's map gives them. */
  stops: string[];
  /** A landing mission: the pad to put it down on (landing.ts). It has no photo stops. */
  land?: string;
}

export const MISSIONS: Mission[] = [
  { id: "dubai-helipad", city: "dubai", title: "Land on the Burj Al Arab", stops: [], land: "burj-al-arab" },
  { id: "delhi-lawns", city: "delhi", title: "Land on Kartavya Path", stops: [], land: "kartavya" },
  { id: "bengaluru-pitch", city: "bengaluru", title: "Land at the Chinnaswamy", stops: [], land: "chinnaswamy" },
  { id: "dubai-downtown", city: "dubai", title: "Downtown towers", stops: ["Burj Khalifa", "Museum of the Future", "Index Tower", "Gevora Hotel"] },
  { id: "dubai-marina", city: "dubai", title: "Marina to Ain Dubai", stops: ["Princess Tower", "Cayan Tower", "Ain Dubai"] },
  { id: "delhi-kartavya", city: "delhi", title: "Kartavya Path", stops: ["Rashtrapati Bhavan", "Parliament House", "National Museum", "India Gate"] },
  { id: "delhi-old", city: "delhi", title: "Old Delhi", stops: ["Connaught Place", "Ajmeri Gate", "Jama Masjid", "Red Fort"] },
  { id: "bengaluru-cubbon", city: "bengaluru", title: "Around Cubbon Park", stops: ["Vidhana Soudha", "Karnataka High Court", "Chinnaswamy Stadium", "UB City"] },
  { id: "bengaluru-palace", city: "bengaluru", title: "Palace to the Basilica", stops: ["Bangalore Palace", "National Gallery of Modern Arts", "St Mary's Basilica"] },
];

export const missionsFor = (city: CityId) => MISSIONS.filter((m) => m.city === city);

/** The mission's stops on this city's map, or null if any of them is missing. */
export function missionStops(mission: Mission, places: Place[]): Place[] | null {
  const stops = mission.stops.map((name) => places.find((p) => p.name === name));
  return stops.every(Boolean) ? (stops as Place[]) : null;
}

/** Close enough for the photo: beside the place and not far above it. */
export function atStop(stop: Place, x: number, z: number, heightAboveGround: number) {
  return Math.hypot(x - stop.x, z - stop.z) < stop.radius + 120 && heightAboveGround < stop.height + 260;
}

/** Where a mission starts: 450 m out from the first stop, lined up for the second. */
export function missionStart(stops: Place[]) {
  const [a, b] = stops;
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const ux = (b.x - a.x) / len;
  const uz = (b.z - a.z) / len;
  // Lined up to pass just beside the first stop, close enough for the photo but clear of its walls.
  const side = a.radius + 70;
  const x = a.x - ux * 450 - uz * side;
  const z = a.z - uz * 450 + ux * side;
  return { x, z, heading: Math.atan2(ux, -uz) };
}

/** A fair target time: the tour's length at a brisk glide, with some room for turns. */
export function parTime(stops: Place[], start: { x: number; z: number }) {
  let metres = 0;
  let at = start;
  for (const s of stops) {
    metres += Math.hypot(s.x - at.x, s.z - at.z);
    at = s;
  }
  return Math.round(((metres / 27) * 1.3) / 5) * 5;
}

/** 83.44 → "1:23.4" */
export function formatTime(seconds: number) {
  const tenths = Math.max(0, Math.round(seconds * 10));
  const m = Math.floor(tenths / 600);
  const s = (tenths % 600) / 10;
  return `${m}:${s < 10 ? "0" : ""}${s.toFixed(1)}`;
}

/** "−1.2s" or "+0.8s" against the best run. */
export function formatDelta(seconds: number) {
  const r = Math.round(seconds * 10) / 10;
  return `${r <= 0 ? "−" : "+"}${Math.abs(r).toFixed(1)}s`;
}

/* ---------------- The ghost: a best run, recorded ten times a second ---------------- */

export const GHOST_HZ = 10;
const PER = 7; // x, y, z, and the plane's turn as a quaternion

export interface Ghost {
  /** The run's time, with any penalties. */
  time: number;
  /** Flight time at each ring (daily) or photo stop (mission). */
  splits: number[];
  /** x, y, z in decimetres and the quaternion ×1000, PER numbers a frame. */
  frames: number[];
}

export function recordFrame(frames: number[], p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number; w: number }) {
  frames.push(Math.round(p.x * 10), Math.round(p.y * 10), Math.round(p.z * 10), Math.round(q.x * 1000), Math.round(q.y * 1000), Math.round(q.z * 1000), Math.round(q.w * 1000));
}

export function encodeGhost(g: Ghost) {
  return JSON.stringify({ v: 1, t: Math.round(g.time * 10), s: g.splits.map((s) => Math.round(s * 10)), f: g.frames });
}

export function decodeGhost(text: string | null): Ghost | null {
  if (!text) return null;
  try {
    const o = JSON.parse(text) as { v?: number; t?: number; s?: number[]; f?: number[] };
    if (o.v !== 1 || !Number.isFinite(o.t) || !Array.isArray(o.f) || o.f.length % PER !== 0 || !o.f.length) return null;
    if (!o.f.every(Number.isFinite)) return null;
    return { time: o.t! / 10, splits: (o.s ?? []).filter(Number.isFinite).map((s) => s / 10), frames: o.f };
  } catch {
    return null;
  }
}

/** The ghost at flight time t: position and turn, eased between recorded frames. False once it has finished. */
export function ghostAt(g: Ghost, t: number, pos: { x: number; y: number; z: number }, quat: { x: number; y: number; z: number; w: number }) {
  const count = g.frames.length / PER;
  const f = Math.max(0, t * GHOST_HZ);
  const i = Math.floor(f);
  if (i >= count - 1) {
    if (i > count - 1 + GHOST_HZ) return false; // lingers a second at its finish, then goes
    read(g.frames, count - 1, count - 1, 0, pos, quat);
    return true;
  }
  read(g.frames, i, i + 1, f - i, pos, quat);
  return true;
}

function read(fr: number[], a: number, b: number, k: number, pos: { x: number; y: number; z: number }, quat: { x: number; y: number; z: number; w: number }) {
  const A = a * PER;
  const B = b * PER;
  const mix = (o: number) => fr[A + o] + (fr[B + o] - fr[A + o]) * k;
  pos.x = mix(0) / 10;
  pos.y = mix(1) / 10;
  pos.z = mix(2) / 10;
  // Neighbouring frames are close: a normalised blend is as good as a slerp here.
  let qx = mix(3), qy = mix(4), qz = mix(5), qw = mix(6);
  if (fr[A + 3] * fr[B + 3] + fr[A + 4] * fr[B + 4] + fr[A + 5] * fr[B + 5] + fr[A + 6] * fr[B + 6] < 0) {
    // Opposite hemispheres: take the short way round.
    qx = fr[A + 3] * (1 - k) - fr[B + 3] * k;
    qy = fr[A + 4] * (1 - k) - fr[B + 4] * k;
    qz = fr[A + 5] * (1 - k) - fr[B + 5] * k;
    qw = fr[A + 6] * (1 - k) - fr[B + 6] * k;
  }
  const n = Math.hypot(qx, qy, qz, qw) || 1;
  quat.x = qx / n;
  quat.y = qy / n;
  quat.z = qz / n;
  quat.w = qw / n;
}

/* ---------------- Keys and links ---------------- */

export const runKey = (kind: Exclude<RunKind, "free">, city: CityId, id: string) => (kind === "daily" ? `daily-${city}-${id}` : `mission-${id}`);

/** A link that opens today's route in a city with a time for a friend to beat. */
export function shareLink(page: string, city: CityId, day: string, seconds: number) {
  const url = new URL(page);
  url.search = "";
  url.hash = "credits";
  url.searchParams.set("daily", city);
  url.searchParams.set("d", day);
  url.searchParams.set("beat", String(Math.round(seconds * 10)));
  return url.toString();
}

/** A friend's time from a shared link, if it is for today's route. */
export function parseShare(search: string, today: string, cities: readonly CityId[]): { city: CityId; seconds: number } | null {
  const q = new URLSearchParams(search);
  const city = q.get("daily") as CityId | null;
  const tenths = Number(q.get("beat"));
  if (!city || !cities.includes(city) || q.get("d") !== today || !Number.isFinite(tenths) || tenths <= 0 || tenths > RUN_LIMIT * 10) return null;
  return { city, seconds: tenths / 10 };
}
