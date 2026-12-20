import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld, createGlider, cityWind } from "../src/sky/glider";
import { assist } from "../src/sky/pilot";
import { gustAt, planGusts, seededBreeze, shear, windSide } from "../src/sky/wind";

function fly(breeze: { x: number; z: number }, seconds = 20) {
  const world = createWorld();
  const g = createGlider(world);
  g.setWind(cityWind(breeze, [], [], () => 0));
  g.launch(0, 300, 0, 0, 20);
  for (let i = 0; i < seconds * 60; i++) {
    assist(g, { roll: 0, pitch: 0 });
    world.step(1 / 60);
  }
  return g.body.position;
}

test("a crosswind carries the plane sideways", () => {
  const still = fly({ x: 0, z: 0 });
  const blown = fly({ x: 6, z: 0 });
  assert.ok(Math.abs(still.x) < 5, "no wind, no drift");
  assert.ok(blown.x > 100, `20 s in a 22 km/h crosswind drifts over 100 m (got ${blown.x.toFixed(0)})`);
});

test("a headwind slows the plane over the ground and a tailwind speeds it up", () => {
  const head = fly({ x: 0, z: 6 });
  const tail = fly({ x: 0, z: -6 });
  assert.ok(-tail.z > -head.z * 1.8, "tailwind covers far more ground");
});

test("wind is lighter near the ground and stronger higher up", () => {
  assert.ok(Math.abs(shear(100) - 1) < 1e-9);
  assert.ok(shear(10) < 0.7 && shear(300) > 1.2);
  assert.ok(shear(-5) >= 0.5 && shear(5000) <= 1.3);
});

test("a run's wind and gusts are the same on every device", () => {
  const base = { x: 3.2, z: 3.2 };
  assert.deepEqual(seededBreeze(base, 12345), seededBreeze(base, 12345));
  assert.notDeepEqual(seededBreeze(base, 12345), seededBreeze(base, 999));
  const a = planGusts(42);
  assert.deepEqual(a, planGusts(42));
  assert.ok(a.length > 15 && a[0].at >= 10);
  const g = a[0];
  const peak = gustAt(a, base, g.at + g.dur / 2);
  assert.ok(peak.level > 0.99 && Math.hypot(peak.x, peak.z) > 2.5 && Math.hypot(peak.x, peak.z) <= 4);
  assert.equal(gustAt(a, base, g.at - 1).level, 0);
});

test("the badge names how the wind meets the plane", () => {
  // Wind blowing north (-z), plane flying north: a tailwind.
  assert.equal(windSide({ x: 0, z: -5 }, 0).side, "Tailwind");
  assert.equal(windSide({ x: 0, z: 5 }, 0).side, "Headwind");
  assert.equal(windSide({ x: 5, z: 0 }, 0).side, "Crosswind");
});
