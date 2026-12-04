import test from "node:test";
import assert from "node:assert/strict";
import { body, LIMIT, overlap, settled, step } from "../src/film/sway.ts";

const PITCH = 280; // straps 280px apart, tags 250px wide
const run = (bodies: ReturnType<typeof body>[], secs: number, push = () => 0) => {
  for (let t = 0; t < secs; t += 1 / 60) step(bodies, bodies.slice(1).map(() => PITCH), 1 / 60, push());
};

test("a nudged tag swings and settles back to hanging straight", () => {
  const b = [body()];
  b[0].w = 40;
  run(b, 0.2);
  assert.ok(Math.abs(b[0].a) > 1, "it swings");
  run(b, 6);
  assert.ok(settled(b), "it settles within six seconds");
});

test("a tag never swings past the limit, however hard it is thrown", () => {
  const b = [body()];
  b[0].w = 5000;
  for (let i = 0; i < 120; i++) { step(b, [], 1 / 60); assert.ok(Math.abs(b[0].a) <= LIMIT + 1e-9); }
});

test("the belt speeding up makes the tags lag behind it", () => {
  const b = [body()];
  run(b, 0.15, () => -1500); // rail accelerating to the left
  assert.ok(b[0].a < 0, "lower edge trails to the right");
});

test("tags at rest do not touch, and tilted ones that kiss still come to rest", () => {
  assert.equal(overlap(body(), body(), PITCH).d, 0);
  const b = [body(125, 35, 423, -2.2), body(125, 35, 423, 2.6)];
  assert.ok(overlap(b[0], b[1], PITCH).d > 0, "these two kiss at rest");
  b[0].w = 30;
  run(b, 8);
  assert.ok(settled(b));
});

test("a tag dragged into its neighbour pushes it along without passing through", () => {
  const b = [body(), body(), body()];
  b[0].held = true;
  b[0].t = -LIMIT; // swing the left tag's lower edge to the right
  run(b, 1);
  assert.ok(b[1].a < -2, "the neighbour is pushed");
  assert.ok(overlap(b[0], b[1], PITCH).d < 1 && overlap(b[1], b[2], PITCH).d < 1, "they touch but do not overlap");
});

test("a tag dragged hard into one already at the limit cannot pass through it", () => {
  const b = [body(125, 35, 423, -2.2), body(125, 35, 423, 1.6)];
  b[1].held = true;
  b[1].t = LIMIT; // drag the right tag's lower edge to the left
  for (let i = 0; i < 60; i++) {
    b[0].a = Math.max(b[0].a, 19.4);
    step(b, [PITCH], 1 / 60);
    assert.ok(overlap(b[0], b[1], PITCH).d < 1, `no overlap at frame ${i}`);
  }
});

test("a free tag swung into resting ones hands its swing over, and all settle", () => {
  const b = [body(), body(), body()];
  b[0].w = -220;
  run(b, 0.6);
  assert.ok(b[1].w !== 0 || b[1].a !== 0, "the middle tag was knocked");
  for (let i = 0; i < 60; i++) { step(b, [PITCH, PITCH], 1 / 60); assert.ok(overlap(b[0], b[1], PITCH).d < 1.5); }
  run(b, 8);
  assert.ok(settled(b));
});
