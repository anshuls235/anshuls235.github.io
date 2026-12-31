import assert from "node:assert/strict";
import test from "node:test";
import { paintLeaves } from "../src/sky/trees";

test("the sheet of leaves has gaps to see through, tiles, and is the same every time", () => {
  const S = 128;
  const a = paintLeaves(S);
  assert.equal(a.length, S * S * 4);
  let leaves = 0;
  for (let i = 3; i < a.length; i += 4) if (a[i] > 127) leaves++;
  const share = leaves / (S * S);
  assert.ok(share > 0.5 && share < 0.97, `leaves cover ${share.toFixed(2)}`);
  // The left edge carries on from the right one: neighbours across the seam differ no more than elsewhere.
  const step = (x0: number, x1: number) => {
    let d = 0;
    for (let y = 0; y < S; y++) d += Math.abs(a[(y * S + x0) * 4 + 2] - a[(y * S + x1) * 4 + 2]);
    return d / S;
  };
  let inside = 0;
  for (let x = 8; x < 40; x++) inside += step(x, x + 1) / 32;
  assert.ok(step(S - 1, 0) < inside * 2 + 4);
  assert.deepEqual(paintLeaves(S), a);
});
