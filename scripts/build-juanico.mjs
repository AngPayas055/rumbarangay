import fs from "node:fs";
const { ways, license } = JSON.parse(fs.readFileSync("public/geo/osm.json"));
const settings = {
  origin: [124.97, 11.303],
  scale: 0.272,
  height: 12,
  wall: 9.5,
  turnRadius: 22,
  spacing: 4,
};
const {
  origin: [lon, lat],
  scale,
  height,
  wall,
  turnRadius,
  spacing,
} = settings;
const project = ([x, y]) => ({
  x: (x - lon) * 111320 * Math.cos((lat * Math.PI) / 180) * scale,
  z: (y - lat) * 110574 * scale,
});
const line = (...ids) =>
  ids.flatMap((id) => {
    const pts = ways[Math.abs(id)].coordinates.map(project);
    return id < 0 ? pts.reverse() : pts;
  });
const mean = (ps) => ({
  x: ps.reduce((n, p) => n + p.x, 0) / ps.length,
  z: ps.reduce((n, p) => n + p.z, 0) / ps.length,
});
const leyte = mean(line(1409951182, 1557301195, 1557301197));
const samar = mean([
  ...line(173114207).slice(0, 5),
  ...line(259873650),
  ...line(-1125773124).slice(0, 12),
]);
const approach = [leyte, ...line(-1557301194, -653676345, -769916311)];
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const length = (ps) =>
  ps.slice(1).reduce((s, p, i) => s + distance(p, ps[i]), 0);
const eased = [leyte, ...approach.filter((p) => distance(leyte, p) > 48)];
const begin = length(eased),
  bridge = length(line(311105374)),
  end = begin + bridge;
const raw = [...eased, ...line(311105374, 769916312), samar].filter(
  (p, i, a) => !i || distance(a[i - 1], p) > 0.001,
);
const total = length(raw);
function at(d) {
  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1],
      b = raw[i],
      l = distance(a, b);
    if (d <= l || i === raw.length - 1)
      return { x: a.x + ((b.x - a.x) * d) / l, z: a.z + ((b.z - a.z) * d) / l };
    d -= l;
  }
}
const n = Math.ceil(total / spacing);
const smooth = (x) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
const axis = Array.from({ length: n + 1 }, (_, i) => {
  const d = (total * i) / n;
  const center = mean(
    Array.from({ length: 19 }, (_, j) => at(d + 2 * (j - 9))),
  );
  return {
    ...center,
    d,
    y: height * smooth((d - begin + 40) / 150) * smooth((end + 38 - d) / 150),
    offset:
      wall +
      0.5 +
      (turnRadius - wall - 0.5) * smooth(1 - Math.min(d, total - d) / 62),
  };
});
const yaw = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const shift = (p, a, r) => ({
  x: p.x + r * Math.cos(a),
  z: p.z - r * Math.sin(a),
  y: p.y,
});
const spine = axis.map((p, i) => ({
  ...p,
  yaw: yaw(axis[Math.max(0, i - 1)], axis[Math.min(n, i + 1)]),
}));
const out = spine.map((p) => shift(p, p.yaw, p.offset));
const back = spine.map((p) => shift(p, p.yaw, -p.offset)).reverse();
// Island roads use rounded control polygons. Keep both ends tangent to the
// surveyed approaches and resample by distance for consistent steering.
function island(start, finish, heading, controls, hills) {
  const knots = [
    start,
    sidePoint(start, 105),
    ...controls.map(([x, z]) => ({ x, z })),
    sidePoint(finish, 105),
    finish,
  ];
  function sidePoint(p, d) {
    return { x: p.x + d * Math.sin(heading), z: p.z + d * Math.cos(heading) };
  }
  const mix = (a, b, t) => ({
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
  });
  const path = [start];
  for (let i = 1; i < knots.length - 1; i++) {
    const a = knots[i - 1],
      b = knots[i],
      c = knots[i + 1];
    const trim = Math.min(180, 0.46 * distance(a, b), 0.46 * distance(b, c));
    const from = mix(b, a, trim / distance(a, b)),
      to = mix(b, c, trim / distance(b, c));
    for (let j = 0; j <= 100; j++) {
      const t = j / 100;
      path.push(mix(mix(from, b, t), mix(b, to, t), t));
    }
  }
  path.push(finish);
  const len = length(path),
    count = Math.ceil(len / spacing);
  let index = 0,
    base = 0;
  return Array.from({ length: count - 1 }, (_, i) => {
    const d = ((i + 1) * len) / count;
    while (base + distance(path[index], path[index + 1]) < d) {
      base += distance(path[index], path[index + 1]);
      index++;
    }
    const a = path[index],
      b = path[index + 1];
    const y = hills.reduce(
      (sum, [center, width, rise]) =>
        sum + rise * smooth(1 - Math.abs(d / len - center) / width),
      0,
    );
    return { ...mix(a, b, (d - base) / distance(a, b)), y };
  });
}
const samarRoad = island(
  out[n],
  back[0],
  spine[n].yaw,
  [
    [520, 390],
    [780, 120],
    [720, -120],
    [445, -210],
    [510, -390],
    [1080, -480],
    [1320, -210],
    [1160, 40],
    [1430, 320],
    [1610, 280],
    [1720, 670],
    [1450, 890],
    [1210, 810],
    [900, 1040],
    [500, 960],
    [355, 745],
    [220, 590],
  ],
  [
    [0.16, 0.13, 14],
    [0.48, 0.17, 22],
    [0.86, 0.11, 16],
  ],
);
const leyteRoad = island(
  back[n],
  out[0],
  spine[0].yaw + Math.PI,
  [
    [-640, -180],
    [-420, 40],
    [-350, 315],
    [-590, 650],
    [-910, 715],
    [-1250, 540],
    [-1510, 740],
    [-1660, 540],
    [-1700, 90],
    [-1510, 40],
    [-1390, 205],
    [-1180, 110],
    [-1190, -200],
    [-1500, -450],
    [-1420, -770],
    [-710, -770],
    [-600, -590],
  ],
  [
    [0.14, 0.12, 17],
    [0.4, 0.15, 24],
    [0.67, 0.1, 12],
  ],
);
const mid = out.length + samarRoad.length;
const points = [...out, ...samarRoad, ...back, ...leyteRoad];
const pose = (i) => ({
  ...points[i],
  yaw: yaw(
    points[(i + points.length - 1) % points.length],
    points[(i + 1) % points.length],
  ),
});
const idx = (d) => Math.round((d * n) / total);
const b = idx(begin),
  e = idx(end);
