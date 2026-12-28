import assert from "node:assert/strict";
import test from "node:test";
import { faceAt, lidFollow, pupilAt } from "../src/film/captain/life";

test("his face is never quite still, and never does anything large on its own", () => {
  let last = faceAt(0, 0), still = 0; const most: Record<string, number> = {};
  for (let i = 1; i < 60 * 600; i++) {
    const t = i / 60, f = faceAt(t, 0.5 - 0.5 * Math.cos(t * 1.43)); let step = 0;
    for (const k of Object.keys(f) as (keyof typeof f)[]) { assert.ok(f[k] >= 0 && f[k] <= 0.6, `${k} at ${f[k]}`); step = Math.max(step, Math.abs(f[k] - last[k])); most[k] = Math.max(most[k] ?? 0, f[k]); }
    assert.ok(step < 0.06, `jumped by ${step.toFixed(3)} in one frame`); if (step < 1e-6) still++; last = f;
  }
  assert.ok(still < 60, `${still} frames without any movement`);
  for (const [k, v] of Object.entries(most)) assert.ok(v > 0.08, `${k} hardly moves`);
  assert.deepEqual(faceAt(77.7, 0.3), faceAt(77.7, 0.3));
});

test("pupils close in the sun and stay a real size", () => {
  for (let t = 0; t < 60; t += 0.1) for (const sun of [0, 0.5, 1, 3]) { const r = pupilAt(t, sun, 0); assert.ok(r > 1.2 && r < 2.6, `${r} mm`); }
  assert.ok(pupilAt(5, 1, 0) < pupilAt(5, 0, 0) - 0.4);
});

test("the lids go with the eyes, within what lids can do", () => {
  assert.equal(Math.abs(lidFollow(0)), 0); assert.ok(lidFollow(-0.2) > 0.4); assert.ok(lidFollow(0.1) < -0.2);
  for (const p of [-3, 3]) assert.ok(Math.abs(lidFollow(p)) <= 1);
});
