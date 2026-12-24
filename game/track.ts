const nodes = [
  [0, -90],
  [0, 90],
  [12, 157],
  [85, 180],
  [146, 135],
  [90, 64],
  [145, 0],
  [204, 48],
  [207, 150],
  [264, 150],
  [266, -90],
  [183, -166],
  [116, -106],
  [52, -170],
  [0, -148],
];
export const track = nodes.flatMap((_, i) =>
  Array.from({ length: 24 }, (_, j) => {
    const t = j / 24;
    function axis(k: number) {
      const [a, b, c, d] = [-1, 0, 1, 2].map(
        (m) => nodes[(i + m + nodes.length) % nodes.length][k],
      );
      return (
        b +
        0.5 *
          t *
          (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
      );
    }
    return { x: axis(0), z: axis(1) };
  }),
);
type Road = readonly { x: number; z: number; y?: number }[];
const grids = new WeakMap<Road, Map<number, number[]>>();
const cell = 32;
function nearby(points: Road, x: number, z: number) {
  if (points.length < 500) return;
  const grid = grids.get(points) ?? new Map<number, number[]>();
  if (!grids.has(points)) {
    grids.set(points, grid);
    // Include a cell of padding so every segment within 32 m is considered.
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length];
      for (
        let u = Math.floor(Math.min(a.x, b.x) / cell) - 1;
        u <= Math.floor(Math.max(a.x, b.x) / cell) + 1;
        u++
      )
        for (
          let v = Math.floor(Math.min(a.z, b.z) / cell) - 1;
          v <= Math.floor(Math.max(a.z, b.z) / cell) + 1;
          v++
        ) {
          const key = u * 65536 + v;
          const list = grid.get(key);
          if (list) list.push(i);
          else grid.set(key, [i]);
        }
    });
  }
  return grid.get(Math.floor(x / cell) * 65536 + Math.floor(z / cell));
}
export function nearest(x: number, z: number, points: Road = track) {
  return project(x, z, points, nearby(points, x, z));
}
function project(
  x: number,
  z: number,
  points: Road,
  candidates?: number[],
): {
  distance: number;
  x: number;
  z: number;
  y: number;
  slope: number;
  index: number;
  fraction: number;
} {
  let y = 0,
    fraction = 0;
  let best = Infinity,
    nx = 0,
    nz = 0,
    index = 0;
  for (let j = 0; j < (candidates?.length ?? points.length); j++) {
    const i = candidates?.[j] ?? j;
    const a = points[i],
      b = points[(i + 1) % points.length],
      u = b.x - a.x,
      v = b.z - a.z;
    const lengthSquared = u * u + v * v;
    if (!lengthSquared) continue;
    const t = Math.min(
      1,
      Math.max(0, ((x - a.x) * u + (z - a.z) * v) / lengthSquared),
    );
    const dx = x - a.x - u * t,
      dz = z - a.z - v * t,
      q = dx * dx + dz * dz;
    if (q < best) {
      best = q;
      const dy = (b.y ?? 0) - (a.y ?? 0);
      y = (a.y ?? 0) + t * dy;
      fraction = t;
      nx = dx;
      nz = dz;
      index = i;
    }
  }
  if (candidates && best > cell * cell) return project(x, z, points);
  const distance = Math.sqrt(best);
  // Match the road mesh for height, but blend vertex grades for continuous pitch.
  function grade(i: number) {
    const a = points[(i + points.length - 1) % points.length],
      b = points[(i + 1) % points.length];
    const rise = (b.y ?? 0) - (a.y ?? 0);
    return rise ? rise / (Math.hypot(b.x - a.x, b.z - a.z) || 1) : 0;
  }
  const slope =
    points[index]?.y == null
      ? 0
      : grade(index) * (1 - fraction) + grade(index + 1) * fraction;
  return {
    y,
    slope,
    fraction,
    distance,
    x: nx / (distance || 1),
    z: nz / (distance || 1),
    index,
  };
}

export const startLine = { x: 0, z: -37, yaw: 0 };
