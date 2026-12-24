import { practice } from "./registry";
import { backwards, crossing, rules } from "./gates";
import { cfg } from "./config";
import { spawn, type Kart } from "./state";
type Phase =
  | "loading"
  | "selection"
  | "ready"
  | "countdown"
  | "racing"
  | "paused"
  | "finished";
export type Mode = "practice" | "trial" | "quick";
export class Race {
  constructor(public course = practice) {}
  phase: Phase = "loading";
  mode: Mode | null = null;
  private resumePhase: Phase = "ready";
  private origin = 0;
  private stopped = 0;
  elapsed = 0;
  remaining = 0;
  laps: number[] = [];
  next = 0;
  wrong = 0;
  notice = "";
  until = 0;
  get active() {
    return this.phase === "countdown" || this.phase === "racing";
  }
  get lapStart() {
    return this.laps.reduce((sum, n) => sum + n, 0);
  }
  loaded() {
    if (this.phase === "loading") this.phase = "selection";
  }
  select(mode: Mode | null, k: Kart, now: number) {
    if (!["selection", "paused", "finished"].includes(this.phase)) return false;
    Object.assign(this, new Race(this.course));
    Object.assign(k, spawn(), this.course.grid, { path: this.course.grid.yaw });
    this.mode = mode;
    if (!mode) {
      this.phase = "selection";
      return true;
    }
    this.phase = "ready";
    if (mode !== "practice") k.fuel = rules.startingFuel;
    this.remaining = mode !== "practice" ? rules.countdownMs : 0;
    this.origin = now + this.remaining;
    return true;
  }
  prepare(now: number) {
    if (this.phase === "ready") this.origin = now + this.remaining;
    else if (this.phase === "paused" && this.resumePhase === "ready")
      this.origin = this.stopped + this.remaining;
  }
  pause(value: boolean, now: number) {
    if (
      value &&
      (this.active || this.phase === "ready") &&
      (rules.allowPause || this.mode === "practice")
    ) {
      this.resumePhase = this.phase;
      this.phase = "paused";
      this.stopped = now;
    } else if (!value && this.phase === "paused") {
      this.origin += now - this.stopped;
      this.phase = this.resumePhase;
    }
  }
  // Monotonic time is independent of the engine's capped physics catch-up.
  advance(now: number) {
    if (this.phase === "ready")
      this.phase = this.remaining ? "countdown" : "racing";
    if (!this.active) return 0;
    const prior = this.elapsed;
    this.remaining = Math.max(0, this.origin - now);
    if (this.remaining === 0) this.phase = "racing";
    this.elapsed = Math.max(prior, now - this.origin);
    return (this.elapsed - prior) / 1000;
  }
  recover(k: Kart) {
    if (this.phase !== "racing" || this.mode === "practice") return;
    const safe = this.next
      ? this.course.recovery[this.next - 1]
      : this.laps.length
        ? this.course.finish
        : this.course.grid;
    const fuel = k.fuel;
    Object.assign(k, spawn(), {
      x: safe.x,
      z: safe.z,
      yaw: safe.yaw,
      path: safe.yaw,
      fuel,
    });
    this.wrong = 0;
    this.notice = "Recovered. Time continues.";
    this.until = this.elapsed + 1700;
  }
  move(a: Pick<Kart, "x" | "z">, k: Kart, endMs: number) {
    if (this.mode === "practice" || this.phase !== "racing") return;
    this.wrong =
      !k.stuck && backwards(a, k, this.course.points) ? this.wrong + cfg.dt : 0;
    const gate = this.course.gates[this.next];
    if (gate) {
      if (crossing(gate, a, k, this.course.wall) !== null) this.next++;
      else if (
        this.next > 0 &&
        crossing(this.course.finish, a, k, this.course.wall) !== null
      ) {
        this.notice = "Missed gate. Reset to recover.";
        this.until = this.elapsed + 3500;
      }
      return;
    }
    const fraction = crossing(this.course.finish, a, k, this.course.wall);
    if (fraction === null) return;
    const stamp = Math.round(endMs - (1 - fraction) * cfg.dt * 1000);
    if (stamp <= this.lapStart) return;
    this.laps = [...this.laps, stamp - this.lapStart];
    this.next = 0;
    if (this.laps.length === this.course.laps) {
      this.elapsed = stamp;
      this.phase = "finished";
    }
  }
}
export function time(ms: number) {
  if (!Number.isFinite(ms)) return "--:--.---";
  const n = Math.max(0, Math.floor(ms));
  return (
    [Math.floor(n / 60000), Math.floor(n / 1000) % 60]
      .map((v) => String(v).padStart(2, "0"))
      .join(":") +
    "." +
    String(n % 1000).padStart(3, "0")
  );
}
