import { cfg } from "./config";
import { Driver, navigation, type Difficulty } from "./driver";
import { Race } from "./race";
import { spawn, type Kart, type Input } from "./state";
import { step } from "./physics";
import { nearest } from "./track";

const roster = [
  ["Mika", "14bddd"],
  ["Rafi", "ac76ff"],
  ["Luz", "ff8b19"],
  ["Tala", "f552ac"],
  ["Nico", "67d13c"],
  ["Lito", "2773ff"],
  ["Amihan", "fff0c4"],
];
export const aiConfig = { count: 7, hz: 15 };
function entrant(
  kart: Kart,
  race: Race,
  slot: number,
  driver?: Driver,
  identity = 0,
) {
  const [name, color] = driver ? roster[identity] : ["You", "fa3626"];
  const { grid } = race.course;
  const lateral = slot % 2 ? 3 : -3,
    back = Math.floor(slot / 2) * 8;
  kart.x = grid.x + lateral * Math.cos(grid.yaw) - back * Math.sin(grid.yaw);
  kart.z = grid.z - lateral * Math.sin(grid.yaw) - back * Math.cos(grid.yaw);
  return {
    id: driver ? "ai-" + slot : "player",
    name,
    color,
    kart,
    race,
    slot,
    driver,
    done: false,
    prior: { x: kart.x, z: kart.z },
    reset: false,
  };
}

type Racer = ReturnType<typeof entrant>;

// Two overlapping circles per chassis. Resolve penetration in the road plane
// and damp only closing motion, without changing steering or vertical position.
export function contact(a: Kart, b: Kart) {
  if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 18) return;
  const ax = Math.sin(a.path),
    az = Math.cos(a.path),
    bx = Math.sin(b.path),
    bz = Math.cos(b.path);
  for (const u of [-0.68, 0.68])
    for (const v of [-0.68, 0.68]) {
      const dx = b.x + v * Math.sin(b.yaw) - a.x - u * Math.sin(a.yaw);
      const dz = b.z + v * Math.cos(b.yaw) - a.z - u * Math.cos(a.yaw);
      const d = Math.hypot(dx, dz);
      if (d >= 2.25) continue;
      const x = d ? dx / d : 1,
        z = d ? dz / d : 0,
        push = (2.25 - d) * 0.5;
      a.x -= x * push;
      a.z -= z * push;
      b.x += x * push;
      b.z += z * push;
      const da = ax * x + az * z,
        db = bx * x + bz * z;
      const impact = Math.max(0, da * a.speed - db * b.speed);
      if (impact > 0) {
        const loss = Math.min(3, impact * 0.28);
        if (da * a.speed > 0)
          a.speed *= 1 - (loss * Math.abs(da)) / Math.max(3, Math.abs(a.speed));
        if (db * b.speed < 0)
          b.speed *= 1 - (loss * Math.abs(db)) / Math.max(3, Math.abs(b.speed));
      }
    }
}
export class Field {
  readonly racers: Racer[];
  readonly bots: Racer[];
  clock = 0;
  private road: ReturnType<typeof navigation>;
  constructor(
    public race: Race,
    k: Kart,
    public difficulty: Difficulty,
    config = aiConfig,
  ) {
    this.road = navigation(race.course);
    const count = Math.min(
      roster.length,
      Math.max(0, Math.floor(config.count)),
    );
    const slot = Math.min(count, 6);
    const player = entrant(k, race, slot);
    this.bots = Array.from({ length: count }, (_, i) => {
      const kart = spawn(),
        ai = new Race(race.course),
        seat = i < slot ? i : i + 1;
      ai.loaded();
      ai.select("quick", kart, 0);
      return entrant(
        kart,
        ai,
        seat,
        new Driver(seat, difficulty, config.hz),
        i,
      );
    });
    this.racers = [player, ...this.bots];
  }
  tick(endMs: number, controls: Input) {
    if (this.race.phase !== "racing" && this.race.phase !== "finished") return;
    this.clock = endMs;
    for (const r of this.racers) {
      if (r.done) continue;
      const { kart: k, driver, race } = r;
      if (driver) {
        race.phase = "racing";
        race.elapsed = endMs;
      }
      r.prior.x = k.x;
      r.prior.z = k.z;
      r.reset = !!step(
        k,
        driver ? driver.drive(k, this.road, this.racers) : controls,
        race.course,
        !driver,
      );
      if (r.reset) race.recover(k);
    }
    // At most 28 pairs at the default field size. Reject distant pairs by
    // squared distance before testing the two chassis circles.
    for (let i = 0; i < this.racers.length; i++) {
      const a = this.racers[i];
      if (a.done || a.reset) continue;
      for (let j = i + 1; j < this.racers.length; j++) {
        const b = this.racers[j];
        if (!b.done && !b.reset) contact(a.kart, b.kart);
      }
      const { kart: k, race } = a;
      const edge = nearest(k.x, k.z, race.course.points);
      const depth = edge.distance - race.course.wall + cfg.radius;
      if (depth > 0) {
        k.x -= depth * edge.x;
        k.z -= depth * edge.z;
      }
      race.move(a.prior, k, endMs);
      a.done = race.phase === "finished";
    }
  }
  standings() {
    return this.racers
      .map(({ id, name, color, kart, race, slot, done }) => ({
        id,
        name,
        color,
        slot,
        x: kart.x,
        z: kart.z,
        yaw: kart.yaw,
        finish: done ? race.elapsed : null,
        distance: done
          ? 0
          : race.laps.length * race.course.length +
            race.course.validated(kart, race.next),
        gate: done ? 0 : race.next,
      }))
      .sort(
        (a, b) =>
          (a.finish ?? Infinity) - (b.finish ?? Infinity) ||
          b.gate - a.gate ||
          Math.round(b.distance * 100) - Math.round(a.distance * 100) ||
          a.slot - b.slot,
      );
  }
}
