import { practice } from "./registry";
import { cfg as c } from "./config";
import { nearest } from "./track";
import type { Kart } from "./state";
export function reset(k: Kart, course = practice) {
  const track = course.points;
  const i = nearest(k.x, k.z, track).index,
    p = track[i],
    b = track[(i + 1) % track.length];
  const yaw = Math.atan2(b.x - p.x, b.z - p.z);
  Object.assign(k, p, {
    yaw,
    path: yaw,
    speed: 0,
    stuck: 0,
    steer: 0,
    grip: c.grip,
    time: 0,
    side: 0,
    slide: false,
    boost: false,
    chain: 0,
    quality: 0,
  });
}
export function collide(k: Kart, course = practice, autoReset = true) {
  const track = course.points;
  const n = nearest(k.x, k.z, track),
    depth = n.distance - course.wall + c.radius;
  if (depth >= -0.02) {
    k.stuck += c.dt;
    if (depth > 0) {
      k.x -= depth * n.x;
      k.z -= depth * n.z;
      const dot = Math.sin(k.path) * n.x + Math.cos(k.path) * n.z;
      k.impact = Math.max(k.impact, dot * k.speed);
      if (dot * k.speed > 0) k.speed *= 1 - c.bounce * Math.abs(dot);
    }
    if (autoReset && k.stuck > c.recovery) {
      reset(k, course);
      return true;
    }
  } else k.stuck = 0;
}
