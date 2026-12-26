import "./network-test";
import "./mountain-test";
import "./field-test";
import "./rush-track-test";
import "./race-test";
import { projectCourse } from "./game/minimap";
import { track } from "./game/track";
import { regenerate } from "./game/nitro";
import assert from "node:assert/strict";
import { step } from "./game/physics";
import { spawn } from "./game/state";
import { cfg } from "./game/config";
import { reset } from "./game/collision";
import { nearest } from "./game/track";
const k = spawn();
function run(
  n: number,
  turn = 0,
  drift = false,
  gas = true,
  brake = false,
  nitro = false,
) {
  for (let t = 0; t < n; t++) step(k, { gas, brake, turn, drift, nitro });
}
run(120, 1, true, false);
assert.equal(k.fuel, 0);
run(120, 0, false, false, true);
assert(k.speed < 0);
reset(k);
run(240);
assert(k.speed > 26);
run(48, 1, true);
run(42, 0, true);
assert(k.fuel > 0);
console.log("drift", k.x, k.path, k.yaw, k.fuel);
run(110, -1, true);
console.log("transition", k.x, k.path, k.yaw, k.chain);
assert(k.chain > 0);
Object.assign(k, spawn());
k.fuel = 100;
reset(k);
run(380, 0, false, true, false, true);
assert(k.speed > cfg.max && !k.boost && k.fuel < 0.5);
Object.assign(k, spawn(), { speed: 30 });
for (let i = 0; i < 20; i++) {
  run(10, 0, true);
  run(1);
}
const tapped = k.fuel;
Object.assign(k, spawn(), { speed: 30 });
run(220);
assert.equal(k.fuel, tapped);
Object.assign(k, spawn(), { speed: 40, yaw: Math.PI / 2, path: Math.PI / 2 });
run(100);
assert(
  nearest(k.x, k.z).distance <= cfg.wall - cfg.radius + 0.01 &&
    k.speed < cfg.grass,
);
run(220);
assert(nearest(k.x, k.z).distance < 1);
// Measure displacement as well as simulation speed on the starting straight.
for (const speed of [3, 25, cfg.max]) {
  for (const gas of [true, false]) {
    Object.assign(k, spawn(), { speed, fuel: cfg.fuelCapacity });
    const z = k.z;
    run(1, 0, false, gas, false, true);
    assert(k.boost && k.fuel < cfg.fuelCapacity);
    assert(Math.abs(k.speed - speed - cfg.accel * 1.5 * cfg.dt) < 1e-9);
    assert(Math.abs((k.z - z) / cfg.dt - k.speed) < 1e-9);
    run(100, 0, false, gas, false, true);
    if (speed === cfg.max) assert(k.speed * 3.6 > 220);
  }
}
for (const fuel of [0, cfg.minFuel - 0.01]) {
  Object.assign(k, spawn(), { speed: cfg.max, fuel });
  run(1, 0, false, true, false, true);
  assert(!k.boost && k.speed === cfg.max && k.fuel > fuel);
}
Object.assign(k, spawn(), { speed: 5, fuel: cfg.fuelCapacity });
run(Math.round(3 / cfg.dt), 0, false, true, false, true);
const peak = k.speed;
assert(
  k.boost &&
    k.fuel < 1e-8 &&
    Math.abs(peak - (5 + cfg.accel * cfg.boostMultiplier * cfg.boostSeconds)) <
      1e-8,
);
run(2, 0, false, true, false, true);
assert(
  !k.boost &&
    Math.abs(k.fuel - 2 * cfg.dt * 2) < 1e-8 &&
    k.speed > cfg.max &&
    k.speed < peak,
);
assert(peak - k.speed <= 2 * cfg.drag * cfg.dt + 1e-9);
Object.assign(k, spawn(), { speed: cfg.max, fuel: cfg.minFuel });
run(1, 0, false, true, true, true);
assert(!k.boost && k.fuel >= cfg.minFuel && k.speed < cfg.max);
run(12, 1, true, true, false, true);
assert(k.boost && k.slide && k.speed > cfg.max);
Object.assign(k, spawn(), {
  speed: cfg.max,
  fuel: 100,
  yaw: Math.PI / 2,
  path: Math.PI / 2,
});
run(42, 0, false, true, false, true);
assert(
  k.stuck > 0 &&
    k.speed < cfg.max &&
    nearest(k.x, k.z).distance <= cfg.wall - cfg.radius + 0.01,
);

