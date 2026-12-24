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
export function nearest(
  x: number,
  z: number,
  points: readonly { x: number; z: number; y?: number }[] = track,
) {
  let y = 0,
    slope = 0;
  let best = Infinity,
    nx = 0,
    nz = 0,
    index = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length],
      u = b.x - a.x,
      v = b.z - a.z;
    const t = Math.min(
      1,
      Math.max(0, ((x - a.x) * u + (z - a.z) * v) / (u * u + v)),
    );
    const dx = x - a.x - u * t,
      dz = z - a.z - v * t,
      q = dx * dx + dz * dz;
    if (q < best) {
      best = q;
      const dy = (b.y ?? 0) - (a.y ?? 0);
      y = (a.y ?? 0) + t * dy;
      slope = dy / Math.sqrt(u * u + v * v);
      nx = dx;
      nz = dz;
      index = i;
    }
  }
  const distance = Math.sqrt(best);
  return {
    y,
    slope,
    distance,
    x: nx / (distance || 1),
    z: nz / (distance || 1),
    index,
  };
}

export const startLine = { x: 0, z: -37, yaw: 0 };
