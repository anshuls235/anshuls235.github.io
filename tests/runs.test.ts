import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { atStop, dailySeed, decodeGhost, encodeGhost, formatDelta, formatTime, ghostAt, MISSIONS, missionStart, missionStops, parseShare, parTime, recordFrame, shareLink, utcDay, type Place } from "../src/sky/runs";
import { breezeFrom, compass } from "../src/sky/skytime";

test("the daily route is the same for everyone in a city on a day, and changes the next day", () => {
  assert.equal(dailySeed("dubai", "2026-12-14"), dailySeed("dubai", "2026-12-14"));
  assert.notEqual(dailySeed("dubai", "2026-12-14"), dailySeed("dubai", "2026-12-15"));
  assert.notEqual(dailySeed("dubai", "2026-12-14"), dailySeed("delhi", "2026-12-14"));
  const s = dailySeed("bengaluru", "2026-12-14");
  assert.ok(Number.isInteger(s) && s >= 1 && s < 2147483647);
  assert.equal(utcDay(new Date("2026-12-14T23:30:00-05:00")), "2026-12-15");
});

test("times read as minutes, seconds and tenths", () => {
  assert.equal(formatTime(83.44), "1:23.4");
  assert.equal(formatTime(9.96), "0:10.0");
  assert.equal(formatTime(0), "0:00.0");
  assert.equal(formatDelta(-1.24), "−1.2s");
  assert.equal(formatDelta(0.8), "+0.8s");
});

test("every mission's stops are on its city's map, and each tour is a short flight", () => {
  for (const m of MISSIONS.filter((x) => !x.land)) {
    const index = JSON.parse(readFileSync(`public/assets/sky/${m.city}/index.json`, "utf8")) as { landmarks: Place[]; postcards?: Place[] };
    const stops = missionStops(m, [...index.landmarks, ...(index.postcards ?? [])]);
    assert.ok(stops, `${m.title}: every stop is on the ${m.city} map`);
    const start = missionStart(stops);
    for (let i = 1; i < stops.length; i++) {
      const leg = Math.hypot(stops[i].x - stops[i - 1].x, stops[i].z - stops[i - 1].z);
      assert.ok(leg > 200 && leg < 2600, `${m.title}: ${stops[i - 1].name} to ${stops[i].name} is ${Math.round(leg)} m`);
    }
    const away = Math.hypot(start.x - stops[0].x, start.z - stops[0].z);
    assert.ok(away > 450 && away < 760, `${m.id} start ${away}`);
    const par = parTime(stops, start);
    assert.ok(par >= 45 && par <= 360, `${m.title}: par ${par} s`);
  }
});

test("a photo needs the plane close beside the place and not far above it", () => {
  const stop: Place = { name: "India Gate", x: 0, z: 0, height: 44, radius: 28 };
  assert.equal(atStop(stop, 130, 0, 200), true);
  assert.equal(atStop(stop, 160, 0, 200), false);
  assert.equal(atStop(stop, 50, 0, 320), false);
});

test("a ghost run survives storage and replays between its frames", () => {
  const frames: number[] = [];
  recordFrame(frames, { x: 0, y: 100, z: 0 }, { x: 0, y: 0, z: 0, w: 1 });
  recordFrame(frames, { x: 2, y: 99, z: -2 }, { x: 0, y: 0.1, z: 0, w: 0.995 });
  const back = decodeGhost(encodeGhost({ time: 61.27, splits: [10.04, 20.5], frames }));
  assert.ok(back);
  assert.equal(back.time, 61.3);
  assert.deepEqual(back.splits, [10, 20.5]);
  const pos = { x: 0, y: 0, z: 0 };
  const quat = { x: 0, y: 0, z: 0, w: 0 };
  assert.equal(ghostAt(back, 0.05, pos, quat), true);
  assert.ok(Math.abs(pos.x - 1) < 1e-9 && Math.abs(pos.z + 1) < 1e-9);
  assert.ok(Math.abs(Math.hypot(quat.x, quat.y, quat.z, quat.w) - 1) < 1e-9);
  assert.equal(ghostAt(back, 5, pos, quat), false);
  assert.equal(decodeGhost("not json"), null);
  assert.equal(decodeGhost(JSON.stringify({ v: 1, t: 10, s: [], f: [1, 2, 3] })), null);
});

test("a shared time counts only for today's route", () => {
  const link = shareLink("https://anshuls235.github.io/?x=1#top", "delhi", "2026-12-14", 94.33);
  const url = new URL(link);
  assert.equal(url.hash, "#credits");
  assert.equal(url.searchParams.get("x"), null);
  const cities = ["bengaluru", "delhi", "dubai"] as const;
  assert.deepEqual(parseShare(url.search, "2026-12-14", cities), { city: "delhi", seconds: 94.3 });
  assert.equal(parseShare(url.search, "2026-12-15", cities), null);
  assert.equal(parseShare("?daily=paris&d=2026-12-14&beat=900", "2026-12-14", cities), null);
  assert.equal(parseShare("?daily=delhi&d=2026-12-14&beat=-4", "2026-12-14", cities), null);
});

test("today's wind blows the plane downwind of where it comes from", () => {
  const w = { tempC: 25, windKmh: 18, windFrom: 270, label: "Clear" } as unknown as Parameters<typeof breezeFrom>[0];
  const b = breezeFrom(w);
  assert.ok(b && b.x > 6 && Math.abs(b.z) < 1e-9, "a west wind pushes east (+x)");
  assert.equal(compass(270), "W");
  assert.equal(compass(350), "N");
  assert.equal(breezeFrom(null), null);
});