function close(actual: number, expected: number) {
  assert(Math.abs(actual - expected) < 1e-8, actual + " vs " + expected);
}
for (const [speed, expected] of [
  [-35, 0],
  [0, 0],
  [29, 0],
  [30, 0],
  [31, 0.25],
  [45, 0.5],
  [80, 1],
  [120, 1.5],
  [155, 2],
]) {
  Object.assign(k, spawn(), { speed: speed / 3.6 });
  for (let i = 0; i < 120; i++) regenerate(k, k.speed * cfg.dt);
  close(k.fuel, expected);
}
for (const [quality, expected] of [
  [0.1, 2],
  [0.35, 5],
  [0.6, 8],
  [0.9, 12],
]) {
  Object.assign(k, spawn(), { speed: 45, slide: true, time: 1, quality });
  for (let i = 0; i < 120; i++) regenerate(k, 45 * cfg.dt);
  close(k.fuel, expected);
}
Object.assign(k, spawn(), {
  speed: 45,
  slide: true,
  time: 1,
  quality: 0.7,
  chain: 0.3,
});
regenerate(k, 45 * cfg.dt);
close(k.fuel, 12 * cfg.dt);
k.fuel = 99.99;
regenerate(k, 45 * cfg.dt);
close(k.fuel, 100);
k.fuel = 0;
regenerate(k, 0);
close(k.fuel, 0);
k.stuck = 0.1;
regenerate(k, 45 * cfg.dt);
close(k.fuel, 0);
Object.assign(k, spawn(), { speed: cfg.max });
run(120, 0, false, false);
close(k.fuel, 2);
Object.assign(k, spawn(), { speed: cfg.max, fuel: 100 });
run(120, 0, false, true, false, true);
close(k.fuel, 100 - 100 / 3);
Object.assign(k, spawn(), {
  speed: cfg.max,
  yaw: Math.PI / 2,
  path: Math.PI / 2,
});
run(45);
assert(k.stuck > 0);
const impact = k.fuel;
run(100);
close(k.fuel, impact);
const map = projectCourse({ points: track, closed: true });
assert(map.path.endsWith("Z"));
assert.equal(map.path.split("L").length, track.length);
const projected = track.map(map.project);
for (const axis of ["x", "y"] as const) {
  const values = projected.map((p) => p[axis]);
  close(Math.min(...values) + Math.max(...values), 200);
  assert(Math.min(...values) >= 18.99 && Math.max(...values) <= 181.01);
}
const open = projectCourse({
  points: [
    { x: 0, z: 0 },
    { x: 100, z: 50 },
  ],
  closed: false,
});
assert.equal(open.path, "M19 140.5L181 59.5");
assert.equal(
  open.transform({ x: 50, z: 25, yaw: Math.PI / 2 }),
  "translate(100 100) rotate(90)",
);
for (const p of [track[5], track[93], track[209], { x: 12, z: -56 }]) {
  const pos = map.project(p);
  assert.equal(
    map.transform({ ...p, yaw: 0 }),
    "translate(" + pos.x + " " + pos.y + ") rotate(0)",
  );
}
assert(map.project({ x: 12, z: -56 }).x > map.project(spawn()).x);
Object.assign(k, spawn(), { speed: 30 });
run(50, 1, true);
assert(k.slide && k.path !== k.yaw);
assert(map.transform(k).endsWith("rotate(" + (k.yaw * 180) / Math.PI + ")"));
reset(k);
assert(track.some((p) => p.x === k.x && p.z === k.z));
console.log("passed");

// Compare identical inputs on the original straight with the default chassis.
function sample(
  model: Parameters<typeof spawn>[0],
  speed = 0,
  brake = false,
  drifting = false,
) {
  const kart = spawn(model);
  kart.speed = speed;
  kart.fuel = 100;
  kart.yaw = drifting ? 0.75 : 0;
  step(kart, {
    gas: true,
    turn: drifting ? -1 : 1,
    brake,
    drift: drifting,
    nitro: false,
  });
  return kart;
}
assert(sample("Buhawi").speed > sample("Agila").speed);
assert(sample("Kidlat").speed < sample("Agila").speed);
assert(sample("Bagwis").steer > sample("Agila").steer);
assert(sample("Bagwis", 30, true).speed < sample("Agila", 30, true).speed);
assert(
  sample("Alon", 30, false, true).speed >
    sample("Agila", 30, false, true).speed,
);
