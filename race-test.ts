import assert from "node:assert/strict";
import { Race, time } from "./game/race";
import { gates, crossing, rules } from "./game/gates";
import { startLine, track } from "./game/track";
import { readBest, saveBest } from "./game/records";
import { spawn } from "./game/state";
import { cfg } from "./game/config";
const k = spawn(),
  r = new Race();
assert(!r.select("trial", k, 0));
r.loaded();
assert(r.select("trial", k, 0));
assert(!r.select("trial", k, 100));
assert.equal(r.advance(2000), 0);
r.pause(true, 2000);
r.advance(6000);
r.pause(false, 6000);
assert.equal(r.advance(7000), 0);
assert.equal(r.advance(8200), 1.2);
r.pause(true, 8200);
r.pause(false, 18200);
r.advance(18250);
assert.equal(r.elapsed, 1250);
const a = { x: 0, z: -47 },
  b = { x: 0, z: -27 };
assert.equal(crossing(startLine, a, b), 0.5);
assert.equal(crossing(startLine, b, a), null);
assert.equal(crossing(startLine, startLine, b), null);
assert.equal(crossing(startLine, { ...a, x: 20 }, { ...b, x: 20 }), null);
for (let i = 0; i < 10; i++) r.move(a, { ...k, ...b }, 2000);
assert.equal(r.laps.length, 0);
for (let i = 0; i < 160; i++) r.move(b, { ...k, ...a }, 2000);
assert(r.wrong >= rules.wrongWaySeconds);
r.move(a, { ...k, ...b }, 2000);
assert.equal(r.wrong, 0);
function pass(i: number) {
  const g = gates[i],
    x = Math.sin(g.yaw),
    z = Math.cos(g.yaw);
  r.move({ x: g.x - x, z: g.z - z }, { ...k, x: g.x + x, z: g.z + z }, 2100);
}
pass(1);
assert.equal(r.next, 0);
pass(0);
pass(0);
assert.equal(r.next, 1);
k.fuel = 18;
k.speed = 43;
r.recover(k);
assert.equal(k.fuel, 18);
assert.equal(k.speed, 0);
assert.equal(k.x, gates[0].x);
assert.equal(r.next, 1);
assert.equal(r.elapsed, 1250);
r.move(a, { ...k, ...b }, 2600);
assert.equal(r.laps.length, 0);
r.pause(true, 18250);
r.select("trial", k, 20000);
r.advance(23000);
assert.equal(k.fuel, rules.startingFuel);
let data = "";
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: () => data,
    setItem: (_: string, s: string) => {
      data = s;
    },
  },
});
assert(!saveBest(r, null));
// Replay the actual centerline in sub-metre steps, including the initial gantry.
let t = 0;
for (let lap = 0; lap < 3; lap++) {
  for (let i = 0; i < track.length; i++) {
    const a = track[i],
      b = track[(i + 1) % track.length];
    for (let j = 1; j <= 36; j++) {
      const at = (n: number) => ({
        ...spawn(),
        x: a.x + ((b.x - a.x) * n) / 36,
        z: a.z + ((b.z - a.z) * n) / 36,
      });
      t += cfg.dt * 1000;
      r.move(at(j - 1), at(j), t);
    }
  }
  assert.equal(r.next, gates.length);
}
r.move(b, { ...k, ...a }, t + 2);
assert.equal(r.laps.length, 2);
r.move(a, { ...k, ...b }, t + 10);
assert.equal(r.phase, "finished");
assert.equal(r.elapsed, Math.round(t + 10 - (1000 * cfg.dt) / 2));
const final = r.elapsed;
r.advance(999999);
r.move(a, { ...k, ...b }, t + 100);
assert.equal(r.elapsed, final);
assert.equal(r.lapStart, final);
assert(saveBest(r, null));
assert.deepEqual(readBest()?.times, r.laps);
assert(r.select("trial", k, 0));
assert.equal(r.elapsed, 0);
assert.equal(r.laps.length, 0);
assert.equal(r.next, 0);
assert(!saveBest(r, readBest()));
assert.equal(readBest()?.total, final);
data = JSON.stringify({ ...readBest(), trackVersion: 99 });
assert.equal(readBest(), null);
data = "{";
assert.equal(readBest(), null);
assert.equal(time(61234), "01:01.234");
console.log("Race, recovery, timing, ordered crossings and PB tests passed");
