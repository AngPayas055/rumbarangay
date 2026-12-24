import { cfg as c } from "./config";
import { nearest, track } from "./track";
import type { Kart } from "./state";
export function reset(k: Kart) {
  const i = nearest(k.x, k.z).index,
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
export function collide(k: Kart) {
  const n = nearest(k.x, k.z),
    depth = n.distance - c.wall + c.radius;
  if (depth >= -0.02) {
    k.stuck += c.dt;
    if (depth > 0) {
      k.x -= depth * n.x;
      k.z -= depth * n.z;
      const dot = Math.sin(k.path) * n.x + Math.cos(k.path) * n.z;
      if (dot * k.speed > 0) k.speed *= 1 - c.bounce * Math.abs(dot);
    }
    if (k.stuck > c.recovery) {
      reset(k);
      return true;
    }
  } else k.stuck = 0;
}
