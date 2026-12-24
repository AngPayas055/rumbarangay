import { roster } from "./roster";
import { practice } from "./registry";
import type { Kart, Input } from "./state";
import { cfg as c, approach, clamp } from "./config";
import { nearest } from "./track";
import { collide } from "./collision";
import { drift } from "./drift";
import { nitro, regenerate } from "./nitro";
export function step(k: Kart, i: Input, course = practice, autoReset = true) {
  const stats = roster[k.model].stats;
  const dt = c.dt,
    road = nearest(k.x, k.z, course.points).distance < course.road;
  k.steer = approach(k.steer, i.turn, dt * c.steerRate * stats.steer);
  drift(k, i.drift, road);
  nitro(k, i.nitro && !i.brake);
  const max = road ? (k.boost ? c.boostMax : c.max * stats.speed) : c.grass;
  // Boost supplies forward thrust even when a thumb moves from gas to nitro.
  const target = i.brake ? -c.reverse : i.gas || k.boost ? max : 0;
  const accel =
    k.speed * target < 0
      ? c.brake * stats.brake
      : k.speed > max
        ? road
          ? c.drag
          : c.grassDrag
        : !target
          ? c.drag
          : k.boost
            ? c.accel * stats.accel * c.boostMultiplier
            : c.accel * stats.accel;
  k.speed = approach(k.speed, target, dt * accel);
  const rate = k.slide
    ? c.slideYaw
    : c.yaw + (c.highYaw - c.yaw) * clamp(Math.abs(k.speed) / c.max);
  k.yaw +=
    dt *
    k.steer *
    rate *
    (k.slide ? 1 : Math.sqrt(stats.steer)) *
    clamp(k.speed / 7, -1, 1);
  const slip = k.yaw - k.path;
  // Counter-steering redirects momentum before the chassis fully aligns.
  const correction =
    k.slide && slip * k.steer < 0 ? c.counter * stats.drift * k.steer : 0;
  k.path += correction * dt + slip * (1 - Math.exp(-dt * k.grip));
  k.speed = approach(
    k.speed,
    0,
    ((dt * c.loss) / (k.slide ? stats.drift : 1)) *
      Math.max(0, Math.abs(slip) - c.ideal),
  );
  const x = k.x,
    z = k.z,
    dx = Math.sin(k.path),
    dz = Math.cos(k.path);
  k.x += dx * dt * k.speed;
  k.z += dz * dt * k.speed;
  if (collide(k, course, autoReset)) return true;
  regenerate(k, (k.x - x) * dx + (k.z - z) * dz);
}
