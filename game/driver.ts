import { roster } from "./roster";
import { cfg, clamp, approach } from "./config";
import type { Track } from "./registry";
import type { Input, Kart } from "./state";
import { nearest } from "./track";

export const levelsAI = ["Easy", "Normal", "Hard"] as const;
export type Difficulty = (typeof levelsAI)[number];
const tuning = {
  Easy: {
    pace: 0.84,
    corner: 0.77,
    delay: 1.55,
    fuel: 68,
    follow: 15,
    pass: 16,
  },
  Normal: {
    pace: 0.96,
    corner: 0.93,
    delay: 1,
    fuel: 40,
    follow: 11,
    pass: 23,
  },
  Hard: { pace: 1, corner: 1.05, delay: 0.72, fuel: 26, follow: 9, pass: 30 },
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export function navigation(course: Track) {
  const points = course.points,
    n = points.length;
  const heading = points.map((a, i) => {
    const b = points[(i + 1) % n];
    return Math.atan2(b.x - a.x, b.z - a.z);
  });
  // Convert metre lookahead to local samples on uniformly spaced racing lines.
  const spacing = course.length / n;
  return points.map((p, i) => {
    const at = (offset: number) =>
      heading[(i + Math.round((offset * 4) / spacing)) % n];
    const curve = (d: number) => wrap(at(d + 3) - at(d));
    const bend = Math.max(
      ...[0, 2, 4, 6, 8, 10, 12].map((d) => Math.abs(curve(d))),
    );
    const grade = ((points[(i + 10) % n].y ?? 0) - (p.y ?? 0)) / (10 * spacing);
    const clear = bend < 0.04 && Math.abs(wrap(at(22) - at(6))) < 0.14;
    return { ...p, yaw: at(0), bend, clear, turn: curve(4), spacing, grade };
  });
}
type Path = ReturnType<typeof navigation>;
export type Traffic = { kart: Kart; done: boolean };
export class Driver {
  input: Input = {
    gas: false,
    brake: false,
    turn: 0,
    drift: false,
    nitro: false,
  };
  lane: number;
  private wait: number;
  private passFor = 0;
  private passing = 0;
  private reverse = 0;
  private stalled = 0;
  constructor(
    private id: number,
    private difficulty: Difficulty,
    private hz: number,
  ) {
    this.lane = id % 2 ? 3 : -3;
    this.wait = (id % 4) * 2;
  }
  drive(k: Kart, road: Path, traffic: Traffic[]) {
    if (this.wait-- > 0) return this.input;
    const tune = tuning[this.difficulty];
    const ticks = Math.max(
      1,
      Math.round(
        (tune.delay * (1 + 0.05 * (this.id % 4))) /
          (cfg.dt * Math.max(1, this.hz)),
      ),
    );
    this.wait = ticks - 1;
    const dt = ticks * cfg.dt;
    // The spatial index projects onto a single carriageway. All targets are
    // sampled ahead on that lane, even when the return road is close.
    const { index } = nearest(k.x, k.z, road);
    const here = road[index],
      sin = Math.sin(here.yaw),
      cos = Math.cos(here.yaw);
    const offset = (k.x - here.x) * cos - (k.z - here.z) * sin;
    const ability = 1 - 0.008 * ((this.id * 3) % 7);
    const bend = here.bend;
    let target =
      ability *
      Math.min(
        cfg.max * roster[k.model].stats.speed * tune.pace,
        tune.corner *
          (bend > 0.24 ? 21 : bend > 0.12 ? 30 : bend > 0.055 ? 39 : 55),
      );
    if (here.grade < -0.035 && bend > 0.055) target *= 0.95;
    const line = (this.id % 2 ? 1 : -1) * (1.5 + (this.id % 4) * 0.76);
    let wanted = line + clamp(here.turn * 11, -1.6, 1.6) * tune.corner;
    let gap = Infinity,
      leaderSpeed = 0,
      left = true,
      right = true;
    for (const other of traffic) {
      const car = other.kart;
      if (car === k || other.done) continue;
      const dx = car.x - k.x,
        dz = car.z - k.z;
      if (dx * dx + dz * dz > 40 * 40) continue;
      const ahead = dx * sin + dz * cos,
        side = dx * cos - dz * sin;
      if (Math.abs(offset + side) > 9) continue;
      if (ahead > 0 && ahead < gap && Math.abs(side) < 2.85) {
        gap = ahead;
        leaderSpeed = car.speed;
      }
      if (ahead > -8 && ahead < 7) {
        if (side < -1.9 && side > -6) left = false;
        if (side > 1.9 && side < 6) right = false;
      }
    }
    this.passFor -= dt;
    if (
      bend < 0.2 &&
      gap < tune.pass &&
      this.passFor <= 0 &&
      leaderSpeed < target + 1
    ) {
      if ((right && offset < 1.7) || (left && offset > -1.7)) {
        this.passing = offset + (right && offset < 1.7 ? 4 : -4);
        this.passFor = 2.4;
      }
    }
    if (this.passFor > 0) wanted = this.passing;
    if (gap < tune.follow + Math.max(0, k.speed - leaderSpeed) * 0.65)
      target = Math.min(
        target,
        Math.max(
          this.passFor > 0 ? 7 : 3,
          leaderSpeed + (gap - tune.follow) * 1.4,
        ),
      );
    if (!left) wanted = Math.max(wanted, offset);
    if (!right) wanted = Math.min(wanted, offset);
    this.lane = approach(this.lane, clamp(wanted, -5.5, 5.5), dt * 5);
    const goal =
      road[
        (index +
          Math.max(1, Math.round((k.speed > 34 ? 24 : 16) / here.spacing))) %
          road.length
      ];
    const aim = Math.atan2(
      goal.x + this.lane * Math.cos(goal.yaw) - k.x,
      goal.z - this.lane * Math.sin(goal.yaw) - k.z,
    );
    const error = wrap(aim - k.yaw);
    const drift =
      bend > 0.084 &&
      Math.abs(error) > 0.055 &&
      k.speed > 17 &&
      Math.abs(k.yaw - k.path) < 0.36 &&
      gap > 10;
    const nitro =
      here.clear &&
      gap > 32 &&
      Math.abs(error) < 0.065 &&
      k.speed > 30 &&
      (k.boost || k.fuel >= tune.fuel);
    // Back away from a wall and steer out using the same reverse gear as the player.
    this.stalled =
      Math.abs(k.speed) < 2 || k.stuck > 0.25 ? this.stalled + dt : 0;
    if (this.stalled > 1.25) {
      this.reverse = 0.73;
      this.stalled = 0;
    }
    const reversing = this.reverse > 0;
    this.reverse -= dt;
    const brake = reversing || (!nitro && k.speed > target + 1.1);
    this.input = {
      turn: clamp(error * 3.8, -1, 1) * (reversing ? -1 : 1),
      gas: !brake && (nitro || k.speed < target),
      brake,
      drift: drift && !brake,
      nitro: nitro && !brake,
    };
    return this.input;
  }
}
