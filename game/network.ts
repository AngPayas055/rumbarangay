import { create } from "zustand";
import type { Lobby, Player } from "../shared/lobby";
import {
  gridCar,
  simulate,
  idle,
  type Frame,
  type Control,
} from "../shared/drive";
import type { Input, Kart } from "./state";
import type { Track } from "./registry";
import { cfg } from "./config";
import { step } from "./physics";

export type Remote = { player: Player; kart: Kart; input: Input };
export const useNetwork = create(() => ({
  open: false,
  resumeCode: "",
  invitation: "",
  drive: undefined as NetworkDrive | undefined,
}));
export function closeOnline() {
  useNetwork.setState({ open: false, drive: undefined, resumeCode: "" });
}

export class NetworkDrive {
  readonly others = new Map<string, Remote>();
  readonly local: Kart;
  private predicted: Kart;
  private offset = { x: 0, z: 0, yaw: 0 };
  private pending: Control[] = [];
  private frames: Frame[] = [];
  private cursor = 0;
  private seq = 0;
  private revision = 0;
  private fraction = 0;
  private substep = 0;
  private input = idle;
  private reset = false;
  private lastFrame = 0;
  private pingAt = 0;
  private active = false;
  private loaded = false;
  connected = true;
  constructor(
    public lobby: Lobby,
    readonly id: string,
    readonly course: Track,
    private send: (
      channel: "input" | "ping" | "command",
      value: Control | number | { type: "loaded"; run: number },
    ) => void,
  ) {
    const grid = lobby.players.map((p, i) => gridCar(p, i, course));
    this.local = grid.find((c) => c.id === id)!.kart;
    this.predicted = { ...this.local };
    for (const car of grid) {
      if (car.id !== id)
        this.others.set(car.id, {
          kart: car.kart,
          input: idle,
          player: lobby.players.find((p) => p.id === car.id)!,
        });
    }
  }
  ready() {
    if (this.loaded) return;
    this.loaded = true;
    this.send("command", { type: "loaded", run: this.lobby.run });
  }
  get finished() {
    return !this.racing(this.id);
  }
  get latest() {
    return this.frames[this.frames.length - 1];
  }
  previousBest?: number;
  private watching = "";
  get target() {
    if (!this.finished) return;
    if (!this.others.has(this.watching))
      this.watching = this.others.keys().next().value ?? "";
    return this.others.get(this.watching);
  }
  cycle(direction: number) {
    const ids = [...this.others.keys()];
    if (ids.length)
      this.watching =
        ids[(ids.indexOf(this.watching) + direction + ids.length) % ids.length];
  }
  private racing(id: string) {
    return !this.lobby.race?.results.some((result) => result.id === id);
  }
  update(s: Lobby) {
    this.lobby = s;
    for (const id of this.others.keys())
      if (!this.racing(id) || !s.players.some((p) => p.id === id && p.online))
        this.others.delete(id);
  }
  interrupt() {
    this.connected = false;
    this.active = false;
    this.frames = [];
    this.pending = [];
    this.fraction = this.substep = 0;
    this.reset = false;
    this.offset = { x: 0, z: 0, yaw: 0 };
  }
  receive(frame: Frame) {
    if (frame.run !== this.lobby.run || !this.connected) return;
    const me = frame.cars.find((c) => c.id === this.id);
    const now = performance.now();
    const restart = !this.active || now - this.lastFrame > 500;
    this.lastFrame = now;
    this.active = true;
    if (restart) {
      this.frames = [];
      this.pending = [];
      if (me) this.seq = Math.max(this.seq, me.ack);
      this.cursor = frame.tick - Math.max(2, this.lobby.hz * 0.1);
      this.substep = 0;
    }
    this.frames.push(frame);
    if (this.frames.length > 32) this.frames.shift();
    if (!me || this.finished) return;
    this.pending = this.pending.filter((m) => m.seq > me.ack);
    const next = { ...me.kart };
    for (const message of this.pending)
      if (!this.substep || message.seq !== this.seq)
        simulate(next, message.input, this.course, this.lobby.hz);
    if (me.ack < this.seq)
      for (let i = 0; i < this.substep; i++)
        step(next, this.input, this.course);
    // Keep corrections out of the simulation. Ease only the displayed pose.
    const snap =
      restart ||
      me.revision !== this.revision ||
      Math.hypot(next.x - this.local.x, next.z - this.local.z) > 8;
    this.revision = me.revision;
    for (const key of ["x", "z", "yaw"] as const)
      this.offset[key] = snap ? 0 : this.local[key] - next[key];
    this.predicted = next;
  }
  private interpolate(dt: number) {
    const frames = this.frames,
      latest = frames[frames.length - 1];
    if (!latest) return;
    const hz = this.lobby.hz;
    const target = latest.tick - Math.max(2, hz * 0.1);
    if (target - this.cursor > hz * 0.4) this.cursor = target;
    this.cursor = Math.min(
      latest.tick,
      this.cursor +
        dt *
          hz *
          Math.max(0.8, Math.min(1.2, 1 + (target - this.cursor) * 0.06)),
    );
    while (frames.length > 2 && frames[1].tick <= this.cursor) frames.shift();
    const a = frames[0],
      b = frames[1] ?? a;
    const t = Math.max(
      0,
      Math.min(1, (this.cursor - a.tick) / Math.max(1, b.tick - a.tick)),
    );
    for (const end of b.cars) {
      if (end.id === this.id || !this.racing(end.id)) continue;
      const player = this.lobby.players.find(
        (p) => p.id === end.id && p.online,
      );
      if (!player) continue;
      const start = a.cars.find((c) => c.id === end.id) ?? end;
      const kart = { ...end.kart };
      if (start.revision === end.revision) {
        for (const key of [
          "x",
          "z",
          "yaw",
          "path",
          "speed",
          "steer",
          "fuel",
        ] as const)
          kart[key] = start.kart[key] + (end.kart[key] - start.kart[key]) * t;
      }
      this.others.set(end.id, { player, kart, input: end.input });
    }
  }
  advance(dt: number, input: Input, reset: boolean) {
    const now = performance.now();
    if (!this.active || !this.connected || now - this.lastFrame > 500) return;
    if (now - this.pingAt > 1000) {
      this.pingAt = now;
      this.send("ping", now);
    }
    this.interpolate(dt);
    if (this.finished || this.latest?.countdown) return;
    this.reset ||= reset;
    this.fraction += dt;
    while (this.fraction >= cfg.dt) {
      this.fraction -= cfg.dt;
      if (!this.substep) {
        this.input = input;
        const cmd = {
          run: this.lobby.run,
          seq: ++this.seq,
          input,
          reset: this.reset,
        };
        this.reset = false;
        // A stalled upstream must never create an unbounded replay queue.
        if (this.pending.length >= this.lobby.hz) this.pending.shift();
        this.pending.push(cmd);
        this.send("input", cmd);
      }
      step(this.predicted, this.input, this.course);
      this.substep = (this.substep + 1) % (120 / this.lobby.hz);
    }
    Object.assign(this.local, this.predicted);
    this.predicted.impact = 0;
    for (const key of ["x", "z", "yaw"] as const) {
      // Avoid feeding timing noise into the chase camera on straightaways.
      const speed =
        key === "yaw" ? 1.5 : Math.max(5, Math.abs(this.offset[key]) * 4);
      const correction = this.offset[key] * (1 - Math.exp(-dt * 12));
      this.offset[key] -= Math.max(
        -dt * speed,
        Math.min(dt * speed, correction),
      );
      this.local[key] += this.offset[key];
    }
  }
}
