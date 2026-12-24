import { hospital } from "./hospital";
import { districts } from "./districts";
import { sea } from "./district-art";
import earcut from "earcut";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/instancedMesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { Part } from "./art";

import type { StraitData } from "./registry";

type Point = { x: number; z: number };
type XYZ = Point & { y: number };
type Frame = XYZ & { yaw: number };
function side(p: Frame, r: number, h = 0, along = 0) {
  return new Vector3(
    p.x + r * Math.cos(p.yaw) + along * Math.sin(p.yaw),
    p.y + h,
    p.z - r * Math.sin(p.yaw) + along * Math.cos(p.yaw),
  );
}
export function strait(scene: Scene, make: Part, geo: StraitData) {
  const {
    points,
    spine,
    begin,
    end,
    mid,
    settings: { wall },
  } = geo;
  const asphalt = "414d60",
    steel = "16876c",
    cream = "fff5da",
    gold = "ffb51a";
  const route = points.map((p, i) => {
    const a = points[(i + points.length - 1) % points.length],
      b = points[(i + 1) % points.length];
    return { ...p, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
  });
  // Batch contiguous sections by material so the frustum can discard distant spans.
  const groups = new Map<string, { positions: number[]; indices: number[] }>();
  function quad(color: string, a: XYZ, b: XYZ, c: XYZ, d: XYZ) {
    const key =
      color + ":" + Math.floor(a.x / 320) + ":" + Math.floor(a.z / 320);
    let g = groups.get(key);
    if (!g) {
      g = { positions: [], indices: [] };
      groups.set(key, g);
    }
    const n = g.positions.length / 3;
    for (const v of [a, b, c, d]) g.positions.push(v.x, v.y, v.z);
    g.indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  function surface(
    name: string,
    color: string,
    positions: number[],
    indices: number[],
  ) {
    const m = new Mesh(name, scene),
      data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.normals = positions.map((_, i) => (i % 3 === 1 ? 1 : 0));
    data.applyToMesh(m);
    const sample = make(color, 1, 1, 1, 0, 0, 0);
    m.material = sample.material;
    m.material!.backFaceCulling = false;
    sample.dispose();
    m.freezeWorldMatrix();
  }
  sea(scene);
  for (const [i, ring] of geo.land.entries()) {
    surface(
      "shore",
      i < 2 ? "80c75b" : "58b664",
      ring.flatMap((p) => [p.x, -0.07, p.z]),
      earcut(ring.flatMap((p) => [p.x, p.z])),
    );
    ring.forEach((p, j) => {
      const q = ring[(j + 1) % ring.length];
      quad(
        "deb778",
        { ...p, y: -0.07 },
        { ...q, y: -0.07 },
        { ...q, y: -3.3 },
        { ...p, y: -3.3 },
      );
    });
  }
  // One spine, one full-width slab, no seam under the median.
  for (let i = 0; i < spine.length - 1; i++) {
    const a = spine[i],
      b = spine[i + 1],
      ra = a.offset + wall + 0.35,
      rb = b.offset + wall + 0.35;
    quad(asphalt, side(a, -ra), side(b, -rb), side(b, rb), side(a, ra));
    for (const s of [-1, 1])
      quad(
        "445969",
        side(a, s * ra),
        side(b, s * rb),
        side(b, s * rb, -1.4),
        side(a, s * ra, -1.4),
      );
  }
  route.forEach((p, i) => {
    const q = route[(i + 1) % route.length];
    const island =
      (i >= spine.length - 1 && i < mid) || i >= mid + spine.length - 1;
    function band(color: string, r: number, w: number, h: number) {
      quad(
        color,
        side(p, r - w / 2, h),
        side(q, r - w / 2, h),
        side(q, r + w / 2, h),
        side(p, r + w / 2, h),
      );
    }
    if (island) {
      band(asphalt, 0, 2 * wall + 0.6, 0);
      // Grassy slopes carry the raised rural roads down to ground level.
      for (const sign of [-1, 1]) {
        const foot = (v: Frame) =>
          side(v, sign * (wall + 2 + v.y * 0.6), -v.y - 0.12);
        quad(
          "66af53",
          side(p, sign * (wall + 0.3)),
          side(q, sign * (wall + 0.3)),
          foot(q),
          foot(p),
        );
      }
    }
    if ([0, mid, spine.length - 1, mid + spine.length - 1].includes(i)) {
      const edge =
        spine[i === 0 || i === mid + spine.length - 1 ? 0 : spine.length - 1];
      const end = { ...p, yaw: edge.yaw + (i >= mid ? Math.PI : 0) };
      for (const s of [-1, 1])
        quad(
          asphalt,
          side(p, 0),
          side(p, s * (wall + 0.3)),
          side(end, s * (wall + 0.3)),
          side(end, 0),
        );
    }
    if (i % 3 === 0) band(cream, 0, 0.22, 0.035);
    for (const s of [-1, 1]) {
      const r = s * wall;
      band(s < 0 ? gold : cream, s * (wall - 1.25), 0.2, 0.04);
      band(
        island ? (i % 2 ? "ef523b" : cream) : "6d7788",
        s * (wall - 0.54),
        1,
        0.024,
      );
      const color =
        s < 0 ? (i % 4 < 2 ? gold : "23344b") : i % 4 < 2 ? "e4edf0" : "168586";
      for (const edge of [r - 0.28, r + 0.28])
        quad(
          color,
          side(p, edge),
          side(q, edge),
          side(q, edge, 1),
          side(p, edge, 1),
        );
      band(cream, r, 0.56, 1);
      if (s > 0 && !island) {
        quad(
          steel,
          side(p, r, 1.35),
          side(q, r, 1.35),
          side(q, r, 1.52),
          side(p, r, 1.52),
        );
        quad(
          steel,
          side(p, r, 1),
          side(p, r, 1.5),
          side(p, r, 1.5, 0.22),
          side(p, r, 1, 0.22),
        );
      }
    }
  });
  // Painted crossing bars follow the level road and have no collision bodies.
  for (let i = mid + spine.length + 40; i < route.length; i += 49) {
    const p = route[i];
    if (p.y > 0 || route[i - 1].y > 0 || route[(i + 1) % route.length].y > 0)
      continue;
    for (let j = -7; j <= 7; j++) {
      const r = j * 1.05;
      quad(
        cream,
        side(p, r - 0.34, 0.055, -1.7),
        side(p, r - 0.34, 0.055, 1.7),
        side(p, r + 0.34, 0.055, 1.7),
        side(p, r + 0.34, 0.055, -1.7),
      );
    }
  }
  const parts = new Map<string, Mesh[]>();
  function box(
    color: string,
    w: number,
    h: number,
    d: number,
    v: XYZ,
    yaw = 0,
  ) {
    const m = make(color, w, h, d, v.x, v.y, v.z);
    m.rotation.y = yaw;
    if (!parts.has(color)) parts.set(color, []);
    parts.get(color)!.push(m);
    return m;
  }
  function beam(a: Vector3, b: Vector3, width: number, color = steel) {
    const delta = b.subtract(a);
    const m = box(
      color,
      width,
      width,
      delta.length() + 0.12,
      Vector3.Center(a, b),
    );
    m.lookAt(b);
  }
  const span = spine
    .filter((p) => p.d > begin + 115 && p.d < begin + 292)
    .filter((_, i) => i % 2 === 0);
  for (const [i, p] of span.entries()) {
    const rise = (j: number) =>
      10 + 18 * Math.sin((Math.PI * j) / (span.length - 1));
    for (const s of [-1, 1]) {
      const r = s * (2 * wall + 1.2),
        q = span[i + 1];
      beam(side(p, r, -1), side(p, r, rise(i)), 0.72);
      if (q) {
        beam(side(p, r, rise(i)), side(q, r, rise(i + 1)), 1.35);
        beam(
          side(p, r, i % 2 ? 1 : rise(i)),
          side(q, r, i % 2 ? rise(i + 1) : 1),
          0.52,
          "39b191",
        );
        if (i % 2 === 0)
          beam(side(p, r, rise(i)), side(q, -r, rise(i + 1)), 0.52);
      }
    }
    beam(
      side(p, -2 * wall - 1.2, rise(i)),
      side(p, 2 * wall + 1.2, rise(i)),
      0.85,
    );
  }
  spine.forEach((p, i) => {
    if (i % 9 || p.d < begin || p.d > end) return;
    box("abbbb7", 39, 1.6, 3, side(p, 0, -1.9), p.yaw);
    for (const s of [-1, 1])
      box(
        "95a7aa",
        3,
        p.y + 5,
        3,
        side(p, 12 * s, -(p.y + 5) / 2 - 1.7),
        p.yaw,
      );
  });
  // Mark the outside of technical bends, facing approaching traffic.
  route.forEach((p, i) => {
    if (i % 5) return;
    const ahead = route[(i + 6) % route.length];
    const delta = ahead.yaw - p.yaw;
    const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
    if (Math.abs(angle) < 0.32) return;
    const r = -Math.sign(angle) * wall;
    box("131b21", 3.6, 2.4, 0.3, side(p, r, 2.3), p.yaw);
    for (const sign of [-1, 1])
      beam(
        side(p, r + Math.sign(angle) * 0.85, 2.3, -0.25),
        side(p, r - Math.sign(angle) * 0.85, 2.3 + sign * 0.84, -0.25),
        0.38,
        gold,
      );
  });
  const f = geo.finish;
  for (let j = 0; j < 18; j++)
    for (let i = 0; i < 2; i++)
      box(
        (j + i) % 2 ? "ffffff" : "192238",
        1,
        0.055,
        0.85,
        side(f, j - 8.5, 0.04, i * 0.85 - 0.425),
        f.yaw,
      );
  for (const s of [-1, 1])
    box("122843", 0.7, 8, 0.7, side(f, s * wall, 4), f.yaw);
  box("112441", wall * 2 + 1, 1.7, 1, side(f, 0, 8), f.yaw);
  for (let i = -8; i <= 8; i++)
    box(i % 2 ? gold : "ff6a31", 0.66, 1, 1.1, side(f, i, 8), f.yaw);
  for (const list of parts.values())
    Mesh.MergeMeshes(list, true, true)?.freezeWorldMatrix();
  hospital(scene, geo.hospital);
  districts(scene, route, geo);
  for (const [color, g] of groups)
    surface("road", color.split(":")[0], g.positions, g.indices);
}
