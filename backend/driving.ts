import { readFileSync } from "node:fs";
import { z } from "zod";
import { define, sanJuanico, type Track } from "../game/registry";
import { crossing } from "../game/gates";
import { step } from "../game/physics";
import { reset } from "../game/collision";
import { gridCar, idle, type Control, type Frame } from "../shared/drive";
import type { Circuit, Lobby, OnlineRace } from "../shared/lobby";
const courses = new Map<Circuit, Track>();
export function courseFor(key: Circuit) {
  const cached = courses.get(key);
  if (cached) return cached;
  const data = JSON.parse(
    readFileSync("../public/geo/" + key + ".json", "utf8"),
  );
  const track = key === "juanico" ? sanJuanico(data) : define(data);
  courses.set(key, track);
  return track;
}
export const controls: z.ZodType<Control> = z
  .object({
    run: z.number().int().positive(),
    seq: z.number().int().min(1).max(2147483647),
    reset: z.boolean(),
    input: z
      .object({
        gas: z.boolean(),
        brake: z.boolean(),
        nitro: z.boolean(),
        drift: z.boolean(),
        turn: z.number().finite().min(-1).max(1),
      })
      .strict(),
  })
  .strict();
export class Driving {
  readonly loaded = new Set<string>();
  readonly frame: Frame;
  readonly track: Track;
  readonly race: OnlineRace;
  private remaining = new Map<
    string,
    { nickname: string; next: number; laps: number }
  >();
  private places = 0;
  private deadline = 30 * 60 * 1000;
  get complete() {
    return this.remaining.size === 0;
  }
  private last = new Map<string, number>();
  private resets = new Set<string>();
  private cooldown = new Map<string, number>();
  constructor(private lobby: Lobby) {
    this.race = { circuit: lobby.circuit, results: [] };
    for (const { id, nickname } of lobby.players)
      this.remaining.set(id, { nickname, next: 0, laps: 0 });
    this.track = courseFor(lobby.circuit);
    this.frame = {
      run: lobby.run,
      tick: 0,
      cars: lobby.players.map((p, i) => gridCar(p, i, this.track)),
    };
  }
  accept(id: string, m: Control) {
    const car = this.frame.cars.find((c) => c.id === id);
    if (
      !car ||
      this.disconnected.has(id) ||
      !this.remaining.has(id) ||
      m.run !== this.frame.run ||
      m.seq <= car.ack
    )
      return;
    car.ack = m.seq;
    car.input = m.input;
    this.last.set(id, this.frame.tick);
    if (m.reset && this.frame.tick >= (this.cooldown.get(id) ?? 0)) {
      this.resets.add(id);
      this.cooldown.set(id, this.frame.tick + this.lobby.hz);
    }
  }
  private disconnected = new Set<string>();
  resume(id: string) {
    this.disconnected.delete(id);
  }
  disconnect(id: string) {
    this.disconnected.add(id);
    this.last.delete(id);
    this.resets.delete(id);
  }
  private retire(id: string, dnf: "Disconnected" | "Time limit") {
    const entry = this.remaining.get(id);
    if (!entry) return;
    this.remaining.delete(id);
    this.race.results.push({ id, nickname: entry.nickname, dnf });
  }
  remove(id: string) {
    this.retire(id, "Disconnected");
    this.frame.cars = this.frame.cars.filter((c) => c.id !== id);
  }
  tick(startMs = (this.frame.tick * 1000) / this.lobby.hz) {
    const f = this.frame;
    const finishes: { id: string; nickname: string; stamp: number }[] = [];
    const steps = 120 / this.lobby.hz;
    for (const car of f.cars) {
      const entry = this.remaining.get(car.id);
      if (!entry || this.disconnected.has(car.id)) continue;
      if (f.tick - (this.last.get(car.id) ?? -Infinity) > this.lobby.hz * 0.25)
        car.input = idle;
      car.kart.impact = 0;
      if (this.resets.delete(car.id)) {
        reset(car.kart, this.track);
        car.revision++;
      }
      // Sample the same 120 Hz physics as client prediction. A recovery
      // relocates the car and must never be scored as a crossing.
      const k = car.kart;
      for (let i = 0; i < steps; i++) {
        const before = { x: k.x, z: k.z };
        if (step(k, car.input, this.track)) {
          car.revision++;
          continue;
        }
        const gate = this.track.gates[entry.next];
        const fraction = crossing(
          gate ?? this.track.finish,
          before,
          k,
          this.track.wall,
        );
        if (fraction === null) continue;
        if (gate) {
          entry.next++;
          continue;
        }
        entry.next = 0;
        if (++entry.laps < this.track.laps) continue;
        const stamp = startMs + ((i + fraction) * 1000) / 120;
        if (stamp <= this.deadline)
          finishes.push({ id: car.id, nickname: entry.nickname, stamp });
        break;
      }
    }
    // Rank by unrounded time before publishing millisecond results.
    for (const { id, nickname, stamp } of finishes.sort(
      (a, b) => a.stamp - b.stamp,
    )) {
      if (!this.places) this.deadline = Math.min(this.deadline, stamp + 120000);
      this.remaining.delete(id);
      const position = ++this.places;
      this.race.results.splice(position - 1, 0, {
        id,
        nickname,
        position,
        timeMs: Math.round(stamp),
      });
      f.cars = f.cars.filter((c) => c.id !== id);
    }
    const left = this.deadline - startMs - 1000 / this.lobby.hz;
    if (left <= 0) {
      for (const id of this.remaining.keys()) this.retire(id, "Time limit");
      f.cars = [];
    } else if (this.places || left <= 120000) {
      this.race.secondsLeft = Math.ceil(left / 1000);
    }
    const distance = (car: (typeof f.cars)[number]) => {
      const e = this.remaining.get(car.id)!;
      car.progress = this.track.progress(car.kart, e.laps, e.next);
      return (
        e.laps * this.track.length + this.track.validated(car.kart, e.next)
      );
    };
    f.cars
      .map((car) => ({ car, d: distance(car) }))
      .sort((a, b) => b.d - a.d)
      .forEach(({ car }, i) => (car.position = this.places + i + 1));
    f.tick++;
    return f;
  }
}
