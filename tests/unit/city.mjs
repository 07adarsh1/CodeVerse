import assert from "node:assert/strict";
import test from "node:test";
import { demo, layout } from "../../src/city/model.ts";
import { archetype } from "../../src/city/architecture.ts";
import { neighborhood, ground, entrance } from "../../src/city/navigation.ts";
import {
  fleet,
  drive,
  signal,
  activity,
  boat,
  circuits,
  lane,
  distance,
} from "../../src/city/mobility.ts";
import { crowd, stroll } from "../../src/city/walkers.ts";
import { bank, bend, front } from "../../src/city/urban.ts";
const city = layout(demo);
const plan = neighborhood(city);
test("all facade parts point back to the file, props never do", () => {
  const ids = new Set();
  for (const batch of plan.batches)
    for (const part of batch.parts) {
      if (batch.finish === "curtain") ids.add(part.file);
      else assert.equal(part.file, undefined);
    }
  assert.deepEqual(ids, new Set(city.lots));
  assert.equal(new Set(city.lots.map(archetype)).size, 11);
  for (const f of city.lots) assert.equal(entrance(city.lots, front(f)), f);
});
test("lanes, footpaths, bridge deck and water boundaries match geometry", () => {
  for (const r of circuits(city.r))
    for (let s = 0; s < r.length; s += 0.125) {
      const v = lane(r, s);
      assert.equal(plan.blocked(v.x, 0.135, v.z, false), false);
    }
  for (const p of crowd(city))
    if (!["seat", "office"].includes(p.role))
      for (const t of p.route) {
        const y = ground(t.x, t.z, city.r);
        assert.notEqual(y, null);
        assert.equal(plan.blocked(t.x, y + 0.244, t.z, true), false, p.role);
      }
  for (let u = 8; u < 24; u += 0.1) {
    const x = u + bend(8),
      y = ground(x, 8, city.r);
    assert.notEqual(y, null);
    assert.equal(plan.blocked(x, y + 0.244, 8, true), false);
  }
  assert.equal(ground(16 + bend(0), 0, city.r), null);
  for (let t = 0; t < 130; t += 0.2)
    for (let i = 0; i < 2; i++) {
      const b = boat(t, i, city.r);
      assert.ok(b.x > bank(b.z, -1) + 1 && b.x < bank(b.z, 1) - 0.4);
    }
});
test("activity changes with the clock and red phases protect crossings", () => {
  for (const k of ["people", "traffic"])
    assert.ok(activity(8)[k] > activity(0)[k] * 4);
  for (const v of [true, false]) assert.equal(signal(23, v), "red");
  assert.equal(signal(3, false), "green");
  assert.equal(signal(13, true), "green");
});
// Separating axis test for oriented footprints, including an allowance
// for pedestrians. Do not rely on the simulation's center distance rules.
function overlaps(a, b) {
  for (const angle of [a.yaw, b.yaw])
    for (const t of [angle, angle + Math.PI / 2]) {
      const size = (c) =>
        Math.abs(Math.cos(c.yaw - t)) * c.length * 0.5 +
        Math.abs(Math.sin(c.yaw - t)) * 0.173;
      if (
        Math.abs((a.x - b.x) * Math.sin(t) + (a.z - b.z) * Math.cos(t)) >
        size(a) + size(b)
      )
        return false;
    }
  return true;
}
test("110 seconds at peak demand: no overlapping vehicle footprints or pedestrian contacts", () => {
  const small = layout({ ...demo, files: demo.files.slice(0, 32) });
  const cars = fleet(small),
    people = crowd(small);
  let crossed = false,
    braked = false,
    turned = false,
    entered = false;
  for (let i = 0; i < 2200; i++) {
    const t = i * 0.05;
    drive(
      cars,
      t,
      0.05,
      1,
      people.filter((w) => w.active && w.role === "cross" && w.ground < 0.05),
    );
    stroll(people, cars, t, 0.05, 1, 9);
    const active = people.filter((p) => p.active && !p.inside);
    for (const c of cars)
      if (c.active) {
        for (const other of cars)
          if (other.active && other.id > c.id && distance(c, other) < 1.5)
            assert.ok(!overlaps(c, other));
        for (const w of active)
          if (distance(c, w) < 1)
            assert.ok(!overlaps(c, { ...w, length: 0.13 }));
        if (c.braking) braked = true;
        if (c.curve && c.speed > 0) turned = true;
      }
    if (people.some((w) => w.inside)) entered = true;
    if (people.some((w) => w.role === "cross" && w.next === 0)) crossed = true;
  }
  assert.ok(crossed && turned && braked && entered);
});
