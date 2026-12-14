import { Vec3 } from "cannon-es";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createWorld, createGlider, cityWind, thermalCore } from "../src/sky/glider";
import { prepareCity, type City, type CityId, type CityIndex } from "../src/sky/citydata";
import { decodeTile, encodeTile, TILE_SIZE, type TileInput } from "../src/sky/tileformat";
import { buildTileGeometry } from "../src/sky/tile-geom";
import { autopilot, assist, launchPoint, launchSpots } from "../src/sky/pilot";
import { groundFrom, type GroundMeta } from "../src/sky/ground";
import { decodeBridgeNet, encodeBridgeNet, stitchBridges, type BridgeTileIn } from "../src/sky/bridgenet";
import { loadBridgeNet } from "../src/sky/bridges";

function ground(id: CityId) {
  const meta = JSON.parse(readFileSync(`public/assets/sky/${id}/ground.json`, "utf8")) as GroundMeta;
  const buf = readFileSync(`public/assets/sky/${id}/ground.bin`);
  return groundFrom(meta, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

function load(id: CityId): City {
  const index = JSON.parse(readFileSync(`public/assets/sky/${id}/index.json`, "utf8")) as CityIndex;
  const city = prepareCity(index, ground(id));
  // Load all tiles in Node tests so collision & roofAt cover the entire city map.
  for (const key of index.tiles) {
    const [tx, tz] = key.split(",").map(Number);
    const buf = readFileSync(`public/assets/sky/${id}/t_${tx}_${tz}.bin`);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    city.addTile(decodeTile(ab, index.tileSize));
  }
  return city;
}

function fly(id: CityId, seconds: number, pilot: "auto" | ((g: ReturnType<typeof createGlider>, t: number) => void)) {
  const city = load(id);
  const world = createWorld();
  const g = createGlider(world);
  g.setWind(cityWind(city.breeze, city.thermals, city.obstacles));
  g.setGround(city.groundAt);
  const start = launchPoint(city);
  g.launch(start.x, start.y, start.z, -start.heading, 20);
  const state = { leg: 0, climbing: false };
  let crashed = "";
  for (let i = 0; i < seconds * 120 && !crashed; i++) {
    if (pilot === "auto") autopilot(g, city, state);
    else pilot(g, i / 120);
    world.step(1 / 120);
    const p = g.body.position;
    if (city.hits(p.x, p.y, p.z)) crashed = `building at ${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)}`;
    else if (p.y < city.groundAt(p.x, p.z) + 0.5) crashed = "ground";
  }
  return { city, g, crashed, legs: state.leg };
}

for (const id of ["dubai", "bengaluru", "delhi"] as CityId[]) {
  test(`over real ${id}, the autopilot hops thermals for four minutes without touching a building`, () => {
    const { city, crashed, g } = fly(id, 240, "auto");
    assert.ok(city.thermals.length >= 4, `${city.thermals.length} thermals`);
    assert.equal(crashed, "", crashed);
    const p = g.body.position;
    assert.ok(p.y - city.groundAt(p.x, p.z) > Math.min(city.tallest, 420) * 0.5, `still flying at ${g.body.position.y.toFixed(0)} m`);
  });
}

test("with the assist, a visitor who circles in a thermal climbs", () => {
  const city = load("bengaluru");
  const t = city.thermals[0];
  const { g, crashed } = fly("bengaluru", 60, (glider) => {
    // Circle in the core; drifting out, turn back toward it, as a person would.
    const p = glider.body.position;
    const core = thermalCore(t, p.y, city.breeze);
    const d = Math.hypot(p.x - core.x, p.z - core.z);
    const toward = Math.atan2(core.x - p.x, -(core.z - p.z)) - Math.atan2(glider.body.velocity.x, -glider.body.velocity.z);
    const err = Math.atan2(Math.sin(toward), Math.cos(toward));
    assist(glider, { roll: d > 90 ? Math.max(-1, Math.min(1, 1.5 * err)) : 0.9, pitch: 0 });
  });
  const start = launchPoint(city).y;
  assert.equal(crashed, "");
  assert.ok(g.body.position.y > start, `climbed from ${start.toFixed(0)} to ${g.body.position.y.toFixed(0)}`);
});

test("hands off, the assist levels the wings and holds best-glide speed", () => {
  const { g } = fly("delhi", 25, (glider, time) => assist(glider, { roll: time < 3 ? 1 : 0, pitch: 0 }));
  assert.ok(Math.abs(g.telemetry.bank) < 0.1, `bank ${g.telemetry.bank}`);
  assert.ok(Math.abs(g.telemetry.airspeed - 19) < 2.5, `airspeed ${g.telemetry.airspeed}`);
});

test("the sea floods from open water and stops at the coast", () => {
  const dubai = load("dubai");
  assert.ok(dubai.sea, "Dubai has a sea mask");
  // Off Umm Suqeim, and Al Quoz inland (map centre 25.135 N, 55.21 E).
  assert.ok(dubai.isWater(-1904, -1614), "the Gulf is water");
  assert.ok(!dubai.isWater(796, 1094), "inland is dry");
  assert.ok(dubai.tallest > 350, "Dubai's tallest towers come from real heights");
  assert.ok(dubai.landmarks.some((l) => l.name === "Burj Khalifa" && l.height > 800), "Burj Khalifa landmark present");
});

test("binary SKY1 tiles encode/decode round-trip and build all 3 LODs cleanly", () => {
  const sample: TileInput = {
    tx: 1,
    tz: -2,
    buildings: [{ height: 64.5, style: 0, roofType: 1, tint: 3, ring: [1100, -1900, 1140, -1900, 1140, -1860, 1100, -1860] }],
    roads: [{ width: 16, kind: 2, points: [1050, -1950, 1200, -1800] }],
    rails: [{ width: 8, kind: 1, points: [1020, -1920, 1220, -1920] }],
    water: [[1250, -1850, 1300, -1850, 1300, -1800, 1250, -1800]],
    islands: [],
    green: [[1010, -1850, 1080, -1850, 1080, -1780, 1010, -1780]],
    sand: [],
    flags: 0,
  };
  const bin = encodeTile(sample, TILE_SIZE);
  const decoded = decodeTile(bin.buffer as ArrayBuffer, TILE_SIZE);
  assert.equal(decoded.tx, 1);
  assert.equal(decoded.tz, -2);
  assert.equal(decoded.buildings.length, 1);
  assert.equal(decoded.buildings[0].height, 64.5);
  assert.equal(decoded.roads.length, 1);
  assert.equal(decoded.rails.length, 1);
  const lod0 = buildTileGeometry(decoded, "dubai", 0);
  const lod1 = buildTileGeometry(decoded, "dubai", 1);
  const lod2 = buildTileGeometry(decoded, "dubai", 2);
  assert.ok(lod0.buildings && lod0.buildings.pos.length > 0, "LOD 0 walls and roofs built");
  assert.equal(lod0.buildings.info.length, lod0.buildings.pos.length, "every vertex knows its building's style, height and seed");
  assert.ok(lod0.roadMarks && lod0.roadMarks.length > 0, "LOD 0 lane dashes built");
  assert.ok(lod1.buildings && lod1.buildings.pos.length > 0, "LOD 1 footprints built");
  assert.ok(lod2.buildings && lod2.buildings.pos.length > 0, "LOD 2 far towers built");
  assert.ok(lod2.buildings.pos.length < lod0.buildings.pos.length, "far tiles are lighter than near ones");
});

import { nextGate, exitOf, crossing, reachable, seeded, START_TIME, type Gate } from "../src/sky/course";

/** A plain player: steer at the next ring, ask for climb or dive by height error, circle in climb rings. */
function play(id: CityId, seconds: number, spot = 0) {
  const city = load(id);
  const world = createWorld();
  const g = createGlider(world);
  // As in the game: a lift ring hands the plane an updraft for a few seconds.
  let gust = 0;
  const air = cityWind(city.breeze, city.thermals, city.obstacles);
  g.setWind((p, out) => {
    air(p, out);
    if (gust > 0) out.y += 7 * Math.min(1, gust);
    return out;
  });
  g.setGround(city.groundAt);
  const start = { ...launchSpots(city)[spot] };
  start.y = Math.max(start.y, city.roofAt(start.x, start.z, 300) + 70);
  g.launch(start.x, start.y, start.z, -start.heading, 20);
  const rand = seeded(7);
  const gates: Gate[] = [];
  let tail = { x: start.x, y: start.y, z: start.z, heading: start.heading };
  let prev = { x: start.x, z: start.z };
  const fill = () => {
    while (gates.length < 3) {
      const made = nextGate(city, tail, rand);
      for (const gate of made) {
        gates.push(gate);
        tail = exitOf(gate, prev);
        prev = { x: gate.x, z: gate.z };
      }
    }
  };
  fill();
  let clock = START_TIME;
  let passed = 0;
  let climbs = 0;
  let crashed = "";
  let low = 0;
  for (let i = 0; i < seconds * 120 && !crashed && clock > 0; i++) {
    const p = g.body.position;
    const gate = gates[0];
    const heading = Math.atan2(g.body.velocity.x, -g.body.velocity.z);
    const toward = Math.atan2(gate.x - p.x, -(gate.z - p.z)) - heading;
    const err = Math.atan2(Math.sin(toward), Math.cos(toward));
    if (gate.kind === "climb") {
      const core = thermalCore(city.thermals.reduce((a, b) => (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a)), p.y, city.breeze);
      const d = Math.hypot(core.x - p.x, core.z - p.z);
      const t2 = Math.atan2(core.x - p.x, -(core.z - p.z)) - heading;
      assist(g, { roll: d > 90 ? Math.max(-1, Math.min(1, 1.5 * Math.atan2(Math.sin(t2), Math.cos(t2)))) : 0.9, pitch: 0 });
    } else {
      const dist = Math.hypot(gate.x - p.x, gate.z - p.z);
      const want = (gate.y - p.y) / Math.max(30, dist);
      assist(g, { roll: Math.max(-1, Math.min(1, 1.6 * err)), pitch: Math.max(-1, Math.min(1, want * 4 + 0.3)) });
    }
    const a = { x: p.x, y: p.y, z: p.z };
    world.step(1 / 120);
    clock -= 1 / 120;
    gust = Math.max(0, gust - 1 / 120);
    const b = { x: g.body.position.x, y: g.body.position.y, z: g.body.position.z };
    if (city.hits(b.x, b.y, b.z)) crashed = `building at ${b.x.toFixed(0)},${b.y.toFixed(0)},${b.z.toFixed(0)} heading for a ${gates[0].kind} ring at ${gates[0].x.toFixed(0)},${gates[0].y.toFixed(0)},${gates[0].z.toFixed(0)} after ${passed}`;
    else if (b.y < city.groundAt(b.x, b.z) + 0.6) crashed = `ground at ${b.x.toFixed(0)},${b.z.toFixed(0)} heading for a ${gates[0].kind} ring at ${gates[0].x.toFixed(0)},${gates[0].y.toFixed(0)},${gates[0].z.toFixed(0)} after ${passed}, ${(i / 120).toFixed(0)} s`;
    const result = crossing(gates[0], a, b);
    if (result === "through" || result === "perfect") {
      passed++;
      if (gates[0].kind === "climb") climbs++;
      if (gates[0].kind === "lift") gust = 6;
      clock += gates[0].bonus;
      gates.shift();
      fill();
    } else if (
      result === "missed" ||
      Math.hypot(b.x - gates[0].x, b.z - gates[0].z) > (gates[0].kind === "climb" ? 650 : 1100) ||
      (low = gust <= 0 && g.body.velocity.y < 0.5 && !reachable(gates[0], b) ? low + 1 / 120 : 0) > 3
    ) {
      low = 0;
      // As in the game: missed or wandered off, a fresh course from here (rings never move otherwise).
      clock = Math.max(5, clock - 3);
      gates.length = 0;
      tail = { x: b.x, y: b.y, z: b.z, heading: Math.atan2(g.body.velocity.x, -g.body.velocity.z) };
      prev = { x: b.x, z: b.z };
      fill();
    }
  }
  return { passed, climbs, crashed, clock };
}

for (const id of ["dubai", "bengaluru", "delhi"] as CityId[]) {
  test(`flights over ${id} start in different parts of the city, each one playable`, () => {
    const spots = launchSpots(load(id));
    assert.ok(spots.length >= 2, `${id}: only ${spots.length} start spot`);
    for (let k = 1; k < spots.length; k++) {
      const { passed, crashed, clock } = play(id, 60, k);
      assert.equal(crashed, "", `${spots[k].name}: ${crashed}`);
      assert.ok(passed >= 3 && clock > 0, `${spots[k].name}: passed ${passed} rings, ${clock.toFixed(0)} s left`);
    }
  });
  test(`the ring course over ${id} is playable with the assist: three minutes, no buildings hit, the clock holds`, () => {
    const { passed, crashed, clock, climbs } = play(id, 180);
    assert.equal(crashed, "", crashed);
    assert.ok(clock > 0, `ran out of time after ${passed} rings`);
    assert.ok(passed >= 6, `passed ${passed} rings (${climbs} climbs), ${clock.toFixed(0)} s left`);
  });
}

test("every ring the course lays is within reach, even low over Dubai's sparse thermals", async () => {
  const { nextGate, seeded } = await import("../src/sky/course");
  for (const id of ["dubai", "bengaluru", "delhi"] as CityId[]) {
    const city = load(id);
    const rand = seeded(42);
    const [hx, hz] = city.data.half;
    let worst = 0;
    for (let i = 0; i < 300; i++) {
      const fx = (rand() - 0.5) * hx * 1.6;
      const fz = (rand() - 0.5) * hz * 1.6;
      const from = { x: fx, z: fz, y: city.groundAt(fx, fz) + 45 + rand() * 300, heading: rand() * 6.283 };
      if (city.roofAt(from.x, from.z, 30) > from.y - 10) continue;
      const first = nextGate(city, from, rand, rand())[0];
      worst = Math.max(worst, Math.hypot(first.x - from.x, first.z - from.z));
      // A fresh plan is always reachable from where it was made, so re-planning never loops.
      assert.ok(reachable(first, from), `${id}: ${first.kind} ring at ${first.y.toFixed(0)} m unreachable from ${from.y.toFixed(0)} m`);
    }
    assert.ok(worst < 800, `${id}: farthest first ring ${worst.toFixed(0)} m`);
  }
});

test("following the rings keeps a pilot over the built city and never leads off the map", async () => {
  const { nextGate, exitOf, seeded } = await import("../src/sky/course");
  for (const id of ["dubai", "bengaluru", "delhi"] as CityId[]) {
    const city = load(id);
    const [hx, hz] = city.data.half;
    const size = city.index.tileSize;
    for (const seed of [1, 7, 99]) {
      const rand = seeded(seed);
      const start = launchPoint(city);
      let from = { x: start.x, y: start.y, z: start.z, heading: start.heading };
      let prev = { x: start.x, z: start.z };
      let over = 0;
      let total = 0;
      for (let i = 0; i < 150; i++) {
        for (const g of nextGate(city, from, rand, Math.min(1, i / 18))) {
          total++;
          assert.ok(Math.abs(g.x) < hx - 300 && Math.abs(g.z) < hz - 300, `${id}: ring ${i} at ${g.x.toFixed(0)},${g.z.toFixed(0)} is at the edge`);
          if (city.tileSet.has(`${Math.floor(g.x / size)},${Math.floor(g.z / size)}`) && city.roofAt(g.x, g.z, 350) > city.groundAt(g.x, g.z) + 1) over++;
          from = exitOf(g, prev);
          prev = { x: g.x, z: g.z };
        }
      }
      // Delhi has big parks and the Yamuna inside the city: rings over them are fine.
      assert.ok(over / total > 0.8, `${id} seed ${seed}: only ${over}/${total} rings over the city`);
    }
  }
});


test("a tower lifts windward, sinks gently downwind near its roof, and leaves clear air alone", () => {
  const tower = { x: 0, z: 0, w: 30, d: 20, h: 100 };
  const point = new Vec3();
  const wind = cityWind({ x: 4, z: 0 }, [], [tower]);
  const sample = (x: number, y: number, z: number) => wind(point.set(x, y, z), new Vec3()).y;
  assert.ok(sample(-20, 100, 0) > 1);
  assert.ok(sample(55, 100, 0) < -1);
  assert.ok(sample(55, 100, 0) >= -1.5);
  assert.equal(sample(55, 121, 0), 0);
  assert.equal(sample(55, 100, 24), 0);
  assert.equal(sample(96, 100, 0), 0);
  assert.equal(cityWind({ x: 0, z: 0 }, [], [tower])(point, new Vec3()).y, 0);
});

test("at every city launch, boost closes on a forward target and a push trades height for speed", () => {
  for (const id of ["dubai", "bengaluru", "delhi"] as CityId[]) {
    const city = load(id);
    const wind = cityWind(city.breeze, city.thermals, city.obstacles);
    for (const spot of launchSpots(city)) {
      const target = new Vec3(spot.x + 250 * Math.sin(spot.heading), spot.y, spot.z - 250 * Math.cos(spot.heading));
      const flyLine = (pitch: number, boost: boolean) => {
        const world = createWorld();
        const g = createGlider(world);
        g.launch(spot.x, spot.y, spot.z, -spot.heading, 20);
        g.setWind(wind);
        g.setGround(city.groundAt);
        for (let i = 0; i < 360; i++) {
          assist(g, { pitch, roll: 0 }, boost);
          g.controls.thrust = boost ? 300 * Math.max(0, 1 - g.telemetry.airspeed / 58) : 0;
          world.step(1 / 120);
        }
        return { remaining: target.distanceTo(g.body.position), height: g.body.position.y, speed: g.telemetry.airspeed };
      };
      const glide = flyLine(0, false);
      const dive = flyLine(-1, false);
      assert.ok(flyLine(0, true).remaining < glide.remaining - 15, `${id}: boost closes distance`);
      assert.ok(dive.height < glide.height - 8 && dive.speed > glide.speed + 2, `${id}: dive exchanges height for speed`);
    }
  }
});

test("the land has real height: Bengaluru's ground rises well above Delhi's, and roofs stand on it", () => {
  const blr = load("bengaluru");
  const del = load("delhi");
  let high = 0;
  let low = Infinity;
  for (let x = -12000; x <= 12000; x += 1500)
    for (let z = -12000; z <= 12000; z += 1500) {
      const h = blr.groundAt(x, z);
      high = Math.max(high, h);
      low = Math.min(low, h);
    }
  // Bengaluru sits on a plateau with a central ridge: a city-wide spread of well over 50 m.
  assert.ok(high - low > 50, `Bengaluru relief ${(high - low).toFixed(0)} m`);
  assert.ok(Number.isFinite(del.groundAt(0, 0)));
  // Every roof is measured from the land: roofAt is never below the ground under it.
  for (let i = 0; i < 200; i++) {
    const x = (i * 7919) % 20000 - 10000;
    const z = (i * 104729) % 20000 - 10000;
    assert.ok(blr.roofAt(x, z, 40) >= blr.groundAt(x, z) - 1e-6);
  }
});

test("bridges stand as decks on their layer, tunnels leave the ground, and water crossings get decks on old tiles", () => {
  const bridge = { width: 15, kind: 2, deck: 1, points: [100, 500, 300, 500] };
  const onward = { width: 15, kind: 2, deck: 1, points: [300, 500, 500, 500] };
  const tunnel = { width: 12, kind: 1, deck: 7, points: [100, 700, 900, 700] };
  const street = { width: 10, kind: 1, deck: 0, points: [100, 300, 900, 300] };
  const tagged: TileInput = { tx: 0, tz: 0, buildings: [], roads: [bridge, onward, tunnel, street], rails: [], water: [], islands: [], green: [], sand: [], flags: 1 };
  const t = decodeTile(encodeTile(tagged).buffer as ArrayBuffer);
  assert.deepEqual(t.roads.map((r) => [r.kind, r.deck]), [[2, 1], [2, 1], [1, 7], [1, 0]]);
  const built = buildTileGeometry(t, "dubai", 0, TILE_SIZE);
  assert.ok(built.bridges && built.bridges.pos.length > 0);
  const ys = built.bridges.pos.filter((_, i) => i % 3 === 1);
  assert.ok(Math.max(...ys) > 8 && Math.max(...ys) < 11, "a layer-1 deck stands about 8.5 m up");
  assert.ok(ys.every(Number.isFinite));
  // The two pieces meet at x = 300 at full height: no dip at the joint.
  let atJoint = 0;
  for (let i = 0; i < built.bridges.pos.length; i += 3) if (Math.abs(built.bridges.pos[i] - 300) < 0.01) atJoint = Math.max(atJoint, built.bridges.pos[i + 1]);
  assert.ok(atJoint > 8, `deck stays up at the joint (${atJoint})`);
  // No lamp from the tunnel, and lamps on the deck sit above it.
  const lamps = built.lights!;
  for (let i = 0; i < lamps.length; i += 4) assert.ok(Math.abs(lamps[i + 1] - 700) > 10, "no lamps over the tunnel");
  // Old tiles: a road over inland water gets a deck over the water only.
  const lake = [400, 200, 600, 200, 600, 800, 400, 800];
  const old: TileInput = { tx: 0, tz: 0, buildings: [], roads: [{ width: 10, kind: 1, points: [100, 500, 900, 500] }], rails: [], water: [lake], islands: [], green: [], sand: [], flags: 0 };
  const o = buildTileGeometry(decodeTile(encodeTile(old).buffer as ArrayBuffer), "delhi", 0, TILE_SIZE);
  assert.ok(o.bridges);
  const xs = o.bridges.pos.filter((_, i) => i % 3 === 0);
  assert.ok(Math.min(...xs) > 300 && Math.max(...xs) < 700, "deck spans the lake and lands just beyond it");
});

test("the bridge network joins decks across tile edges, ramps flyovers up their approach streets and keeps culverts low", () => {
  // A flyover from x = 700 to 1300 crossing the edge between tiles 0 and 1 at x = 1000, over a
  // street at x = 1150, with approach streets at both ends. Each tile holds its own clipped
  // piece with the 8 m margin, as the built tiles do.
  const clip = (pts: number[], x0: number, x1: number) => {
    const out: number[] = [];
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const a = Math.max(x0, Math.min(pts[i], pts[i + 2])), b = Math.min(x1, Math.max(pts[i], pts[i + 2]));
      if (a < b) out.push(a, pts[i + 1], b, pts[i + 3]);
    }
    return out;
  };
  const deck = [700, 500, 1300, 500];
  const road = (deckN: number, pts: number[]) => ({ width: 14, kind: 2, deck: deckN, points: pts });
  const tiles: BridgeTileIn[] = [0, 1].map((tx) => {
    const x0 = tx * 1000 - 8, x1 = tx * 1000 + 1008;
    return {
      tx,
      tz: 0,
      roads: [
        road(1, clip(deck, x0, x1)),
        road(0, clip([300, 500, 700, 500], x0, x1)),
        road(0, clip([1300, 500, 1700, 500], x0, x1)),
        { width: 10, kind: 1, deck: 0, points: [1150, 200, 1150, 800] },
        // A culvert over a drain: a 12 m bridge with nothing under it.
        { width: 8, kind: 0, deck: 1, points: [tx * 1000 + 400, 900, tx * 1000 + 412, 900] },
        { width: 8, kind: 0, deck: 0, points: [tx * 1000 + 300, 900, tx * 1000 + 400, 900] },
        { width: 8, kind: 0, deck: 0, points: [tx * 1000 + 412, 900, tx * 1000 + 500, 900] },
      ].filter((r) => r.points.length >= 4),
    };
  });
  const net = decodeBridgeNet(encodeBridgeNet(stitchBridges(tiles, 1000)).buffer as ArrayBuffer)!;
  assert.ok(net);
  const liftAt = (x: number, z: number) => {
    let best = Infinity, h = NaN;
    for (let li = 0; li + 1 < net.start.length; li++)
      for (let i = net.start[li]; i + 1 < net.start[li + 1]; i++) {
        const ax = net.x[i], bx = net.x[i + 1];
        if (Math.abs(net.z[i] - z) > 1 || x < Math.min(ax, bx) - 0.01 || x > Math.max(ax, bx) + 0.01) continue;
        const t = bx === ax ? 0 : (x - ax) / (bx - ax);
        const d = Math.abs(net.z[i] + (net.z[i + 1] - net.z[i]) * t - z);
        if (d < best) { best = d; h = net.lift[i] + (net.lift[i + 1] - net.lift[i]) * t; }
      }
    return h;
  };
  assert.ok(Math.abs(liftAt(1150, 500) - 8.5) < 0.3, `full height over the street (${liftAt(1150, 500)})`);
  assert.ok(liftAt(1000, 500) > 8, "no dip at the tile edge");
  assert.ok(liftAt(700, 500) > 5, "the deck end stands up: its approach street climbs to it");
  let far0 = Infinity, far1 = Infinity;
  for (let i = 0; i < net.x.length; i++) if (Math.abs(net.z[i] - 500) < 1) { far0 = Math.min(far0, net.x[i]); far1 = Math.min(far1, -net.x[i]); }
  assert.ok(liftAt(far0, 500) < 0.3 && liftAt(-far1, 500) < 0.3, "the ramps come down to the street");
  for (let i = 1; i < net.x.length; i++) {
    const d = Math.hypot(net.x[i] - net.x[i - 1], net.z[i] - net.z[i - 1]);
    if (d > 0.5 && Math.abs(net.z[i] - net.z[i - 1]) < 1) assert.ok(Math.abs(net.lift[i] - net.lift[i - 1]) / d < 0.09, "no step steeper than the grade");
  }
  assert.ok(liftAt(406, 900) < 1, `a culvert stays near the road (${liftAt(406, 900)})`);

  // Both tiles draw their share from the same heights: the deck surface meets at the edge.
  const idx = loadBridgeNet(encodeBridgeNet(stitchBridges(tiles, 1000)).buffer as ArrayBuffer, 1000)!;
  const tops = [0, 1].map((tx) => {
    const t = decodeTile(encodeTile({ tx, tz: 0, buildings: [], roads: tiles[tx].roads.map((r) => ({ ...r, points: Array.from(r.points) })), rails: [], water: [], islands: [], green: [], sand: [], flags: 1 }).buffer as ArrayBuffer);
    const b = buildTileGeometry(t, "dubai", 0, TILE_SIZE, null, 2, null, idx).bridges!;
    let top = -Infinity;
    for (let i = 0; i < b.pos.length; i += 3) if (Math.abs(b.pos[i] - 1000) < 0.01 && Math.abs(b.pos[i + 2] - 500) < 8) top = Math.max(top, b.pos[i + 1]);
    return top;
  });
  assert.ok(Number.isFinite(tops[0]) && Math.abs(tops[0] - tops[1]) < 0.01, `deck meets at the tile edge (${tops})`);
});

import { buildLanes, packLanes, unpackLanes, LANE_METRO } from "../src/sky/lanes";
import { TILE_ROADS_TAGGED } from "../src/sky/tileformat";

test("traffic lanes follow Dubai's streets, flyover decks and the raised metro, and survive the trip from the worker", () => {
  const index = JSON.parse(readFileSync("public/assets/sky/dubai/index.json", "utf8")) as CityIndex;
  const g = ground("dubai");
  const nb = readFileSync("public/assets/sky/dubai/bridges.bin");
  const net = loadBridgeNet(nb.buffer.slice(nb.byteOffset, nb.byteOffset + nb.byteLength), index.tileSize);
  const buf = readFileSync("public/assets/sky/dubai/t_-8_7.bin");
  const tile = decodeTile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), index.tileSize);
  const lanes = buildLanes(tile, g, net && tile.flags & TILE_ROADS_TAGGED ? net : null, true);
  assert.ok(lanes.length > 20, `expected many lanes, got ${lanes.length}`);
  const S = index.tileSize;
  let raised = 0, metro = 0;
  for (const l of lanes) {
    for (let i = 0; i < l.x.length; i++) {
      assert.ok(Number.isFinite(l.y[i]));
      assert.ok(l.x[i] > tile.tx * S - 60 && l.x[i] < (tile.tx + 1) * S + 60, "lane stays near its tile");
      assert.ok(l.z[i] > tile.tz * S - 60 && l.z[i] < (tile.tz + 1) * S + 60, "lane stays near its tile");
    }
    if (l.type < 10 && Math.max(...l.y) - Math.min(...l.y) > 4) raised++;
    if (l.type === LANE_METRO) metro++;
    if (l.type < 10) for (let i = 1; i < l.x.length; i++) assert.ok(Math.hypot(l.x[i] - l.x[i - 1], l.z[i] - l.z[i - 1]) < 12, "streets are sampled finely enough to drive");
  }
  assert.ok(raised > 0, "some lanes climb a flyover");
  assert.ok(metro > 0, "the metro line is a lane");
  const back = unpackLanes(packLanes(lanes)!);
  assert.equal(back.length, lanes.length);
  for (let k = 0; k < lanes.length; k++) {
    assert.equal(back[k].type, lanes[k].type);
    assert.deepEqual(Array.from(back[k].x), Array.from(lanes[k].x));
    assert.deepEqual(Array.from(back[k].y), Array.from(lanes[k].y));
  }
  assert.equal(packLanes([]), undefined);
});
