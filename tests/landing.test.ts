import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { cityWind, createGlider, createWorld } from "../src/sky/glider";
import { assist, landingBrakes } from "../src/sky/pilot";
import { prepareCity, type CityIndex } from "../src/sky/citydata";
import { loadGround } from "../src/sky/ground";
import { decodeTile } from "../src/sky/tileformat";
import { approachGates, gradeTouch, HEADWIND, onPad, padCredit, PADS, padStart, type Pad } from "../src/sky/landing";
import { MISSIONS } from "../src/sky/runs";

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
async function cityOf(pad: Pad) {
  const dir = `public/assets/sky/${pad.city}/`, index = JSON.parse(readFileSync(dir + "index.json", "utf8")) as CityIndex;
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string) => new Response(readFileSync("public" + u))) as typeof fetch;
  const city = prepareCity(index, await loadGround("/", pad.city).catch(() => null));
  globalThis.fetch = real;
  for (const f of readdirSync(dir)) {
    const m = /^t_(-?\d+)_(-?\d+)\.bin$/.exec(f), s = index.tileSize;
    if (!m || Math.hypot((+m[1] + 0.5) * s - pad.x, (+m[2] + 0.5) * s - pad.z) > 2600) continue;
    const b = readFileSync(dir + f);
    city.addTile(decodeTile(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, s));
  }
  return city;
}

test("every landing mission has a pad in its own city", () => {
  for (const m of MISSIONS.filter((x) => x.land)) assert.equal(PADS.find((p) => p.id === m.land)?.city, m.city);
  assert.equal(MISSIONS.filter((x) => x.land).length, PADS.length);
});

test("a gentle touch scores better than a hard one, and the middle takes time off", () => {
  assert.ok(gradeTouch(1, 0).points > gradeTouch(3, 0).points);
  assert.equal(gradeTouch(8, 0).smooth, false);
  assert.equal(gradeTouch(1, 1).smooth, false);
  assert.ok(padCredit(PADS[0], 1) < padCredit(PADS[0], 12));
});

for (const pad of PADS)
  test(`${pad.name}: the approach is clear and an ordinary hand can land it`, async () => {
    const city = await cityOf(pad), deck = city.groundAt(pad.x, pad.z) + pad.height;
    const start = padStart(pad, deck), gates = approachGates(pad, deck);
    for (const g of gates) assert.ok(g.y - g.radius > city.roofAt(g.x, g.z, 25) || (pad.sill && !city.hits(g.x, g.y - g.radius, g.z)), `ring at ${Math.round(Math.hypot(g.x - pad.x, g.z - pad.z))} m clears the roofs`);
    const world = createWorld(), glider = createGlider(world), wind = cityWind({ x: -Math.sin(pad.heading) * HEADWIND, z: Math.cos(pad.heading) * HEADWIND }, city.thermals, city.obstacles, city.groundAt);
    glider.setGround(city.groundAt); glider.setWind(wind);
    glider.launch(start.x, start.y, start.z, -start.heading, 20);
    const p = glider.body.position, v = glider.body.velocity;
    let next = 0, landed = -1, t = 0;
    for (; t < 120 && landed < 0; t += 1 / 120) {
      while (gates[next] && (p.x - gates[next].x) * gates[next].nx + (p.z - gates[next].z) * gates[next].nz > 0) next++;
      const to = gates[next] ?? { x: pad.x, y: deck + 1, z: pad.z }, dist = Math.hypot(to.x - p.x, to.z - p.z), want = Math.atan2(to.y - p.y, Math.max(20, dist));
      const err = Math.atan2(to.x - p.x, -(to.z - p.z)) - Math.atan2(v.x, -v.z), flare = p.y - deck < 5 && Math.hypot(p.x - pad.x, p.z - pad.z) < pad.radius * (pad.long ?? 1) + 8;
      assist(glider, { roll: flare ? 0 : clamp(Math.atan2(Math.sin(err), Math.cos(err)) * 1.8, -1, 1), pitch: flare ? 0 : clamp((want + 0.06) * 5, -1, 1) }, false);
      landingBrakes(glider, p.y - deck, Math.hypot(p.x - pad.x, p.z - pad.z), pad.radius * (pad.long ?? 1));
      world.step(1 / 120);
      landed = onPad(pad, deck, p.x, p.y, p.z);
      const over = Math.hypot(p.x - pad.x, p.z - pad.z) < pad.radius * (pad.long ?? 1) + 5 && p.y > deck - 3;
      assert.ok(landed >= 0 || over || !city.hits(p.x, p.y, p.z), `${pad.name}: hit something ${Math.round(Math.hypot(p.x - pad.x, p.z - pad.z))} m out, ${Math.round(p.y - deck)} m up`);
      assert.ok(landed >= 0 || p.y > city.groundAt(p.x, p.z) + 0.8, `${pad.name}: touched ground ${Math.round(Math.hypot(p.x - pad.x, p.z - pad.z))} m out`);
    }
    if (process.env.SHOW) console.log(pad.name, { landed: landed.toFixed(1), sink: (-v.y).toFixed(2), speed: Math.hypot(v.x, v.z).toFixed(1), t: t.toFixed(1), touch: gradeTouch(-v.y, glider.telemetry.bank).words });
    assert.ok(landed >= 0, `${pad.name}: landed`);
    glider.destroy();
  });
