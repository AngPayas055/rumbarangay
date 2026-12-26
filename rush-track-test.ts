import { models, roster, type Model } from "./game/roster";
import assert from "node:assert/strict";
import { practice, sanJuanico } from "./game/registry";

import { crossing } from "./game/gates";
import { Race } from "./game/race";
import { spawn } from "./game/state";
import { step } from "./game/physics";
import { cfg } from "./game/config";
import { nearest } from "./game/track";
import { readBest, saveBest } from "./game/records";
import geo from "./public/geo/juanico.json";
const rush = sanJuanico(geo);
const { points, grid, gates } = rush;
const n = geo.spine.length - 1;
for (let i = 0; i < points.length; i++) {
  const a = points[i],
    b = points[(i + 1) % points.length];
  if (a.y === b.y) continue;
  const sample = (t: number) =>
    nearest(a.x + t * (b.x - a.x), a.z + t * (b.z - a.z), points);
  const mid = sample(0.5);
  assert(mid.distance < 1e-8);
  assert(Math.abs(mid.y - (a.y! + b.y!) / 2) < 1e-8);
  assert(Math.abs(sample(0.999999).slope - sample(1).slope) < 1e-6);
}
assert.equal(rush.laps, 1);
assert.equal(practice.laps, 3);
assert.equal(rush.progress(grid, 0, 0), 0);
const recovery = new Race(rush),
  driver = spawn();
recovery.loaded();
recovery.select("trial", driver, 0);
recovery.advance(5000);
function pass(line: typeof grid) {
  const dx = Math.sin(line.yaw),
    dz = Math.cos(line.yaw);
  Object.assign(driver, { x: line.x + dx, z: line.z + dz });
  recovery.move({ x: line.x - dx, z: line.z - dz }, driver, recovery.elapsed);
}
pass(gates[1]);
assert.equal(recovery.next, 0);
for (const [i, gate] of gates.entries()) {
  pass(rush.finish);
  assert.equal(recovery.phase, "racing");
  pass(gate);
  assert.equal(recovery.next, i + 1);
  recovery.recover(driver);
  assert.equal(driver.x, gate.x);
  assert.equal(driver.z, gate.z);
  assert.equal(driver.path, gate.yaw);
  assert.equal(recovery.elapsed, 2000);
  assert.equal(
    rush.progress(driver, 0, i + 1),
    Math.floor((100 * (i + 1)) / (gates.length + 1)),
  );
}
pass(rush.finish);
assert.equal(recovery.phase, "finished");
assert.equal(rush.progress(driver, 1, 0), 100);
assert(rush.length > 10000 && rush.length < 15000);
assert(geo.bridgeLength > 500 && geo.bridgeLength < 700);
for (let i = 0; i < n; i++) {
  const a = points[i],
    b = points[geo.mid + n - i];
  assert(Math.hypot(a.x - b.x, a.z - b.z) > 2 * rush.wall);
  assert(Math.abs(a.y! - b.y!) < 0.001);
  for (const g of gates.filter(
    (g) => g.x > -350 && g.x < 180 && Math.cos(g.yaw) < 0,
  ))
    assert.equal(crossing(g, points[i + 1], a, rush.wall), null);
}
for (const sign of [-1, 1]) {
  const p = geo.spine[90],
    yaw = p.yaw + (sign * Math.PI) / 2;
  const kart = {
    ...spawn(),
    ...points[sign < 0 ? 90 : geo.mid + n - 90],
    yaw,
    path: yaw,
    speed: 220 / 3.6,
    fuel: 100,
  };
  for (let i = 0; i < 80; i++) {
    step(
      kart,
      { gas: true, turn: 0, drift: false, brake: false, nitro: true },
      rush,
    );
    assert(
      ((kart.x - p.x) * Math.cos(p.yaw) - (kart.z - p.z) * Math.sin(p.yaw)) *
        sign <
        0,
    );
  }
}
function drive(model: Model) {
  const k = spawn(model),
    r = new Race(rush);
  r.loaded();
  r.select("trial", k, 0);
  r.advance(3000);
  assert.equal(k.x, grid.x);
  let maxError = 0,
    top = 0;
  // Offline driving regression. Feed steering, gas, brake and boost through the real fixed-step controller.
  for (let tick = 1; tick <= 120 * 400 && r.phase !== "finished"; tick++) {
    const a = { x: k.x, z: k.z },
      loc = nearest(k.x, k.z, points);
    maxError = Math.max(loc.distance, maxError);
    const i = loc.index,
      at = (offset: number) => points[(i + offset) % points.length];
    const delta = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
    const heading = (m: number) =>
      Math.atan2(at(m + 1).x - at(m).x, at(m + 1).z - at(m).z);
    const bend = Math.max(
      ...[0, 2, 4, 6, 8, 10, 12].map((j) =>
        Math.abs(delta(heading(j + 3) - heading(j))),
      ),
    );
    const target = bend > 0.24 ? 19 : bend > 0.12 ? 28 : bend > 0.055 ? 39 : 50;
    const goal = at(k.speed > 34 ? 6 : 4);
    const aim = delta(Math.atan2(goal.x - k.x, goal.z - k.z) - k.yaw);
    const turn = Math.max(-1, Math.min(1, aim * 4));
    const recovered = step(
      k,
      {
        turn,
        gas: k.speed < target,
        brake: k.speed > target + 1,
        nitro: target === 50 && i > 55 && i < 100,
        drift: false,
      },
      rush,
    );
    assert(!recovered, "unexpected recovery at " + i);
    r.advance(3000 + tick * cfg.dt * 1000);
    r.move(a, k, r.elapsed);
    top = Math.max(k.speed, top);
  }
  console.log(
    model,
    "Rush laps (ms)",
    r.laps,
    "peak km/h",
    top * 3.6,
    "max offset",
    maxError,
    "gate",
    r.next,
  );
  assert.equal(r.phase, "finished");
  assert.equal(r.laps.length, 1);
  assert(r.elapsed >= 240000 && r.elapsed <= 360000);
  assert(top > cfg.max);
  assert(maxError < 2);
  return r;
}
const [r, kidlat, bagwis, buhawi, alon] = models.map(drive);
assert(kidlat.elapsed < r.elapsed);
assert(
  Math.max(bagwis.elapsed, buhawi.elapsed, alon.elapsed) <
    kidlat.elapsed * 1.05,
);
// Both directions can sustain the full boost on the shared straight.
for (const model of models)
  for (const start of [65, geo.mid + n - 112]) {
    const p = points[start],
      q = points[start + 1];
    const yaw = Math.atan2(q.x - p.x, q.z - p.z);
    const kart = {
      ...spawn(model),
      x: p.x,
      z: p.z,
      yaw,
      path: yaw,
      speed: cfg.max,
      fuel: 100,
    };
    for (let i = 0; i < 310; i++)
      step(
        kart,
        { gas: true, turn: 0, brake: false, drift: false, nitro: true },
        rush,
      );
    assert(
      Math.abs(
        kart.speed -
          (cfg.max +
            310 *
              cfg.dt *
              cfg.accel *
              cfg.boostMultiplier *
              roster[model].stats.accel),
      ) < 1e-7,
    );
    const expectedFuel =
      100 *
      (1 - (310 * cfg.dt) / (cfg.boostSeconds * roster[model].stats.nitro));
    assert(Math.abs(kart.fuel - expectedFuel) < 1e-6);
    assert.equal(kart.stuck, 0);
  }
