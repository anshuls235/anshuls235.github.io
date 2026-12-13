import test from "node:test";
import assert from "node:assert/strict";
import { pickPostcards, worthAPostcard, type PostcardPick } from "../scripts/postcards";

const pick = (name: string, x: number, z: number, score: number, kind = "heritage", wiki = true, radius = 60): PostcardPick => ({ name, x, z, radius, height: 25, kind, score, wiki });

test("postcards spread over the districts before crowding the centre", () => {
  const centre = Array.from({ length: 30 }, (_, i) => pick(`Old town ${i}`, 400 + (i % 6) * 500, 400 + Math.floor(i / 6) * 500, 10 - i * 0.01));
  const outskirts = [pick("North lake", 0, -14000, 4.2, "park", true, 300), pick("East fort", 15000, 2000, 5), pick("West temple", -13000, 1000, 4)];
  const chosen = pickPostcards([...centre, ...outskirts], [], { cap: 12 });
  assert.equal(chosen.length, 12);
  for (const o of outskirts) assert.ok(chosen.some((c) => c.name === o.name), `${o.name} is picked`);
});

test("courts, college grounds and unlinked malls are not postcards", () => {
  assert.equal(worthAPostcard(pick("Basket ball, shuttle court", 0, 0, 8, "stadium", false)), false);
  assert.equal(worthAPostcard(pick("Dr. AIT College Ground", 0, 0, 8, "stadium", false)), false);
  assert.equal(worthAPostcard(pick("Koramangala Indoor Stadium", 0, 0, 8, "stadium", false)), true);
  assert.equal(worthAPostcard(pick("Oasis Centre", 0, 0, 3, "market", false)), false);
  assert.equal(worthAPostcard(pick("Lalbagh", 0, 0, 9, "park", true)), true);
});

test("postcards keep their distance from each other and from the modelled landmarks", () => {
  const chosen = pickPostcards([pick("A", 0, 0, 9), pick("B", 200, 0, 8), pick("C", 3000, 0, 7)], [{ name: "Tower", x: 3100, z: 0 }]);
  assert.deepEqual(chosen.map((c) => c.name), ["A"]);
});
