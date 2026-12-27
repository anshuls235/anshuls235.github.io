import assert from "node:assert/strict";
import test from "node:test";
import { DAY_LOOK, dayAmount } from "../src/sky/day";
import { skyFor, type SkyPick } from "../src/sky/skytime";

const amount = (pick: SkyPick) => {
  const s = skyFor(pick, "dubai", null);
  return dayAmount(s.elev, s.night);
};

test("the day look is all there by morning and afternoon, and never in the evening or at night", () => {
  assert.equal(amount("morning"), 1);
  assert.equal(amount("afternoon"), 1);
  for (const pick of ["evening", "dusk", "night"] as const) assert.equal(amount(pick), 0, pick);
});

test("the day look fades in as the sun climbs, without a jump", () => {
  let last = 0;
  for (let e = 0; e <= 30; e += 0.25) {
    const a = dayAmount(e, false);
    assert.ok(a >= last && a - last < 0.1, `at ${e} degrees`);
    last = a;
  }
  assert.equal(last, 1);
});

test("each city has a day of its own", () => {
  const { dubai, delhi, bengaluru } = DAY_LOOK;
  for (const key of ["zenith", "horizon", "soil", "pave", "cloud"] as const) {
    const seen = new Set([dubai, delhi, bengaluru].map((c) => JSON.stringify(c[key])));
    assert.equal(seen.size, 3, key);
  }
});
