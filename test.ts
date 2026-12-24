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
console.log("passed");
