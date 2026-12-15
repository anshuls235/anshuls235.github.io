// The physics behind the bag tags. Each tag is a pendulum hanging from the
// bag handle by its strap: it swings when the belt speeds up or slows down, when a
// mouse brushes it or when someone drags and lets go, and it knocks its
// neighbours along. Angles are in degrees, clockwise positive (as CSS rotate),
// and never pass LIMIT, so a tag always stays on the belt.
//
// A tag is a card hw either side of its strap, from y0 to y1 below the pivot,
// with a small resting tilt of its own. Two neighbours collide when the edge
// of one goes inside the other; they are turned apart round their pivots and
// trade speed.
//
// Kept free of the DOM so it can be tested on its own.

export type Body = {
  a: number; // swing angle, degrees
  w: number; // angular speed, degrees per second
  hw: number; // half the tag's width, px
  y0: number; // pivot to the top of the tag, px
  y1: number; // pivot to the bottom of the tag, px
  tilt: number; // the tag's own resting tilt, degrees
  held: boolean; // a pointer has it
  t: number; // where the pointer wants it, degrees
};

export const LIMIT = 24;
const K = 26; // gravity over length: a swing takes about 1.2 s
const DAMP = 2.6; // air and strap friction: a hard swing dies down in about four seconds
const BOUNCE = 0.35; // how much of a knock comes back
const RAD = Math.PI / 180;

export const body = (hw = 125, y0 = 35, y1 = 423, tilt = 0): Body => ({ a: 0, w: 0, hw, y0, y1, tilt, held: false, t: 0 });

const clampA = (a: number) => Math.max(-LIMIT, Math.min(LIMIT, a));
// Lever for the belt's pull: roughly where the tag's weight sits.
const lever = (b: Body) => b.y0 + (b.y1 - b.y0) * 0.92;

// Move every tag on by dt seconds. `push` is how hard the handle itself is
// accelerating sideways, px/s² (right is positive). `pitch[i]` is the
// distance between the straps of tag i and tag i + 1, px.
export function step(bodies: Body[], pitch: number[], dt: number, push = 0) {
  for (const b of bodies) {
    if (b.held) {
      const to = b.a + (clampA(b.t) - b.a) * Math.min(1, dt * 22);
      b.w = b.w * 0.4 + (0.6 * (to - b.a)) / dt;
      b.a = to;
      continue;
    }
    const acc = -K * Math.sin(b.a * RAD) / RAD - DAMP * b.w + (push * Math.cos(b.a * RAD)) / lever(b) / RAD;
    b.w += acc * dt;
    b.a += b.w * dt;
  }
  for (const b of bodies) {
    if (Math.abs(b.a) <= LIMIT) continue;
    b.a = Math.sign(b.a) * LIMIT;
    if (b.w * b.a > 0) b.w *= -0.3;
  }
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i + 1 < bodies.length; i++) knock(bodies[i], bodies[i + 1], pitch[i] ?? 280);
  }
}

const turn = (b: Body, x: number, y: number, sign: 1 | -1) => {
  const r = sign * (b.a + b.tilt) * RAD, c = Math.cos(r), s = Math.sin(r);
  return { x: x * c - y * s, y: x * s + y * c };
};

// The deepest the two tags overlap: how far, and how far below each pivot
// the contact is (the lever each tag turns on). Checks points down the left
// tag's right edge against the right tag, and the other way round.
export function overlap(l: Body, r: Body, pitch: number) {
  let best = { d: 0, yl: 1, yr: 1 };
  for (let k = 0; k <= 4; k++) {
    const yl = l.y0 + ((l.y1 - l.y0) * k) / 4;
    const p = turn(l, l.hw, yl, 1);
    const q = turn(r, p.x - pitch, p.y, -1);
    if (q.x > -r.hw && q.x < r.hw && q.y > r.y0 && q.y < r.y1 && q.x + r.hw > best.d) best = { d: q.x + r.hw, yl, yr: q.y };
    const yr = r.y0 + ((r.y1 - r.y0) * k) / 4;
    const p2 = turn(r, -r.hw, yr, 1);
    const q2 = turn(l, p2.x + pitch, p2.y, -1);
    if (q2.x > -l.hw && q2.x < l.hw && q2.y > l.y0 && q2.y < l.y1 && l.hw - q2.x > best.d) best = { d: l.hw - q2.x, yl: q2.y, yr };
  }
  return best;
}

function knock(l: Body, r: Body, pitch: number) {
  const hit = overlap(l, r, pitch);
  if (hit.d <= 0.01 || (l.held && r.held)) return;
  // Tags with their own resting tilt may just kiss when hanging straight;
  // only what goes past that counts, so they can always come to rest.
  const al = l.a, ar = r.a;
  l.a = r.a = 0;
  hit.d -= overlap(l, r, pitch).d;
  l.a = al; r.a = ar;
  if (hit.d <= 0.01) return;
  // Turn them apart round their pivots: the left one clockwise, the right one
  // anticlockwise. Each takes half, or all of it if the other is held. What
  // one cannot take, because it is at the limit, the other takes; and if
  // neither free tag can, the held one gives way.
  const lv = Math.max(hit.yl, 24), rv = Math.max(hit.yr, 24);
  let rest = hit.d;
  const moveL = (d: number) => { const was = l.a; l.a = clampA(l.a + d / lv / RAD); rest -= (l.a - was) * RAD * lv; };
  const moveR = (d: number) => { const was = r.a; r.a = clampA(r.a - d / rv / RAD); rest -= (was - r.a) * RAD * rv; };
  if (!l.held) moveL(r.held ? rest : rest / 2);
  if (!r.held && rest > 0) moveR(rest);
  if (!l.held && rest > 0) moveL(rest);
  if (rest > 0.5 && l.held) moveL(rest);
  if (rest > 0.5 && r.held) moveR(rest);
  // Trade speed at the contact, if they are still closing.
  const ul = -lv * l.w * RAD, ur = -rv * r.w * RAD;
  if (ul <= ur) return;
  const set = (b: Body, u: number, v: number) => { b.w = -u / v / RAD; };
  if (l.held) set(r, ul + BOUNCE * (ul - ur), rv);
  else if (r.held) set(l, ur - BOUNCE * (ul - ur), lv);
  else {
    const mid = (ul + ur) / 2, half = (ul - ur) / 2;
    set(l, mid - BOUNCE * half, lv);
    set(r, mid + BOUNCE * half, rv);
  }
}

export const settled = (bodies: Body[]) =>
  bodies.every((b) => !b.held && Math.abs(b.a) < 0.08 && Math.abs(b.w) < 1.2);
