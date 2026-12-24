import { track, startLine, nearest } from "./track";
import { cfg } from "./config";
import type { Pose } from "./minimap";
type Point = Pick<Pose, "x" | "z">;
export const rules = {
  trackId: "practice-circuit",
  name: "Practice Circuit",
  trackVersion: 1,
  physicsVersion: 1,
  rulesVersion: 1,
  laps: 3,
  startingFuel: 0,
  countdownMs: 3000,
  allowPause: true,
  gateHalfWidth: cfg.wall,
  wrongWaySeconds: 1.25,
  wrongWaySpeed: 4,
  wrongWayDot: -0.55,
};
// Sample tangents at the circuit's spline knots, in order after the gantry.
export const gates: Pose[] = [
  24, 48, 72, 96, 120, 144, 168, 192, 216, 240, 264, 288, 312, 336, 0,
].map((i) => {
  const a = track[(i + track.length - 1) % track.length],
    b = track[(i + 1) % track.length];
  return { ...track[i], yaw: Math.atan2(b.x - a.x, b.z - a.z) };
});
export function crossing(
  g: Pose,
  a: Point,
  b: Point,
  width = rules.gateHalfWidth,
) {
  const dx = Math.sin(g.yaw),
    dz = Math.cos(g.yaw);
  const from = (a.x - g.x) * dx + (a.z - g.z) * dz,
    to = (b.x - g.x) * dx + (b.z - g.z) * dz;
  if (from >= 0 || to < 0) return null;
  const t = -from / (to - from);
  const lateral =
    (a.x + (b.x - a.x) * t - g.x) * dz - (a.z + (b.z - a.z) * t - g.z) * dx;
  return Math.abs(lateral) <= width ? t : null;
}
export function backwards(a: Point, b: Point, points = track) {
  const x = b.x - a.x,
    z = b.z - a.z,
    d = Math.hypot(x, z);
  if (d < rules.wrongWaySpeed * cfg.dt) return false;
  const i = nearest(b.x, b.z, points).index,
    p = points[i],
    q = points[(i + 1) % points.length];
  return (
    x * (q.x - p.x) + z * (q.z - p.z) <
    rules.wrongWayDot * d * Math.hypot(q.x - p.x, q.z - p.z)
  );
}
export const circuit = { gates, finish: startLine };
