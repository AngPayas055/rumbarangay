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
const bend = (p, start) =>
  Array.from({ length: 23 }, (_, i) =>
    shift(p, p.yaw + start - (Math.PI * (i + 1)) / 24, turnRadius),
  );
const points = [
  ...out,
  ...bend(spine[n], 0),
  ...back,
  ...bend(spine[0], Math.PI),
];
const pose = (i) => ({
  ...points[i],
  yaw: yaw(
    points[(i + points.length - 1) % points.length],
    points[(i + 1) % points.length],
  ),
});
const idx = (d) => Math.round((d * n) / total);
const mid = n + 24;
const b = idx(begin),
  e = idx(end);
const gates = [
  b,
  b + 24,
  idx(begin + bridge * 0.57),
  e - 12,
  n,
  n + 12,
  mid,
  mid + n - e + 22,
  mid + n - idx(begin + bridge * 0.52),
  mid + n - b,
  mid + n - 12,
  mid + n + 12,
  0,
].map(pose);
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
  [...west, { x: -1200, z: west.at(-1).z }, { x: -1200, z: west[0].z }],
  [...east, { x: 1200, z: east.at(-1).z }, { x: 1200, z: east[0].z }],
  ...[68954124, 68954125, 68954129, 68954208].map((id) => line(id)),
];
const data = {
  license,
  // Location only. Buildings and signs are original scenery.
  hospital: mean(line(245231992).slice(0,-1)),
  settings,
  land,
  spine,
  begin,
  end,
  points,
  gates,
  grid: {
    ...pose(idx(begin - 55)),
    yaw: yaw(points[idx(begin - 55)], points[idx(begin + 196)]),
  },
  finish: pose(idx(begin - 35)),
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
