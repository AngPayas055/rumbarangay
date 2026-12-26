import assert from "node:assert/strict";
import { Field, contact } from "./game/field";
import { Race } from "./game/race";
import { sanJuanico } from "./game/registry";
import juanico from "./public/geo/juanico.json";
const rush = sanJuanico(juanico);
import { cfg } from "./game/config";
import { spawn } from "./game/state";
import { levelsAI, Driver, navigation } from "./game/driver";
const idle = { gas: false, turn: 0, brake: false, drift: false, nitro: false };
for (const [run, level] of ([...levelsAI, "Normal"] as const).entries()) {
  const k = spawn(),
    race = new Race(rush);
  race.loaded();
  race.select("quick", k, 0);
  const field = new Field(race, k, level);
  race.advance(2000);
  field.tick(0, idle);
  assert.equal(field.racers.length, 8);
  assert.equal(new Set(field.bots.map((bot) => bot.kart.model)).size, 5);
  assert(field.racers.every((r) => r.kart.speed === 0));
  const slides = new Set(),
    boosts = new Set();
  const path = navigation(rush),
    pilot = new Driver(6, "Hard", 15);
  const drifting = new Set();
  const order = field.standings();
  assert.equal(order[6].id, "player");
  let passes = 0,
    previous = order.map((r) => r.id);
  const start = performance.now();
  for (let i = 1; i <= 120 * 470; i++) {
    const time = i * cfg.dt * 1000;
    race.advance(3000 + time);
    field.tick(time, run === 3 ? pilot.drive(k, path, field.racers) : idle);
    if (i % 120 === 0) {
      const order = field.standings().map((r) => r.id);
      if (order.some((id, j) => id !== previous[j])) passes++;
      previous = order;
    }
    for (const r of field.bots) {
      if (r.kart.quality > 0) drifting.add(r.id);
      if (r.kart.slide) slides.add(r.id);
      if (r.kart.boost) boosts.add(r.id);
      assert(
        Number.isFinite(r.kart.speed) &&
          r.kart.speed <=
            cfg.max * 1.25 +
              cfg.accel * cfg.boostMultiplier * cfg.boostSeconds * 1.6 &&
          r.kart.fuel >= 0,
      );
    }
    if (
      field.bots.every((b) => b.done) &&
      (run !== 3 || race.phase === "finished")
    )
      break;
  }
  console.log(
    level,
    passes,
    "order changes",
    drifting.size,
    "quality slides",
    Math.round(performance.now() - start),
    "ms",
    slides.size,
    boosts.size,
    field
      .standings()
      .map((r) =>
        r.finish ? Math.round(r.finish / 1000) : r.name + " gate " + r.gate,
      ),
  );
  assert(
    field.bots.every(
      (b) => b.done && !b.dnf && b.race.splits.length === rush.gates.length,
    ),
  );
  assert.equal(slides.size, 7);
  assert.equal(boosts.size, 7);
  assert(passes > 1);
  if (run === 3) {
    assert.equal(race.phase, "finished");
    assert(
      race.stats.overtakes > 0 &&
        race.stats.driftMeters > 0 &&
        race.stats.nitroSeconds > 0,
    );
    assert(
      race.summary.averageKmh > 100 &&
        race.summary.averageKmh < race.stats.topKmh,
    );
    assert.equal(race.splits.length, rush.gates.length);
    const frozen = race.summary;
    field.tick(field.clock + 50, idle);
    assert.deepEqual(race.summary, frozen);
  }
  const times = field.standings().map((r) => r.finish ?? Infinity);
  assert.deepEqual(
    times,
    [...times].sort((a, b) => a - b),
  );
}
const a = spawn(),
  b = spawn();
b.z += 2;
a.speed = 32;
contact(a, b);
assert(b.z - a.z > 3);

// A spun driver must get back onto the route under power, without a reset.
for (const angle of [Math.PI, -Math.PI / 2]) {
  const k = spawn(),
    race = new Race(rush);
  race.loaded();
  race.select("quick", k, 0);
  const field = new Field(race, k, "Normal", { count: 1, hz: 15 });
  const bot = field.bots[0];
  bot.kart.yaw += angle;
  bot.kart.path = bot.kart.yaw;
  for (let i = 1; i <= 2400; i++) {
    const { x, z } = bot.kart;
    race.advance(3000 + i * cfg.dt * 1000);
    field.tick(race.elapsed, idle);
    assert(Math.hypot(x - bot.kart.x, z - bot.kart.z) < 1);
  }
  assert(bot.race.next > 1);
}

// Only a matching split can supply a race gap. An idle racer is not
// classified as a finisher after the post-finish grace period.
{
  const player = spawn(),
    r = new Race(rush);
  r.loaded();
  r.select("quick", player, 0);
  const field = new Field(r, player, "Normal", { count: 1, hz: 15 });
  r.splits.push(6100);
  assert.equal(field.leaderGap(), null);
  field.bots[0].race.splits.push(5720);
  assert.equal(field.leaderGap(), 380);
  r.phase = "finished";
  r.elapsed = 20000;
  field.racers[0].done = true;
  field.tick(21000, idle);
  assert(!field.bots[0].done);
  field.tick(81000, idle);
  assert(field.bots[0].dnf);
  assert.equal(field.standings()[1].finish, null);
}

const heavy = spawn("Buhawi"),
  light = spawn("Bagwis");
light.x = 2;
contact(heavy, light);
assert(Math.abs(heavy.x) < light.x - 2);
