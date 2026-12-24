import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { districtArt } from "./district-art";
import type { Track } from "./registry";
import { nearest } from "./track";
import { preferences } from "./preferences";

export function mountains(scene: Scene, track: Track) {
  const { points, wall } = track,
    n = points.length;
  const forest = track.environment === "forest";
  const sky = forest
    ? new Color3(0.66, 0.82, 0.84)
    : new Color3(0.53, 0.8, 0.97);
  scene.clearColor = new Color4(sky.r, sky.g, sky.b, 1);
  scene.fogColor = sky;
  function visibility() {
    const quality = preferences.getState().quality;
    const low =
      quality === "Low" ||
      (quality === "Auto" && matchMedia("(pointer:coarse)").matches);
    scene.fogStart = forest ? 55 : 95;
    scene.fogEnd = low ? 260 : forest ? 355 : 480;
    if (scene.activeCamera) scene.activeCamera.maxZ = scene.fogEnd + 40;
  }
  visibility();
  const unsub = preferences.subscribe((s, prev) => {
    if (s.quality !== prev.quality) visibility();
  });
  scene.onDisposeObservable.add(() => unsub());
  const { place, label, finish } = districtArt(scene);
  let seed = forest ? 198 : 955;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const frames = track.frames!;
  type Frame = (typeof frames)[number];
  const paint = new StandardMaterial("ridge road", scene);
  paint.specularColor = Color3.Black();
  paint.backFaceCulling = false;
  const palette = new Map<string, Color3>();
  // Duplicate only identical boundary vertices at tile edges. The track samples
  // and centred grades also drive the chassis, wheels and chase camera.
  for (let base = 0; base < n; base += 64) {
    const positions: number[] = [],
      indices: number[] = [],
      colors: number[] = [],
      normals: number[] = [];
    function vertex(p: Frame, r: number, h: number, color: string) {
      positions.push(p.x + p.cos * r, p.y + h, p.z - p.sin * r);
      normals.push(...p.normal);
      let c = palette.get(color);
      if (!c) {
        c = Color3.FromHexString("#" + color);
        palette.set(color, c);
      }
      colors.push(c.r, c.g, c.b, 1);
    }
    for (let i = base; i < Math.min(base + 64, n); i++) {
      const p = frames[i],
        q = frames[(i + 1) % n];
      function strip(color: string, l: number, r: number, h = 0, end = h) {
        const j = positions.length / 3;
        vertex(p, l, h, color);
        vertex(q, l, h, color);
        vertex(q, r, end, color);
        vertex(p, r, end, color);
        indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
      }
      const asphalt = forest ? "455164" : "51576a";
      strip(asphalt, -wall, 0);
      strip(asphalt, 0, wall);
      if (i % 4 < 2) strip("ffce44", -0.12, 0.12, 0.025);
      const bend = Math.sin(frames[(i + 6) % n].yaw - p.yaw);
      for (const s of [-1, 1]) {
        const edge = wall * s;
        strip("fff8da", s * (wall - 1.35), s * (wall - 1.1), 0.025);
        strip(
          Math.abs(bend) > 0.12 ? (i % 2 ? "f55339" : "fff4cc") : "88909b",
          s * (wall - 0.9),
          edge,
          0.02,
        );
        strip("ccd6db", edge, edge, 0.58, 1.03);
        strip("ecf6e3", edge, edge + s * 0.2, 1.03);
        strip(forest ? "4e9853" : "8eb659", edge, s * 28, -0.01, -0.4);
        strip(forest ? "42815b" : "78a253", s * 28, s * 64, -0.4, -11);
        strip("498562", s * 64, s * 115, -11, -58);
        if (i % 2 === 0)
          place(
            "475766",
            p.x + p.cos * edge,
            p.y + 0.55,
            p.z - p.sin * edge,
            0.24,
            1.2,
            0.22,
            p.yaw,
          );
        if (i % 4 === 0 && s * bend < -0.12) {
          const x = p.x + p.cos * edge,
            z = p.z - p.sin * edge;
          place("ffcd24", x, p.y + 1.86, z, 1.6, 1.38, 0.13, p.yaw);
          for (const d of [-1, 1])
            place(
              "101a2b",
              x - 0.09 * p.sin,
              p.y + 1.86 + d * 0.25,
              z - 0.09 * p.cos,
              0.96,
              0.23,
              0.09,
              p.yaw,
              0,
              s * d * 0.61,
            );
        }
      }
    }
    const mesh = new Mesh("road tile", scene),
      v = new VertexData();
    v.positions = positions;
    v.indices = indices;
    v.normals = normals;
    v.colors = colors;
    v.applyToMesh(mesh);
    mesh.material = paint;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.addLODLevel(670, null);
  }
  // Forest and villages share the instanced district renderer and its quality bands.
  function lot(p: Frame, s: number) {
    const x = p.x + p.cos * s * 20,
      z = p.z - p.sin * s * 20;
    const yaw = p.yaw + (s * Math.PI) / 2;
    const cafe = rand() < 0.52;
    const roof = cafe ? "bd3b31" : rand() < 0.5 ? "347b8c" : "bc643e";
    function block(
      color: string,
      l: number,
      h: number,
      d: number,
      w: number,
      b: number,
      depth: number,
      pitch = 0,
    ) {
      place(
        color,
        x + Math.cos(yaw) * l + Math.sin(yaw) * d,
        p.y + h,
        z - Math.sin(yaw) * l + Math.cos(yaw) * d,
        w,
        b,
        depth,
        yaw,
        pitch,
      );
    }
    block(cafe ? "ffd783" : "ffe6c1", 0, 1.48, 0, 11, 3.95, 6);
    for (const side of [-1, 1]) {
      block(roof, 0, 4.12, side * 1.8, 12.4, 0.24, 4.1, side * 0.4);
      block("17435a", side * 3, 1.8, -3.06, 3.2, 1.75, 0.12);
      block("74422c", side * 5, 1.42, -4.9, 0.22, 3.4, 0.22);
    }
    block("723f34", 0, 1.2, -3.08, 1.6, 2.5, 0.14);
    block(roof, 0, 3.1, -4.28, 11.6, 0.22, 2.9, -0.13);
    if (cafe)
      label(
        forest ? "KAPE LIKAW" : "BUKID BREW",
        forest ? "985029" : "22726a",
        x - 5.8 * Math.sin(yaw),
        p.y + 3.52,
        z - 5.8 * Math.cos(yaw),
        7,
        yaw,
      );
  }
  for (let i = 0; i < n; i++) {
    const p = frames[i];
    for (const s of [-1, 1]) {
      const phase = (i + (s === 1 ? 0 : 83)) % 210;
      const view = phase > 148 && phase < 184;
      if (phase < 26) {
        if (phase % 6 === 0) lot(p, s);
        continue;
      }
      if (view) {
        if (phase === 152) {
          const x = p.x + p.cos * s * 16,
            z = p.z - p.sin * s * 16;
          place("ac7751", x, p.y + 0.16, z, 8, 0.48, 15, p.yaw);
          for (const d of [-1, 1])
            place(
              "583d33",
              x + p.sin * 3 * d,
              p.y + 1.7,
              z + p.cos * 3 * d,
              0.32,
              3.2,
              0.32,
              p.yaw,
            );
          place("287674", x, p.y + 3.3, z, 6, 0.4, 9, p.yaw);
          label(
            "TANAWAN",
            "195545",
            x - s * p.cos * 3,
            p.y + 2.78,
            z + s * p.sin * 3,
            6,
            p.yaw + (s * Math.PI) / 2,
          );
        }
        continue;
      }
      const r = s * (wall + 3 + rand() * 10),
        x = p.x + p.cos * r,
        z = p.z - p.sin * r;
      if (!forest && i % 4 === 0) {
        // Stepped crop rows taper towards the valley floor.
        for (let row = 0; row < 6; row++) {
          const offset = s * (18 + row * 3.9),
            fx = p.x + p.cos * offset,
            fz = p.z - p.sin * offset;
          if (row === 0 && nearest(fx, fz, points).distance < 16) break;
          const h = Math.max(0, Math.abs(offset) - 28) * 0.29;
          const color = ["b8c64f", "79ad47", "dbb449", "669c3e"][
            (Math.floor(i / 40) + row) % 4
          ];
          place(
            color,
            fx,
            p.y - 0.72 - h,
            fz,
            3.45,
            2.2,
            16.2,
            p.yaw,
            -Math.atan(p.grade),
          );
          if (row < 3)
            place(
              "ebd66c",
              fx,
              p.y + 0.44 - h,
              fz,
              0.32,
              0.38,
              15.7,
              p.yaw,
              -Math.atan(p.grade),
              0,
              "detail",
            );
        }
      }
      if (i % 11 === 0 && forest)
        place(
          "697674",
          x,
          p.y + 1,
          z,
          6,
          7 + rand() * 7,
          8,
          p.yaw,
          0.2,
          0.2,
          "hill",
        );
      else if (forest || i % 7 === 0) {
        const h = 5 + rand() * 9;
        place(
          "624533",
          x,
          p.y + h * 0.31 - 0.7,
          z,
          0.64,
          h * 0.77,
          0.64,
          p.yaw,
        );
        if (forest)
          place(
            rand() > 0.5 ? "217855" : "368445",
            x,
            p.y + h * 0.79,
            z,
            h * 0.67,
            h * 0.74,
            h * 0.64,
            p.yaw,
            0,
            0.08,
            "hill",
          );
        else
          place("327b41", x, p.y + h * 0.66, z, 4, 3, 4, p.yaw, 0, 0, "hill");
        for (let j = 0; j < 4; j++)
          place(
            "73b93f",
            x,
            p.y + h * (forest ? 0.78 : 0.66),
            z,
            1.36,
            0.32,
            h * 0.9,
            j * 0.8,
            0.27,
            0,
            forest ? "detail" : "solid",
          );
      }
      if (
        i % 5 === 0 &&
        forest &&
        nearest(p.x + p.cos * s * 34, p.z - p.sin * s * 34, points).distance >
          24
      )
        place(
          "296747",
          p.x + p.cos * s * 34,
          p.y + 3,
          p.z - p.sin * s * 34,
          21,
          24,
          22,
          p.yaw,
          0,
          0,
          "hill",
        );
    }
  }
  // Valley floor and distant ridges. Keep every footprint clear of the road.
  for (let i = 0; i < n; i += 20) {
    const p = frames[i];
    for (const s of [-1, 1]) {
      const r = s * (170 + rand() * 125),
        x = p.x + p.cos * r,
        z = p.z - p.sin * r;
      const space = nearest(x, z, points).distance;
      if (space < 100) continue;
      const radius = Math.min(space - 22, 165),
        height = 140 + rand() * 245;
      place(
        forest ? "367762" : "55866f",
        x,
        p.y + height * 0.5 - 125,
        z,
        radius * 2,
        height,
        radius * 2,
        p.yaw,
        0,
        0,
        "hill",
      );
    }
  }
  // Grid brackets follow the road pitch. Keep them separate from collisions.
  for (let row = 0; row < 4; row++) {
    const p = frames[n - 6 - 2 * row];
    for (const side of [-1, 1]) {
      const r = side * 3;
      place(
        "fff5cb",
        p.x + p.cos * r,
        p.y + 0.045,
        p.z - p.sin * r,
        3.35,
        0.04,
        0.16,
        p.yaw,
      );
      for (const d of [-1, 1])
        place(
          "fff5cb",
          p.x + p.cos * (r + d * 1.6) - p.sin * 0.5,
          p.y + 0.045 - p.grade * 0.5,
          p.z - p.sin * (r + d * 1.6) - p.cos * 0.5,
          0.16,
          0.04,
          1,
          p.yaw,
          -Math.atan(p.grade),
        );
    }
  }
  const f = frames[0];
  for (const s of [-1, 1])
    place(
      "173044",
      f.x + f.cos * s * wall,
      f.y + 4,
      f.z - f.sin * s * wall,
      0.45,
      8,
      0.45,
      f.yaw,
    );
  place("142944", f.x, f.y + 7, f.z, 2 * wall + 1, 2, 0.58, f.yaw);
  label(
    "RUMBARANGAY",
    "10253d",
    f.x - f.sin * 0.35,
    f.y + 7,
    f.z - f.cos * 0.35,
    8,
    f.yaw,
  );
  for (let j = -9; j < 9; j++)
    for (let row = 0; row < 2; row++) {
      const r = ((j + 0.5) * wall) / 9;
      place(
        (j + row) % 2 ? "fffef4" : "182432",
        f.x + r * f.cos + row * f.sin,
        f.y + 0.04 + (row * (frames[1].y - f.y)) / 4,
        f.z - r * f.sin + row * f.cos,
        wall / 9,
        0.045,
        1,
        f.yaw,
      );
    }
  finish();
}
