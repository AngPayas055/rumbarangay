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
assert(k.speed > cfg.max && k.fuel === 0);
Object.assign(k, spawn(), { speed: 30 });
for (let i = 0; i < 20; i++) {
  run(10, 0, true);
  run(1);
}
assert.equal(k.fuel, 0);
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
    if (speed === cfg.max) assert.equal(Math.round(k.speed * 3.6), 220);
  }
}
for (const fuel of [0, cfg.minFuel - 0.01]) {
  Object.assign(k, spawn(), { speed: cfg.max, fuel });
  run(60, 0, false, true, false, true);
  assert(!k.boost && k.speed === cfg.max && k.fuel === fuel);
}
Object.assign(k, spawn(), { speed: 5, fuel: cfg.fuelCapacity });
run(Math.round(3 / cfg.dt), 0, false, true, false, true);
assert(k.boost && k.fuel < 1e-8 && k.speed === cfg.boostMax);
run(2, 0, false, true, false, true);
assert(!k.boost && k.fuel === 0 && k.speed > cfg.max && k.speed < cfg.boostMax);
assert(cfg.boostMax - k.speed <= 2 * cfg.drag * cfg.dt + 1e-9);
Object.assign(k, spawn(), { speed: cfg.max, fuel: cfg.minFuel });
run(1, 0, false, true, true, true);
assert(!k.boost && k.fuel === cfg.minFuel && k.speed < cfg.max);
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
console.log("passed");
