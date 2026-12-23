// Landings. A gentle touchdown on open ground ends any flight with a bonus,
// and each city has one landing mission: a glide path of rings down to a
// marked spot that is really there, scored by how close to the middle you stop.
import type { CityId } from "./tileformat";
import type { Gate } from "./course";

export interface Pad {
  id: string;
  city: CityId;
  name: string;
  x: number;
  z: number;
  /** Height of the deck above the ground, m. */
  height: number;
  /** How far from the middle still counts, m. */
  radius: number;
  /** A lawn or a pitch is longer along the approach: how many times the radius. */
  long?: number;
  /** The lowest the rings may come, to clear a stand or a wall in front, m. */
  sill?: number;
  /** Track of the approach, radians clockwise from north. */
  heading: number;
  /** One line for the mission list. */
  note: string;
}

const track = (x0: number, z0: number, x1: number, z1: number) => Math.atan2(x1 - x0, -(z1 - z0));

/** The helipad is the one on the game's Burj Al Arab model; the others are open ground on the map. */
export const PADS: Pad[] = [
  { id: "burj-al-arab", city: "dubai", name: "Burj Al Arab helipad", x: -2466, z: -687, height: 213, radius: 15, heading: 0.36, note: "In from the sea to the helipad, 210 m up" },
  { id: "kartavya", city: "delhi", name: "Kartavya Path lawns", x: 12605, z: 3435, height: 0, radius: 26, long: 2.6, heading: track(10484, 3323, 13425, 3478), note: "Over the Secretariat, down to the lawns before India Gate" },
  { id: "chinnaswamy", city: "bengaluru", name: "Chinnaswamy Stadium", x: -2427, z: 1023, height: 0.2, radius: 62, sill: 52, heading: 2.2, note: "Over the stand and down onto the pitch" },
];

/** Metres forward for each metre down on the approach: a little steeper than a free glide. */
export const SLOPE = 7;
const RUN_IN = 1450;
/** Landings are made into a light breeze, m/s. */
export const HEADWIND = 2.2;

export const along = (pad: Pad, back: number) => ({ x: pad.x - Math.sin(pad.heading) * back, z: pad.z + Math.cos(pad.heading) * back });

/** How high the glide path runs this far from the pad. */
export const pathAt = (pad: Pad, back: number) => (pad.sill ? pad.sill - 6 + Math.max(0, back - 72) / SLOPE : back / SLOPE + 5);

/** Where the approach begins, and how high: on the glide path, lined up. */
export function padStart(pad: Pad, deck: number) {
  const at = along(pad, RUN_IN);
  return { ...at, y: deck + pathAt(pad, RUN_IN) + 8, heading: pad.heading };
}

/** Four rings down the glide path. Once past one of them it is gone: the pad is what counts. */
export function approachGates(pad: Pad, deck: number, from = RUN_IN): Gate[] {
  return (pad.sill ? [1050, 740, 460, 150, 72] : [1050, 740, 460, 230])
    .filter((d) => d < from - 90)
    .map((d) => ({ ...along(pad, d), y: deck + pathAt(pad, d), nx: Math.sin(pad.heading), ny: 0, nz: -Math.cos(pad.heading), kind: "ring" as const, radius: 11 + d / 130, bonus: 0 }));
}

/** Metres from the middle, or -1 when the wheels are not on the pad. */
export function onPad(pad: Pad, deck: number, x: number, y: number, z: number) {
  const d = Math.hypot(x - pad.x, z - pad.z), sin = Math.sin(pad.heading), cos = Math.cos(pad.heading);
  const run = (x - pad.x) * sin - (z - pad.z) * cos, side = (x - pad.x) * cos + (z - pad.z) * sin;
  return Math.hypot(run / (pad.long ?? 1), side) <= pad.radius && y <= deck + 0.95 && y > deck - 5 ? d : -1;
}

export type Touch = { smooth: boolean; words: string; points: number };
/** How a touchdown went, from the sink rate (m/s, positive down) and bank (radians). */
export function gradeTouch(sink: number, bank: number): Touch {
  if (sink > 5.5 || Math.abs(bank) > 0.6) return { smooth: false, words: "Hard landing", points: 0 };
  if (sink > 3.2) return { smooth: true, words: "Firm landing", points: 150 };
  if (sink > 1.7) return { smooth: true, words: "Smooth landing", points: 300 };
  return { smooth: true, words: "Greaser! Perfect landing", points: 500 };
}

/** Seconds off (or on) the clock for where on the pad you stopped. */
export function padCredit(pad: Pad, distance: number) {
  const k = distance / pad.radius;
  return k > 1 ? 4 : k < 0.2 ? -8 : k < 0.45 ? -4 : k < 0.75 ? -1 : 0;
}
