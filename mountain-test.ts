import { ground } from "./game/surface";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { define, type Track } from "./game/registry";
import { nearest } from "./game/track";
import { spawn } from "./game/state";
import { Race } from "./game/race";
import { models, type Model } from "./game/roster";
import { Field } from "./game/field";
import { Driver, navigation, type Difficulty } from "./game/driver";
import { cfg } from "./game/config";
import { step } from "./game/physics";
import { saveBest, readBest } from "./game/records";
const storage = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
  },
});
function checkSurface(t: Track, navigationPath: ReturnType<typeof navigation>) {
  const points = t.points,
    n = points.length;
  let maxGrade = 0,
    change = 0;
  for (let i = 0; i < n; i++) {
    const p = points[i],
      q = points[(i + 1) % n],
      a = nearest(p.x, p.z, points),
      b = nearest(q.x, q.z, points);
    assert(Math.abs(a.y - p.y!) < 0.001);
    assert(Math.abs(Math.hypot(q.x - p.x, q.z - p.z) - 4) < 0.04);
    maxGrade = Math.max(maxGrade, Math.abs(a.slope));
    change = Math.max(change, Math.abs(a.slope - b.slope));
    for (const sign of [-1, 1]) {
      const yaw = Math.atan2(q.x - p.x, q.z - p.z);
      const frame = t.frames![i];
      const contact = ground(
        { x: p.x + sign * 9 * frame.cos, z: p.z - sign * 9 * frame.sin },
        t,
      );
      assert(Math.abs(contact.y - p.y!) < 0.001, "edge height " + i);
      const edge = nearest(
        p.x + sign * 9 * Math.cos(yaw),
        p.z - sign * 9 * Math.sin(yaw),
        points,
      );
      assert(
        edge.distance > 8.8 && Math.abs(edge.y - a.y) < 0.09,
        "road overlap " + i,
      );
    }
  }
  console.log(
    t.name,
    "length",
    t.length,
    "grade",
    maxGrade,
    "max grade delta",
    change,
  );
  assert(maxGrade < 0.09 && change < 0.004);
  for (const sign of [-1, 1]) {
    const i = points.findIndex(
      (p, i) =>
        nearest(p.x, p.z, points).slope * sign > 0.025 &&
        navigationPath[i].clear,
    );
    assert(i >= 0);
    const k = Object.assign(spawn(), points[i], {
      speed: cfg.boostMax,
      yaw: navigationPath[i].yaw,
      path: navigationPath[i].yaw,
      fuel: 100,
    });
    let last = points[i].y!;
    for (let j = 0; j < 100; j++) {
      step(
        k,
        { gas: true, brake: false, turn: 0, drift: false, nitro: true },
        t,
      );
      const y = ground(k, t).y;
      assert(
        Math.abs(y - last) < 0.052 &&
          k.boost &&
          k.speed === cfg.boostMax &&
          !k.stuck,
      );
      last = y;
    }
  }
}

function run(t: Track, model: Model, difficulty: Difficulty, traffic: boolean) {
  const k = spawn(model),
    r = new Race(t);
  r.loaded();
  r.select(traffic ? "quick" : "trial", k, 0);
  const field = traffic ? new Field(r, k, difficulty) : undefined;
  const navigationPath = navigation(t);
  const pilot = new Driver(6, "Hard", 15);
  r.advance(3000);
  for (let i = 1; i < 120 * 540; i++) {
    const ms = i * cfg.dt * 1000;
    r.advance(3000 + ms);
    const controls = pilot.drive(k, navigationPath, field?.racers ?? []);
    if (field) field.tick(ms, controls);
    else {
      const a = { x: k.x, z: k.z };
      assert(!step(k, controls, t));
      r.move(a, k, ms);
    }
    if (r.phase === "finished" && (!field || field.bots.every((b) => b.done)))
      break;
  }
  console.log(
    model,
    traffic ? difficulty : "solo",
    Math.round(r.elapsed / 1000),
    r.splits.length,
    "drift",
    Math.round(r.stats.driftMeters),
    "boost",
    r.stats.nitroSeconds.toFixed(1),
    field?.bots.map((b) =>
      b.dnf || !b.done
        ? "gate " + b.race.next
        : Math.round(b.race.elapsed / 1000),
    ) ?? "",
  );
  assert.equal(r.phase, "finished");
  assert.equal(r.splits.length, t.gates.length);
  assert.equal(r.laps.length, 1);
  if (!field) assert(r.elapsed >= 300000 && r.elapsed <= 420000);
  if (field)
    assert(
      field.bots.every(
        (b) => b.done && !b.dnf && b.race.splits.length === t.gates.length,
      ),
    );
  const mode = traffic ? "quick" : "trial";
  const previous = readBest(t, mode, difficulty);
  if (traffic || model === "Agila") assert.equal(previous, null);
  assert(saveBest(r, previous, undefined, model, difficulty));
  assert.equal(
    readBest(t, mode, difficulty)?.total,
    Math.min(previous?.total ?? Infinity, r.elapsed),
  );
}
for (const id of ["marilaque", "highland"]) {
  const path = "public/geo/" + id + ".json";
  const t = define(JSON.parse(readFileSync(path, "utf8")));
  checkSurface(t, navigation(t));
  for (const m of models) run(t, m, "Normal", false);
  for (const d of ["Easy", "Normal", "Hard"] as const) run(t, "Agila", d, true);
}
