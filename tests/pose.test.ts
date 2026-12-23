import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { aimHead, DEG, headAngle, headTurn, HEAD_LIMIT, lidAt, lifeAt, lookAtPoint, PoseKeeper } from "../src/film/pose";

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
  const frame = (t: number, yaw: number, pitch = 0, tilt = 0) => { keeper.begin(t * clip.duration); scene.updateMatrixWorld(true); aimHead(neck, head, headTurn(yaw, pitch), pilotQ, tilt); return headAngle(head, chest, rest); };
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

test("breathing, blinking and glancing stay small, never build up and never fall into step", () => {
  const { frame } = captain(); const blinks: number[] = []; let open = true, least = 99, most = -99;
  for (let i = 0; i < 30 * 600; i++) {
    const t = i / 30, l = lifeAt(t);
    assert.ok(l.breath >= 0 && l.breath <= 1 && l.blink >= 0 && l.blink <= 1);
    assert.ok(Math.abs(l.gazeX) <= 1.2 * DEG && Math.abs(l.gazeY) <= 1.2 * DEG && Math.abs(l.nod) <= DEG && Math.abs(l.lean) <= DEG && Math.abs(l.drift) <= 1.5 * DEG);
    if (l.blink > 0.6 && open) { blinks.push(t); open = false; } else if (l.blink < 0.1) open = true;
    if (i % 10 === 0) { const a = frame(0.9999, 0.29, 0.06 + l.nod, -0.065 + l.lean); least = Math.min(least, a); most = Math.max(most, a); }
  }
  assert.ok(most - least < 0.5 && most < 26, `head between ${least.toFixed(2)} and ${most.toFixed(2)} degrees`);
  const gaps = blinks.slice(1).map((b, i) => b - blinks[i]);
  assert.ok(blinks.length > 120 && blinks.length < 260, `${blinks.length} blinks in ten minutes`);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) > 2, "blinks come at uneven moments");
  assert.deepEqual(lifeAt(123.4), lifeAt(123.4));
});

test("the eyes reach the viewer, and stop at their limit", () => {
  const head = new THREE.Object3D(), eye = new THREE.Object3D(), rest = new THREE.Quaternion(); head.rotation.set(0.2, 0.4, 0.1); head.add(eye); head.updateMatrixWorld(true);
  const ahead = new THREE.Vector3(0, 0, 1), facing = () => ahead.clone().applyQuaternion(eye.getWorldQuaternion(new THREE.Quaternion()));
  const near = new THREE.Vector3(0.3, 0.1, 1); for (let i = 0; i < 500; i++) lookAtPoint(eye, rest, ahead, near, 1, 24 * DEG);
  assert.ok(facing().angleTo(near.clone().normalize()) < 1e-4);
  lookAtPoint(eye, rest, ahead, new THREE.Vector3(-1, 0, -0.2), 1, 24 * DEG);
  assert.ok(facing().angleTo(ahead.clone().applyQuaternion(head.quaternion)) < 24.01 * DEG);
});

test("a blink is quick: two frames down, one shut at most, three or four to open", () => {
  for (let start = 0; start < 1; start += 0.1) {
    const lid = Array.from({ length: 12 }, (_, i) => lidAt((i - 1 + start) / 24)), shut = lid.filter((x) => x > 0.97).length, top = lid.indexOf(Math.max(...lid));
    assert.ok(lid[top] > 0.75, "the lids meet");
    assert.ok(shut <= 1, `held shut for ${shut} frames`);
    assert.ok(lid.slice(0, top).filter((x) => x > 0.01).length <= 2, "closes in two frames");
    const open = lid.slice(top + 1).filter((x) => x > 0.03).length; assert.ok(open >= 2 && open <= 4, `opens over ${open} frames`);
  }
});
