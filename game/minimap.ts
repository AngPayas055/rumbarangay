type Point = { x: number; z: number };
export type Pose = Point & { yaw: number };
export type Course = {
  points: readonly Point[];
  closed: boolean;
  start?: Pose;
  finish?: Pose;
  checkpoints?: readonly Point[];
};
export function projectCourse({ points, closed }: Course) {
  let left = Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = Infinity;
  for (const { x, z } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.max(top, z);
    bottom = Math.min(bottom, z);
  }
  if (!points.length) throw Error("Missing track centerline");
  // Square 200-unit viewBox. Reserve space for the arrow beyond the road.
  const scale = 162 / (Math.max(right - left, top - bottom) || 1);
  const cx = (left + right) / 2,
    cz = (top + bottom) / 2;
  function project({ x, z }: Point) {
    return { x: 100 + (x - cx) * scale, y: 100 - (z - cz) * scale };
  }
  function transform(p: Pose) {
    const { x, y } = project(p);
    return (
      "translate(" + x + " " + y + ") rotate(" + (p.yaw * 180) / Math.PI + ")"
    );
  }
  const path =
    points
      .map((p, i) => {
        const { x, y } = project(p);
        return (i ? "L" : "M") + x + " " + y;
      })
      .join("") + (closed ? "Z" : "");
  // A chevron on the longest sampled segment follows centerline order.
  let longest = 0,
    direction: Pose | undefined;
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    const dx = b.x - a.x,
      dz = b.z - a.z,
      len = Math.hypot(dx, dz);
    if (len > longest) {
      longest = len;
      direction = {
        x: (a.x + b.x) / 2,
        z: (a.z + b.z) / 2,
        yaw: Math.atan2(dx, dz),
      };
    }
  }
  return { project, transform, path, direction };
}
