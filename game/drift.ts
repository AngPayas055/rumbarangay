import { cfg as c, clamp, approach } from "./config";
import type { Kart } from "./state";
export function drift(k: Kart, held: boolean, road: boolean) {
  const angle = k.yaw - k.path,
    a = Math.abs(angle);
  k.slide = held && road && k.speed >= c.minSlide;
  k.grip = approach(k.grip, k.slide ? c.slideGrip : c.grip, c.gripRate * c.dt);
  k.chain = Math.max(0, k.chain - c.dt);
  k.quality = 0;
  if (!k.slide) {
    k.time = k.side = k.gap = 0;
    return;
  }
  if (!k.time) k.entry = k.speed;
  k.time += c.dt;
  if (a < c.minAngle) {
    k.gap += c.dt;
    if (k.gap > c.chainWindow) k.side = k.time = 0;
    return;
  }
  const sign = Math.sign(angle);
  const smooth =
    k.side &&
    sign !== k.side &&
    k.gap < c.chainWindow &&
    k.time > c.warmup &&
    k.speed > 0.85 * k.entry;
  if (smooth) {
    k.chain = c.chainWindow;
    k.entry = k.speed;
  }
  k.side = sign;
  k.gap = 0;
  k.quality =
    clamp((a - c.minAngle) / (c.ideal - c.minAngle)) *
    clamp((c.over - a) / (c.over - c.ideal)) *
    clamp(k.speed / k.entry) *
    (1 - 0.35 * Math.max(0, k.steer * sign));
  return !!smooth;
}
