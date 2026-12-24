import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { track, nearest, startLine } from "./track";
import { cfg } from "./config";
import type { Part } from "./art";
export function scenery(make: Part) {
  const groups = new Map<string, Mesh[]>();
  const box: Part = (...args) => {
    const m = make(...args);
    if (!groups.has(m.name)) groups.set(m.name, []);
    groups.get(m.name)!.push(m);
    return m;
  };
  box("81cf60", 1100, 0.1, 1100, 130, -0.06, 0);
  track.forEach((a, i) => {
    const b = track[(i + 1) % track.length],
      u = b.x - a.x,
      v = b.z - a.z,
      len = Math.hypot(u, v);
    function strip(
      offset: number,
      w: number,
      h: number,
      color: string,
      extra: number,
    ) {
      box(
        color,
        w,
        h,
        len + extra,
        (a.x + b.x) / 2 + (offset * v) / len,
        h / 2,
        (a.z + b.z) / 2 - (offset * u) / len,
      ).rotation.y = Math.atan2(u, v);
    }
    strip(0, 2 * cfg.road, 0.04, "404657", 3);
    for (const s of [-1, 1]) {
      strip(s * cfg.wall, 0.65, 1.05, i % 4 < 2 ? "05677b" : "effffa", 3);
      strip(
        s * (cfg.road - 0.35),
        0.85,
        0.066,
        i % 2 ? "ff5540" : "fff4cf",
        1.6,
      );
      strip(s * (cfg.road - 1.15), 0.16, 0.08, "fff6d9", 2);
      if (i % 2 === 0) strip(s * 3, 0.12, 0.06, "9ea3af", -1);
    }
  });
  for (let i = 0; i < 520; i++) {
    const x = i < 24 ? (i % 2 ? 24 : -24) : 130 + Math.sin(i * 2.31) * 320,
      z = i < 24 ? -42 + i * 8 : Math.cos(i * 47) * 310;
    if (nearest(x, z).distance < 21) continue;
    if (i >= 24 && i % 3 === 0) {
      box("429b80", 34, 18 + (i % 24), 34, x, 0, z, undefined, 7);
      continue;
    }
    const h = 6 + (i % 5);
    box("985234", 0.68, h, 0.68, x, h / 2, z, undefined, 7);
    for (let j = 0; j < 7; j++) {
      const a = (j * 6.28) / 7;
      const leaf = box(
        j % 2 ? "008960" : "4cbb46",
        1.45,
        0.38,
        4,
        x + 1.65 * Math.sin(a),
        h,
        z + 1.65 * Math.cos(a),
      );
      leaf.rotation.set(0.32, a, 0);
    }
    box("539851", 5, 0.025, 4, x, 0.008, z, undefined, 10);
  }
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 12; j++)
      box(
        (i + j) % 2 ? "232539" : "ffffff",
        1,
        0.1,
        0.25,
        startLine.x + i - 5.5,
        0.05,
        startLine.z - 1 + j * 0.25,
      );
  for (const s of [-1, 1])
    box("132847", 1, 8, 1, startLine.x + s * 11, 4, startLine.z);
  box("132847", 23, 1.6, 1, startLine.x, 8, startLine.z);
  for (let j = -9; j <= 9; j++)
    box(
      j % 2 ? "ffc42a" : "ff6036",
      0.64,
      1,
      1.1,
      startLine.x + j,
      8,
      startLine.z,
    ).rotation.z = -0.35;
  for (const meshes of groups.values())
    Mesh.MergeMeshes(meshes, true, true)?.freezeWorldMatrix();
}