const store = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => store.get(key),
    setItem: (key: string, value: string) => store.set(key, value),
  },
});
store.set("rumbarangay.trial.practice-circuit.1.1.1.3", "untouched");
assert(saveBest(r, null));
assert.equal(readBest(rush)?.total, r.elapsed);
assert.equal(readBest(practice), null);
assert.equal(
  store.get("rumbarangay.trial.practice-circuit.1.1.1.3"),
  "untouched",
);

const previous = readBest(rush)!;
assert.equal(previous.splits?.length, gates.length);
assert.equal(r.splitDelta(previous.splits), 0);
assert.equal(r.splitDelta(undefined), null);
assert.equal(readBest(rush, "quick"), null);
assert.equal(previous.last?.elapsed, r.elapsed);
// A slower personal time may still be the best finishing position.
const quick = new Race(rush);
quick.mode = "quick";
quick.phase = "finished";
quick.laps = [(quick.elapsed = r.elapsed)];
quick.splits = r.splits.slice();
assert(saveBest(quick, null, 4));
quick.laps = [(quick.elapsed += 2000)];
quick.splits = quick.splits.map((t) => t + 2000);
assert(saveBest(quick, readBest(rush, "quick"), 2));
const record = readBest(rush, "quick")!;
assert.equal(record.total, previous.total);
assert.equal(record.bestPosition, 2);
assert.equal(record.last?.elapsed, quick.elapsed);
assert.equal(quick.splitDelta(record.splits), 2000);
assert.deepEqual(readBest(rush), previous);

assert(saveBest(kidlat, previous, undefined, "Kidlat"));
assert(saveBest(bagwis, readBest(rush), undefined, "Bagwis"));
assert.equal(readBest(rush)?.kart, "Kidlat");
assert.equal(readBest(rush)?.lapKart, "Kidlat");
