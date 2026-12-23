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
/** Share a turn between neck and head. */
export function aimHead(neck: THREE.Object3D | null, head: THREE.Object3D | null, go: { yaw: number; pitch: number }, pilotQ: THREE.Quaternion) {
  if (neck) turnBy(neck, new THREE.Quaternion().setFromEuler(e.set(go.pitch * 0.35, go.yaw * 0.35, 0, "YXZ")), pilotQ);
  if (head) turnBy(head, new THREE.Quaternion().setFromEuler(e.set(go.pitch * 0.65, go.yaw * 0.65, 0, "YXZ")), pilotQ);
}
