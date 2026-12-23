import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { aimHead, DEG, headAngle, headTurn, HEAD_LIMIT, PoseKeeper } from "../src/film/pose";

const file = readFileSync("public/assets/film/deck/pilot.glb");
const man = await new Promise<GLTF>((ok, no) => new GLTFLoader().parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, "", ok, no));
function captain() {
  const scene = man.scene, find = (n: RegExp) => { let b: THREE.Object3D | null = null; scene.traverse((o) => { if ((o as THREE.Bone).isBone && n.test(o.name)) b = o; }); return b! as THREE.Object3D; };
  const head = find(/^head(_\d+)?$/), neck = find(/^neck02$/), chest = find(/^spine01$/), pilotQ = new THREE.Quaternion();
  scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.pose(); });
  scene.updateMatrixWorld(true);
  const rest = head.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(chest.getWorldQuaternion(new THREE.Quaternion()));
  const mixer = new THREE.AnimationMixer(scene), clip = man.animations[0]; mixer.clipAction(clip).play();
  const keeper = new PoseKeeper(mixer, [head, neck]);
  /** One drawn frame, as the flight deck does it. */
  const frame = (t: number, yaw: number, pitch = 0) => { keeper.begin(t * clip.duration); scene.updateMatrixWorld(true); aimHead(neck, head, headTurn(yaw, pitch), pilotQ); return headAngle(head, chest, rest); };
  return { frame };
}

test("the captain's head stays put however many frames are drawn at rest", () => {
  const { frame } = captain();
  const first = frame(0.9999, 0.26);
  for (const n of [45 * 20, 120 * 20]) { let a = 0; for (let i = 0; i < n; i++) a = frame(0.9999, 0.26); assert.ok(Math.abs(a - first) < 0.01, `drifted from ${first.toFixed(1)} to ${a.toFixed(1)} degrees over ${n} frames`); }
});

test("scrolling down, up and down again lands on the same pose and never passes a natural turn", () => {
  const { frame } = captain(); let worst = 0; const ends: number[] = [];
  for (const fps of [45, 120]) for (const [from, to] of [[0, 1], [1, 0], [0, 1]]) {
    let a = 0; for (let i = 0; i <= fps * 2; i++) { const t = from + ((to - from) * i) / (fps * 2); a = frame(Math.min(0.9999, t), 0.26 * t); worst = Math.max(worst, Math.abs(a)); }
    if (to === 1) ends.push(a);
  }
  assert.ok(Math.max(...ends) - Math.min(...ends) < 0.01, `ends at ${ends.map((e) => e.toFixed(2))}`);
  assert.ok(worst < 26, `the head turned ${worst.toFixed(1)} degrees from the chest`);
});

test("nothing can push the head past its limit", () => {
  for (const [y, p] of [[9, 0], [-9, 4], [0.3, 0.3], [0, -7]]) { const g = headTurn(y, p); assert.ok(Math.hypot(g.yaw, g.pitch) <= HEAD_LIMIT + 1e-9); }
  assert.deepEqual(headTurn(NaN, 1), { yaw: 0, pitch: 0 });
  assert.ok(HEAD_LIMIT / DEG <= 20);
});
