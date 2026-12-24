import { writeFileSync } from "node:fs";
// Uniform cubic B-spline, followed by arc length resampling. End conditions
// are periodic for the road, the grade and the racing line.
function loop(knots, meters, profile) {
  const dense = [],
    dist = [0];
  for (let i = 0; i < knots.length; i++)
    for (let j = 0; j < 160; j++) {
      const t = j / 160;
      const axis = (k) => {
        const [a, b, c, d] = [-1, 0, 1, 2].map(
          (n) => knots[(i + n + knots.length) % knots.length][k],
        );
        return (
          (a * (1 - t) ** 3 +
            b * (4 - 6 * t * t + 3 * t ** 3) +
            c * (1 + 3 * t + 3 * t * t - 3 * t ** 3) +
            d * t ** 3) /
          6
        );
      };
      dense.push([axis(0), axis(1)]);
    }
  dense.push(dense[0]);
  for (let i = 1; i < dense.length; i++)
    dist.push(
      dist.at(-1) +
        Math.hypot(
          dense[i][0] - dense[i - 1][0],
          dense[i][1] - dense[i - 1][1],
        ),
    );
  const total = dist.at(-1),
    scale = meters / total,
    n = meters / 4;
  let j = 1;
  const round = (v) => Math.round(v * 10000) / 10000;
  const points = Array.from({ length: n }, (_, i) => {
    const t = i / n,
      d = total * t;
    while (dist[j] < d) j++;
    const f = (d - dist[j - 1]) / (dist[j] - dist[j - 1]);
    const axis = (k) =>
      round(scale * ((1 - f) * dense[j - 1][k] + f * dense[j][k]));
    return { x: axis(0), z: axis(1), y: round(profile(t * Math.PI * 2)) };
  });
  const pose = (i) => {
    const a = points[(i + n - 1) % n],
      b = points[(i + 1) % n];
    return { ...points[i], yaw: Math.atan2(b.x - a.x, b.z - a.z) };
  };
  const gates = [];
  for (let i = 40; i < n - 30; i += 40) gates.push(pose(i));
  const yaw = points.map((_, i) => pose(i).yaw);
  const change = yaw.map(
    (a, i) => 2 * Math.abs(Math.sin((yaw[(i + 1) % n] - a) / 2)),
  );
  console.log(
    meters,
    "minimum radius",
    4 / Math.max(...change),
    "max grade",
    Math.max(
      ...points.map((p, i) => Math.abs(p.y - points[(i + 1) % n].y) / 4),
    ),
  );
  return { points, gates, finish: pose(0), grid: pose(n - 6) };
}
function build(file, meta, knots, meters, profile) {
  const data = {
    ...meta,
    laps: 1,
    trackVersion: 1,
    ...loop(knots, meters, profile),
  };
  writeFileSync("public/geo/" + file + ".json", JSON.stringify(data) + "\n");
}
// Generalized from OpenStreetMap way 28461079 (east/north offsets,
// origin at its western end). Edited for road width and sight distance.
const ridge = [
  [0, 0],
  [249, 338],
  [792, 354],
  [1108, 67],
  [994, -91],
  [1119, -243],
  [1287, -279],
  [1470, -192],
  [1466, -28],
  [1575, 107],
  [1703, 299],
  [1923, 460],
  [2187, 759],
  [2505, 910],
  [2572, 738],
  [2853, 637],
  [3040, 404],
  [3381, 151],
  [3703, -96],
  [3768, -301],
  [3817, -678],
  [4090, -921],
  [4400, -1002],
];
const ravine = [
  [4740, -1070],
  [4930, -1380],
  [4720, -1720],
  [4220, -1480],
  [3850, -1740],
  [3460, -1610],
  [3410, -1500],
  [3740, -1340],
  [3740, -1230],
  [3500, -1130],
  [3040, -1390],
  [2770, -1250],
  [2870, -1070],
  [3500, -740],
  [3520, -620],
  [3400, -560],
  [2660, -990],
  [2210, -850],
  [1970, -1030],
  [2050, -1390],
  [1700, -1610],
  [1100, -1200],
  [490, -1460],
  [40, -1200],
  [-220, -760],
  [-420, -540],
  [-400, -330],
  [-180, -300],
];
build(
  "marilaque",
  {
    trackId: "marilaque-mountain",
    name: "Marilaque Mountain Circuit",
    difficulty: "Expert",
    description: "Forest hairpins, linked slides and misty ridge climbs",
    road: 9.6,
    wall: 10.5,
    environment: "forest",
  },
  [...ridge, ...ravine],
  13440,
  (t) =>
    70 + 46 * Math.sin(t - 0.8) + 12 * Math.sin(4 * t) + 5 * Math.cos(8 * t),
);

// OpenStreetMap ways 1255471215-17 and 1341145328/27 around Claveria.
// East/north offsets from 124.89 E, 8.61 N; the western bowl is fictional.
const claveria = [
  [-4307, 30],
  [-3969, 58],
  [-3581, -100],
  [-3273, -124],
  [-2450, -17],
  [-1881, 107],
  [-1310, 170],
  [-1099, 95],
  [-1066, -15],
  [-648, 231],
  [-488, 280],
  [-202, 394],
  [95, 326],
  [361, 296],
  [458, 304],
  [483, 444],
  [1033, 582],
  [1378, 661],
  [1554, 792],
  [1921, 1474],
  [1800, 1976],
  [1912, 2293],
  [1819, 2394],
  [1860, 2605],
  [2053, 2879],
  [2093, 3093],
  [2112, 3299],
  [2207, 3449],
  [2416, 3615],
  [2513, 3871],
];
const valley = [
  [2440, 4340],
  [1980, 4760],
  [1210, 4530],
  [1080, 4160],
  [1140, 3710],
  [810, 3460],
  [830, 3060],
  [1410, 2800],
  [1480, 2620],
  [1330, 2500],
  [780, 2610],
  [270, 2160],
  [-400, 1830],
  [-1920, 1970],
  [-2650, 2610],
  [-3210, 2860],
  [-4100, 2660],
  [-4480, 2080],
  [-4400, 1310],
  [-5090, 1180],
  [-5420, 770],
  [-5250, 150],
  [-4920, 15],
];
build(
  "highland",
  {
    trackId: "route-955-highland",
    name: "Route 955 Highland Circuit",
    difficulty: "Intermediate",
    description: "Fast farm straights, rolling crests and a technical descent",
    road: 10.9,
    wall: 11.8,
    environment: "highland",
  },
  [...claveria, ...valley],
  14960,
  (t) =>
    86 -
    52 * Math.cos(t) +
    16 * Math.sin(3 * t) +
    8 * Math.cos(7 * t) +
    3 * Math.sin(11 * t),
);
