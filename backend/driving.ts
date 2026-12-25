import { readFileSync } from "node:fs";
import { z } from "zod";
import { define, sanJuanico, type Track } from "../game/registry";
import { reset } from "../game/collision";
import {
  gridCar,
  idle,
  simulate,
  type Control,
  type Frame,
} from "../shared/drive";
import type { Circuit, Lobby } from "../shared/lobby";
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
  private last = new Map<string, number>();
  private resets = new Set<string>();
  private cooldown = new Map<string, number>();
  constructor(private lobby: Lobby) {
    this.track = courseFor(lobby.circuit);
    this.frame = {
      run: lobby.run,
      tick: 0,
      cars: lobby.players.map((p, i) => gridCar(p, i, this.track)),
    };
  }
  accept(id: string, m: Control) {
    const car = this.frame.cars.find((c) => c.id === id);
    if (!car || m.run !== this.frame.run || m.seq <= car.ack) return;
    car.ack = m.seq;
    car.input = m.input;
    this.last.set(id, this.frame.tick);
    if (m.reset && this.frame.tick >= (this.cooldown.get(id) ?? 0)) {
      this.resets.add(id);
      this.cooldown.set(id, this.frame.tick + this.lobby.hz);
    }
  }
  disconnect(id: string) {
    this.last.delete(id);
    this.resets.delete(id);
  }
  remove(id: string) {
    this.frame.cars = this.frame.cars.filter((c) => c.id !== id);
  }
  tick() {
    const f = this.frame;
    for (const car of f.cars) {
      if (f.tick - (this.last.get(car.id) ?? -Infinity) > this.lobby.hz * 0.25)
        car.input = idle;
      car.kart.impact = 0;
      if (this.resets.delete(car.id)) {
        reset(car.kart, this.track);
        car.revision++;
      }
      if (simulate(car.kart, car.input, this.track, this.lobby.hz))
        car.revision++;
    }
    f.tick++;
    return f;
  }
}
