// What a face does when it is doing nothing. Like lifeAt in pose.ts these are plain
// functions of the clock: worked out afresh for every frame, so nothing adds up, and
// the same moment always gives the same face. Every number is the share of a face
// shape (scripts/blender/pilot/captain/shapes.py), all small enough to feel, not see.
const roll = (n: number) => { const x = Math.sin(n * 91.7 + 4.1) * 24634.6345; return x - Math.floor(x); };
const ease = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
/** Slow wander between 0 and 1: a new aim every `every` seconds. */
const wander = (t: number, every: number, seed: number) => { const s = t / every, i = Math.floor(s); return roll(i + seed) + (roll(i + 1 + seed) - roll(i + seed)) * ease(s - i); };
/** Something that happens once in each stretch of `every` seconds, or not: quick on, held, slow off. */
const now = (t: number, every: number, seed: number, odds: number, on: number, hold: number, off: number) => {
  const i = Math.floor(t / every); if (roll(i + seed) > odds) return 0;
  const u = t - i * every - roll(i + seed + 0.5) * (every - on - hold - off); return u <= 0 ? 0 : u < on ? ease(u / on) : u < on + hold ? 1 : 1 - ease((u - on - hold) / off);
};
export interface Face { browUp: number; frown: number; squint: number; press: number; corner: number; jaw: number; flare: number; wide: number }
/** The face at t seconds, breath from 0 (out) to 1 (in). */
export function faceAt(t: number, breath: number): Face {
  return {
    browUp: 0.05 * wander(t, 3.1, 1) + 0.28 * now(t, 9.7, 20, 0.6, 0.18, 0.45, 0.7),
    frown: 0.10 * wander(t, 5.3, 40) + 0.16 * now(t, 15.1, 60, 0.45, 0.35, 0.9, 1.1),
    squint: 0.10 * wander(t, 4.1, 80),
    press: 0.06 * wander(t, 3.7, 100) + 0.5 * now(t, 13.3, 120, 0.5, 0.25, 0.35, 0.6),
    corner: 0.22 * wander(t, 4.7, 140),
    jaw: 0.14 * wander(t, 3.3, 160),
    flare: 0.10 + 0.45 * Math.max(0, breath - 0.35) / 0.65,
    wide: 0.16 * wander(t, 2.9, 180),
  };
}
/** Pupil radius in mm: smaller in the sun, never quite still, a touch wider just after a blink. */
export const pupilAt = (t: number, sunlit: number, blink: number) => 2.15 - 0.62 * Math.min(1, Math.max(0, sunlit)) + 0.07 * Math.sin(t * 1.9) * Math.sin(t * 0.71 + 1) + 0.12 * blink;
/** How far the lids ride along with an eye that looks `pitch` radians up (down below 0): the share of lidDown. */
export const lidFollow = (pitch: number) => Math.min(1, Math.max(-0.55, -pitch * 3.1));
