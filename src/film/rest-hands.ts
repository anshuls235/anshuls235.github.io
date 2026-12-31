// How his hands lie once he has turned round: worked out from the finger bones, once,
// when he is loaded. Fingers fall together and curl loosely, each a little more than the
// one before; the thumb lies along the hand; the wrist runs straight on from the arm.
import * as THREE from "three";

export interface RestHand {
  /** Where the wrist lies, and which way the elbow points, in his own frame: x to his left, y up, z ahead, metres. */
  at: number[]; elbow: number[];
  /** Which way the fingers point, and which way the palm faces. */
  fingers: number[]; palm: number[];
  /** Bend at the three joints of the index, middle, ring and little finger, in radians. */
  curl: number[][];
  /** How far the fingers close up beside the middle one, 0 to 1; a value past 1 crosses them. */
  close: number[];
  /** The thumb: how far it comes in to lie along the fingers and down under the palm, each 0 to 1, and its bend. */
  thumb: number[];
}

export const REST: Record<"L" | "R", RestHand> = {
  L: { at: [0.19, 0.224, 0.17], elbow: [0.6, 0.25, -0.6], fingers: [-0.34, -0.2, 1], palm: [-0.25, -1, -0.2], curl: [[0.22, 0.38, 0.2], [0.25, 0.4, 0.2], [0.29, 0.41, 0.21], [0.32, 0.43, 0.22]], close: [1.15, 1, 1.05, 1.15], thumb: [0.78, 0.25, 0.2] },
  R: { at: [-0.15, 0.224, 0.13], elbow: [-0.55, -0.25, -0.6], fingers: [0.38, -0.21, 1], palm: [0.25, -1, -0.2], curl: [[0.28, 0.4, 0.21], [0.3, 0.41, 0.21], [0.31, 0.41, 0.21], [0.28, 0.38, 0.2]], close: [1, 1, 1, 1.05], thumb: [0.55, 0.25, 0.2] },
};

const V = (a: number[]) => new THREE.Vector3(...(a as [number, number, number]));