// Put the grid on the long Leyte straight, leaving room to accelerate.
const finishIndex = points.findIndex(
  (p, i) => i > mid + n && p.x > -1190 && p.z < -769,
);
if (finishIndex < 5) throw Error("Missing Leyte grid");
const lap = length([...points, points[0]]);
const gates = [];
let traveled = 0;
const sectors = Math.ceil(lap / 145);
for (let j = 1; j < points.length; j++) {
  const i = (finishIndex + j) % points.length;
  traveled += distance(
    points[(i + points.length - 1) % points.length],
    points[i],
  );
  if (traveled >= (lap * (gates.length + 1)) / sectors) gates.push(pose(i));
}
const west = line(126308583, 1560435071, 1560426002, 1560421448, 1551959339);
const east = line(
  906016746,
  1569465228,
  1569465238,
  1569465229,
  1569465237,
  1191514447,
  906016744,
  61015155,
);
const land = [
  [...west, { x: -2600, z: west.at(-1).z }, { x: -2600, z: west[0].z }],
  [...east, { x: 2600, z: east.at(-1).z }, { x: 2600, z: east[0].z }],
  ...[68954124, 68954125, 68954129, 68954208].map((id) => line(id)),
];
const data = {
  license,
  // Location only. Buildings and signs are original scenery.
  hospital: mean(line(245231992).slice(0, -1)),
  settings,
  land,
  spine,
  begin,
  end,
  points,
  gates,
  grid: pose(finishIndex - 5),
  finish: pose(finishIndex),
  mid,
  bridgeLength: length(spine.slice(b, e + 1)),
  length: length([...points, points[0]]),
};
fs.writeFileSync(
  "public/geo/juanico.json",
  JSON.stringify(data, (_, v) => (typeof v === "number" ? +v.toFixed(6) : v)),
);
console.log({
  begin,
  end,
  total,
  bridge,
  generated: data.bridgeLength,
  lap: data.length,
  n,
  mid,
  b,
  e,
});
