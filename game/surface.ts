import { nearest } from "./track";
type Point = { x: number; z: number; y?: number };
export function roadFrames(points: Point[], wall: number) {
  return points.map((p, i) => {
    const a = points[(i + points.length - 1) % points.length],
      b = points[(i + 1) % points.length];
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    const grade = (b.y! - a.y!) / Math.hypot(b.x - a.x, b.z - a.z);
    const norm = Math.hypot(grade, 1);
    const edge = (r: number) => ({ x: p.x + cos * r, z: p.z - sin * r });
    return {
      x: p.x,
      z: p.z,
      y: p.y!,
      sin,
      cos,
      yaw,
      grade,
      left: edge(-wall),
      right: edge(wall),
      normal: [(-sin * grade) / norm, 1 / norm, (-cos * grade) / norm],
    };
  });
}
type Frame = ReturnType<typeof roadFrames>[number];
// The two base vertices share a height. The signed distance ratio to their
// line gives the third vertex's barycentric weight.
function weight(p: Point, a: Point, b: Point, c: Point) {
  const x = b.x - a.x,
    z = b.z - a.z;
  return (
    (x * (p.z - a.z) - z * (p.x - a.x)) / (x * (c.z - a.z) - z * (c.x - a.x))
  );
}
function fraction(p: Point, a: Frame, b: Frame) {
  const side = (p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x);
  const l = side < 0 ? a.left : a,
    r = side < 0 ? a : a.right;
  const u = side < 0 ? b.left : b,
    v = side < 0 ? b : b.right;
  // Same diagonal as the corresponding half of the road strip.
  return weight(p, l, v, u) >= 0 ? 1 - weight(p, u, v, l) : weight(p, l, r, v);
}
export function ground(p: Point, track: { points: Point[]; frames?: Frame[] }) {
  const { points, frames } = track,
    n = points.length;
  const road = nearest(p.x, p.z, points);
  let i = road.index;
  if (!frames) {
    const a = points[i],
      b = points[(i + 1) % n];
    return { ...road, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
  }
  // A closest vertex may project to either adjacent segment on a bend.
  let t = fraction(p, frames[i], frames[(i + 1) % n]);
  if (t < 0 || t > 1) {
    i = (i + (t < 0 ? n - 1 : 1)) % n;
    t = Math.min(1, Math.max(0, fraction(p, frames[i], frames[(i + 1) % n])));
  }
  const a = frames[i],
    b = frames[(i + 1) % n];
  return {
    ...road,
    y: a.y + (b.y - a.y) * t,
    slope: a.grade + (b.grade - a.grade) * t,
    yaw: Math.atan2(a.sin + (b.sin - a.sin) * t, a.cos + (b.cos - a.cos) * t),
  };
}