/** Poses the hands of `rig` as they rest and gives back where every bone then stands. Leaves the bones posed. */
export function restHands(rig: THREE.Object3D, atRest: Map<THREE.Object3D, THREE.Quaternion>, want = REST) {
  const bones = new Map<string, THREE.Object3D>();
  rig.traverse((o) => { if ((o as THREE.Bone).isBone) bones.set(o.name.replace(/[^\w]/g, ""), o); });
  const get = (n: string) => bones.get(n.replace(/[^\w]/g, ""))!;
  const whole = new THREE.Quaternion(), up = new THREE.Quaternion();
  const at = (n: string) => rig.worldToLocal(get(n).getWorldPosition(new THREE.Vector3()));
  /** Turns a bone about its own head by R, given in the rig's frame. */
  const rot = (n: string, R: THREE.Quaternion) => {
    const b = get(n); rig.getWorldQuaternion(whole).invert(); b.parent!.getWorldQuaternion(up).premultiply(whole);
    b.quaternion.premultiply(up.clone().invert().multiply(R).multiply(up)); b.updateMatrixWorld(true);
  };
  const about = (axis: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(axis, a);
  const aim = (n: string, from: THREE.Vector3, to: THREE.Vector3) => rot(n, new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()));
  const moved: THREE.Object3D[] = [];
  rig.updateMatrixWorld(true);
  for (const s of ["L", "R"] as const) {
    const w = want[s], sg = s === "R" ? 1 : -1;
    const names = [`upperarm01.${s}`, `lowerarm01.${s}`, `lowerarm02.${s}`, `wrist.${s}`];
    for (let f = 1; f <= 5; f++) for (let k = 1; k <= 3; k++) names.push(`finger${f}-${k}.${s}`);
    if (names.some((n) => !get(n))) continue;
    for (const n of names) { moved.push(get(n)); if (/finger|wrist|lowerarm02/.test(n)) get(n).quaternion.copy(atRest.get(get(n))!); }
    rig.updateMatrixWorld(true);
    // The arm: shoulder and elbow bring the wrist to its place.
    const S = at(`upperarm01.${s}`), E = at(`lowerarm01.${s}`), W = at(`wrist.${s}`), a = E.distanceTo(S), b = W.distanceTo(E);
    const d = V(w.at).sub(S), len = Math.min(d.length(), (a + b) * 0.999); d.normalize();
    const n = V(w.elbow).sub(S); n.addScaledVector(d, -n.dot(d)).normalize();
    const ca = (a * a + len * len - b * b) / (2 * a * len), e = S.clone().addScaledVector(d, a * ca).addScaledVector(n, a * Math.sqrt(Math.max(0, 1 - ca * ca)));
    aim(names[0], E.clone().sub(S), e.sub(S));
    aim(names[1], at(names[3]).sub(at(names[1])), S.clone().addScaledVector(d, len).sub(at(names[1])));
    // The hand: fingers one way, palm the other, the twist shared with the forearm.
    const ahead = () => at(`finger3-1.${s}`).sub(at(names[3])).normalize();
    const across = () => at(`finger2-1.${s}`).sub(at(`finger5-1.${s}`)).normalize();
    const face = () => across().cross(ahead()).multiplyScalar(sg).normalize();
    const twist = () => { const f = ahead(), p = V(w.palm); p.addScaledVector(f, -p.dot(f)).normalize(); const q = face(); return Math.atan2(q.clone().cross(p).dot(f), q.dot(p)); };
    aim(names[3], ahead(), V(w.fingers));
    const turn = twist(), fore = at(names[3]).sub(at(names[2])).normalize();
    rot(names[1], about(fore, turn * 0.34)); rot(names[2], about(fore, turn * 0.42));
    aim(names[3], ahead(), V(w.fingers)); rot(names[3], about(ahead(), twist()));
    // The fingers: side by side, then curled.
    const palm = face(), mid = at(`finger3-2.${s}`).sub(at(`finger3-1.${s}`)).normalize();
    for (const [i, f] of [[0, 2], [2, 4], [3, 5]]) {
      const g = at(`finger${f}-2.${s}`).sub(at(`finger${f}-1.${s}`)); g.addScaledVector(palm, -g.dot(palm)).normalize();
      const m = mid.clone().addScaledVector(palm, -mid.dot(palm)).normalize();
      rot(`finger${f}-1.${s}`, about(palm, w.close[i] * Math.atan2(g.clone().cross(m).dot(palm), g.dot(m))));
    }
    const side = across();
    for (let f = 0; f < 4; f++) for (let k = 0; k < 3; k++) rot(`finger${f + 2}-${k + 1}.${s}`, about(side, sg * w.curl[f][k]));
    // The thumb comes in beside the hand, a little under it, and bends at its last joint.
    const tip = () => at(`finger1-3.${s}`).sub(at(`finger1-1.${s}`)), signed = (g: THREE.Vector3, m: THREE.Vector3, n: THREE.Vector3) => {
      g.addScaledVector(n, -g.dot(n)).normalize(); m.addScaledVector(n, -m.dot(n)).normalize();
      return Math.atan2(g.clone().cross(m).dot(n), g.dot(m));
    };
    rot(`finger1-1.${s}`, about(palm, w.thumb[0] * signed(tip(), ahead(), palm)));
    const fwd = ahead(); rot(`finger1-1.${s}`, about(fwd, w.thumb[1] * signed(tip(), palm.clone(), fwd)));
    const along = at(`finger1-3.${s}`).sub(at(`finger1-2.${s}`)).normalize(), hinge = along.clone().cross(ahead()).normalize();
    if (hinge.lengthSq() > 0.5) rot(`finger1-3.${s}`, about(hinge, w.thumb[2]));
  }
  return new Map(moved.map((b) => [b, b.quaternion.clone()]));
}
