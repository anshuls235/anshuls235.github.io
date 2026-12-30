// Small turns laid over an animated pose. The mixer writes a bone only when its
// clip value changes, so at rest a bone keeps whatever was last put on it, and a
// turn added to it every frame would add up. `begin` puts every bone back to the
// clip's own pose first, so each frame starts clean however often it is drawn.
import * as THREE from "three";

export const DEG = Math.PI / 180;
/** The most his head may turn away from the pose, whatever asks for it. */
export const HEAD_LIMIT = 20 * DEG;

export class PoseKeeper {
  private clean = new Map<THREE.Object3D, THREE.Quaternion>();
  constructor(private mixer: THREE.AnimationMixer, bones: THREE.Object3D[]) { for (const b of bones) this.clean.set(b, b.quaternion.clone()); }
  /** Move the clip to t and leave every bone exactly where the clip has it. */
  begin(t: number) {
    for (const [b, q] of this.clean) b.quaternion.copy(q);
    this.mixer.setTime(t);
    for (const [b, q] of this.clean) q.copy(b.quaternion);
  }
}

/** Yaw and pitch for the head, held inside the limit as one angle. */
export function headTurn(yaw: number, pitch: number) {
  if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return { yaw: 0, pitch: 0 };
  const a = Math.hypot(yaw, pitch), k = a > HEAD_LIMIT ? HEAD_LIMIT / a : 1;
  return { yaw: yaw * k, pitch: pitch * k };
}

const p = new THREE.Vector3(), s = new THREE.Vector3(), a = new THREE.Quaternion(), b = new THREE.Quaternion(), f = new THREE.Vector3();
/** How far the head faces away from the chest about the upright axis, in degrees, given each bone's rest facing. */
export function headAngle(head: THREE.Object3D, chest: THREE.Object3D, rest: THREE.Quaternion) {
  head.matrixWorld.decompose(p, a, s); chest.matrixWorld.decompose(p, b, s);
  f.set(0, 0, 1).applyQuaternion(b.invert().multiply(a).multiply(rest));
  return Math.atan2(f.x, f.z) / DEG;
}

const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler();
/** Turn a node by R given in the pilot's own frame, on top of its pose. */
export function turnBy(o: THREE.Object3D, R: THREE.Quaternion, pilotQ: THREE.Quaternion) {
  o.parent!.getWorldQuaternion(q1); q1.premultiply(q2.copy(pilotQ).invert()); // parent in the pilot's frame
  o.quaternion.premultiply(new THREE.Quaternion().copy(q1).invert().multiply(R).multiply(q1)); o.updateMatrixWorld(true);
}
/** The furthest his head may lean to a side. */
export const TILT_LIMIT = 6 * DEG;
/** Share a turn between neck and head. */
export function aimHead(neck: THREE.Object3D | null, head: THREE.Object3D | null, go: { yaw: number; pitch: number }, pilotQ: THREE.Quaternion, tilt = 0) {
  const lean = Number.isFinite(tilt) ? Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, tilt)) : 0;
  if (neck) turnBy(neck, new THREE.Quaternion().setFromEuler(e.set(go.pitch * 0.35, go.yaw * 0.35, lean * 0.4, "YXZ")), pilotQ);
  if (head) turnBy(head, new THREE.Quaternion().setFromEuler(e.set(go.pitch * 0.65, go.yaw * 0.65, lean * 0.6, "YXZ")), pilotQ);
}

const spin = new THREE.Vector3(), way = new THREE.Vector3(), at = new THREE.Vector3(), slerped = new THREE.Quaternion();
/** Roll an eye so that `forward` (its own axis) points at a place in the world, never past `limit`. */
export function lookAtPoint(eye: THREE.Object3D, rest: THREE.Quaternion, forward: THREE.Vector3, target: THREE.Vector3, k: number, limit: number) {
  eye.quaternion.copy(rest); eye.updateMatrixWorld(true);
  eye.matrixWorld.decompose(at, q1, spin);
  way.copy(target).sub(at).normalize(); spin.copy(forward).applyQuaternion(q1).normalize();
  const turn = spin.angleTo(way);
  if (!(turn > 1e-5) || !(k > 0)) return;
  slerped.identity().slerp(q2.setFromUnitVectors(spin, way), k * Math.min(1, limit / turn));
  eye.parent!.getWorldQuaternion(q1);
  eye.quaternion.premultiply(q2.copy(q1).invert().multiply(slerped).multiply(q1)); eye.updateMatrixWorld(true);
}

// Small signs of life. Each is a plain function of the clock, worked out afresh
// for every frame, so nothing can build up however long he sits there.
const roll = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const ease = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
/** He turns with a straight face. Only when he has come all the way round (the turn ends at 0.78) and has looked at you for a moment does the smile begin, by the clock, and it takes this long to come and to go, in seconds. */
export const SMILE_FROM = 0.785, SMILE_WAIT = 0.45, SMILE_S = 1.7, SMILE_GO = 0.5;
/** While he is turned away there is no smile, however fast the page is scrolled back. */
export const smileMay = (q: number) => ease((q - 0.72) / 0.06);
/** One smile, in the order a real one comes: the eyes begin, then the mouth follows. */
export const smileParts = (s: number) => ({ eyes: ease(s / 0.7), corners: ease(s / 0.5) * (1 - ease((s - 0.35) / 0.45)), mouth: ease((s - 0.32) / 0.68) });
/** A blink: two frames down, one shut, about four to ease open, at 24 a second. */
const DOWN = 0.07, SHUT = 0.082;
export const BLINK_S = 0.262;
export const lidAt = (u: number) => (u <= 0 || u >= BLINK_S ? 0 : u < DOWN ? (u / DOWN) ** 1.6 : u < SHUT ? 1 : (1 - (u - SHUT) / (BLINK_S - SHUT)) ** 2);
export interface Life { breath: number; blink: number; gazeX: number; gazeY: number; nod: number; lean: number; drift: number }
export function lifeAt(t: number): Life {
  // One blink in every stretch of 3.7 s, at no fixed moment, and now and then a second straight after.
  const slot = Math.floor(t / 3.7), s = t - slot * 3.7, first = 0.3 + roll(slot) * 2.5;
  const lid = (from: number) => lidAt(s - from);
  const blink = Math.max(lid(first), roll(slot + 0.5) > 0.8 ? lid(first + 0.34) : 0);
  // The eyes settle on a new spot every second or two, a degree at most from the viewer.
  const g = Math.floor(t / 1.3), u = ease((t / 1.3 - g) / 0.05), spot = (n: number, c: number) => (roll(n * 2 + c) - 0.5) * (roll(n + 0.3) > 0.45 ? 1 : 0.15);
  const gaze = (c: number) => (spot(g - 1, c) + (spot(g, c) - spot(g - 1, c)) * u) * 2.2 * DEG;
  return {
    breath: 0.5 - 0.5 * Math.cos((t / 4.4) * Math.PI * 2),
    blink, gazeX: gaze(0), gazeY: gaze(0.5) * 0.6,
    nod: (Math.sin(t * 0.61) * 0.45 + Math.sin(t * 1.13 + 1) * 0.25) * DEG,
    drift: (Math.sin(t * 0.37 + 1) * 0.8 + Math.sin(t * 0.83) * 0.4) * DEG,
    lean: (Math.sin(t * 0.43 + 2) * 0.5 + Math.sin(t * 0.97) * 0.2) * DEG,
  };
}
