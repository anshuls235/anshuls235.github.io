import assert from "node:assert/strict";
import { test } from "node:test";
import { SKY_PICKS, skyFor } from "../src/sky/skytime";
import { ROOMS, paintRooms } from "../src/sky/facade-paint";

test("day and sunset skies carry no dusk; the blue hour fades into night", () => {
  for (const pick of ["morning", "afternoon", "evening"] as const) {
    const s = skyFor(pick, "dubai", null);
    assert.equal(s.night, false);
    assert.equal(s.dusk, 0);
  }
  const dusk = skyFor("dusk", "dubai", null);
  assert.equal(dusk.night, true);
  assert.ok(dusk.dusk > 0.7 && dusk.dusk <= 1);
  assert.equal(skyFor("night", "dubai", null).dusk, 0);
});

test("the live sky passes from sunset through dusk to night without a jump back", () => {
  // Dubai, 24 December: the sun sets at about 17:36 local time.
  let last = 1;
  let seen = 0;
  for (let min = 0; min < 90; min += 5) {
    const s = skyFor("live", "dubai", null, new Date(Date.UTC(2026, 11, 24, 13, 50 + min)));
    if (!s.night) continue;
    assert.ok(s.dusk <= last);
    if (s.dusk > 0) seen++;
    last = s.dusk;
  }
  assert.ok(seen >= 6);
  assert.equal(last, 0);
});

test("remembered skies keep their place in the list", () => {
  assert.deepEqual(SKY_PICKS.slice(0, 5), ["live", "morning", "afternoon", "evening", "night"]);
});

test("about a third of the homes and a fifth of the offices are lit, never a whole floor", () => {
  const d = paintRooms();
  let office = 0;
  let home = 0;
  for (let y = 0; y < ROOMS; y++) {
    let row = 0;
    for (let x = 0; x < ROOMS; x++) {
      const o = (y * ROOMS + x) * 4;
      if (d[o]) row++;
      if (d[o + 1]) home++;
    }
    assert.ok(row < ROOMS * 0.8);
    office += row;
  }
  const n = ROOMS * ROOMS;
  assert.ok(office / n > 0.12 && office / n < 0.32, String(office / n));
  assert.ok(home / n > 0.28 && home / n < 0.5, String(home / n));
});
