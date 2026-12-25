import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { clamp } from "./config";
import { preferences } from "./preferences";
import type { Kart } from "./state";
import { ground } from "./surface";
import type { Remote } from "./network";
import type { Race } from "./race";

// All effects share one dynamic, vertex-coloured mesh. Each slot is a fan
// with a centre and eight edges, so smoke can feather to transparent.
const capacity = 128;
const enum Kind {
  Rubber,
  Smoke,
  Trail,
  Spark,
}
function slot() {
  return {
    life: 0,
    max: 0,
    type: Kind.Rubber,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    width: 0,
    length: 0,
    sin: 0,
    cos: 0,
    slope: 0,
  };
}
export function effects(scene: Scene) {
  const pool = Array.from({ length: capacity }, slot);
  const xyz = new Float32Array(capacity * 9 * 3),
    rgba = new Float32Array(capacity * 9 * 4);
  const indices: number[] = [];
  const cx: number[] = [],
    cy: number[] = [];
  for (let j = 0; j < 8; j++) {
    cx.push(Math.cos((j * Math.PI) / 4));
    cy.push(Math.sin((j * Math.PI) / 4));
  }
  for (let i = 0; i < capacity; i++)
    for (let j = 0; j < 8; j++)
      indices.push(i * 9, i * 9 + 1 + j, i * 9 + 1 + ((j + 1) % 8));
  const mesh = new Mesh("Tire and exhaust particles", scene);
  mesh.setVerticesData(VertexBuffer.PositionKind, xyz, true);
  mesh.setVerticesData(VertexBuffer.ColorKind, rgba, true);
  mesh.setIndices(indices);
  mesh.hasVertexAlpha = true;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  const mat = new StandardMaterial("Effects", scene);
  mat.disableLighting = true;
  mat.emissiveColor = Color3.White();
  mat.backFaceCulling = false;
  mesh.material = mat;
  mesh.setEnabled(false);
  const mobile = matchMedia("(pointer:coarse)").matches;
  // Join consecutive wheel contact points, including through sideways slides.
  const wheels = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
  ];
  let marking = false;
  let cursor = 0,
    run: number[] | undefined,
    smoke = 0,
    trail = 0,
    mark = 0,
    cool = 0;
  function clear() {
    for (const p of pool) p.life = 0;
    marking = false;
    smoke = trail = mark = cool = cursor = 0;
    mesh.setEnabled(false);
  }
  return (
    race: Race,
    k: Kart,
    dt: number,
    height: number,
    slope: number,
    impact: number,
    peers?: Iterable<Remote>,
  ) => {
    const opts = preferences.getState();
    if (run !== race.splits) {
      clear();
      run = race.splits;
    }
    if (!opts.particles || !race.mode) {
      if (mesh.isEnabled()) clear();
      return;
    }
    if (!dt) return;
    const low = opts.quality === "Low" || (opts.quality === "Auto" && mobile);
    const limit = low ? 48 : opts.quality === "High" ? capacity : 88;
    const speed = Math.abs(k.speed),
      sin = Math.sin(k.yaw),
      cos = Math.cos(k.yaw);
    const intensity = k.slide
      ? clamp(Math.abs(k.yaw - k.path) * 2.7) * clamp(speed / 32)
      : 0;
    function emit(
      type: Kind,
      side: number,
      back: number,
      life: number,
      width: number,
      length: number,
    ) {
      cursor = (cursor + 1) % limit;
      const p = pool[cursor];
      p.life = p.max = life;
      p.type = type;
      p.sin = sin;
      p.cos = cos;
      p.slope = slope;
      p.x = k.x + side * cos - back * sin;
      p.z = k.z - side * sin - back * cos;
      p.y =
        height -
        back * slope +
        (type === Kind.Rubber ? 0.065 : type === Kind.Trail ? 0.46 : 0.31);
      p.width = width;
      p.length = length;
      p.vx = p.vy = p.vz = 0;
      return p;
    }
    cool -= dt;
    if (impact > 2 && cool <= 0) {
      cool = 0.14;
      const count = Math.ceil(clamp(impact / 20, 0.18, 1) * (low ? 7 : 15));
      for (let j = 0; j < count; j++) {
        const p = emit(
          Kind.Spark,
          Math.random() * 1.8 - 0.9,
          -1.18,
          0.19 + Math.random() * 0.23,
          0.046,
          0.13,
        );
        p.vx = Math.random() * 11 - 5.5;
        p.vz = Math.random() * 11 - 5.5;
        p.vy = Math.random() * 4 + 1;
      }
    }
    if (intensity > 0.08) {
      smoke += dt * intensity * (low ? 12 : 27);
      mark += dt;
      if (!marking || mark >= (low ? 0.085 : 0.055)) {
        for (let i = 0; i < 2; i++) {
          const side = i ? 0.99 : -0.99;
          const last = wheels[i],
            x = k.x + side * cos - sin,
            z = k.z - side * sin - cos,
            y = height - slope + 0.065;
          const dx = x - last.x,
            dz = z - last.z,
            d = Math.hypot(dx, dz);
          if (marking && d > 0.01 && d < 10) {
            const strip = emit(Kind.Rubber, side, 1, 1.65, 0.26, d / 2 + 0.02);
            strip.sin = dx / d;
            strip.cos = dz / d;
            strip.slope = (y - last.y) / d;
            strip.x = (x + last.x) / 2;
            strip.y = (y + last.y) / 2;
            strip.z = (z + last.z) / 2;
          }
          last.x = x;
          last.y = y;
          last.z = z;
        }
        marking = true;
        mark = 0;
      }
      if (smoke >= 1) {
        smoke %= 1;
        for (let i = -1; i <= 1; i += 2) {
          const p = emit(
            Kind.Smoke,
            i,
            1.15,
            0.38 + intensity * 0.33,
            0.37 + intensity * 0.45,
            0.6,
          );
          p.vx = i * cos * 1.5 + Math.sin(k.path) * speed * 0.25;
          p.vz = -i * sin * 1.5 + Math.cos(k.path) * speed * 0.25;
          p.vy = 1.7 + Math.random() * 0.68;
        }
      }
    } else {
      marking = false;
      mark = smoke = 0;
    }
    if (k.boost) {
      trail += dt * (low ? 17 : 36);
      if (trail >= 1) {
        trail %= 1;
        for (let i = -1; i <= 1; i += 2) {
          const p = emit(Kind.Trail, i * 0.34, 2.9, 0.19, 0.072, 0.48);
          p.vx = -sin * 4 + Math.random() - 0.5;
          p.vz = -cos * 4 + Math.random() - 0.5;
          p.vy = Math.random() * 1.3 - 0.5;
        }
      }
    }
    if (peers)
      for (const { kart: r } of peers) {
        if (
          !r.slide ||
          Math.abs(r.speed) < 5 ||
          Math.hypot(r.x - k.x, r.z - k.z) > 65 ||
          Math.random() > dt * (low ? 7 : 15)
        )
          continue;
        const side = Math.random() < 0.5 ? -1 : 1;
        const puff = emit(Kind.Smoke, 0, 0, 0.52, 0.55, 0.6);
        puff.x = r.x + side * Math.cos(r.yaw) - Math.sin(r.yaw);
        puff.z = r.z - side * Math.sin(r.yaw) - Math.cos(r.yaw);
        puff.y = ground(r, race.course).y + 0.31;
        puff.vy = 1.8;
        puff.vx = Math.sin(r.path) * r.speed * 0.25;
        puff.vz = Math.cos(r.path) * r.speed * 0.25;
      }
    let used = 0;
    const view = scene.activeCamera?.getViewMatrix().m;
    if (!view) return;
    for (let i = 0; i < capacity; i++) {
      const p = pool[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      const f = p.life / p.max;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const rubber = p.type === Kind.Rubber,
        mist = p.type === Kind.Smoke,
        cyan = p.type === Kind.Trail;
      if (p.type === Kind.Spark) p.vy -= 13 * dt;
      const r = rubber ? 0.04 : mist ? 0.91 : cyan ? 0.12 : 1;
      const g = rubber ? 0.07 : mist ? 0.96 : cyan ? 0.98 : 0.68;
      const b = rubber ? 0.1 : mist || cyan ? 1 : 0.14;
      const alpha = mist ? 0.55 * f : rubber ? 0.55 * f : f;
      for (let j = -1; j < 8; j++) {
        const vertex = used * 9 + j + 1,
          a = vertex * 3,
          c = vertex * 4;
        const u = j === -1 ? 0 : cx[j],
          v = j === -1 ? 0 : cy[j];
        if (rubber || cyan) {
          const x = (rubber ? Math.round(u) : u) * p.width,
            z = (rubber ? Math.round(v) : v) * p.length;
          xyz[a] = p.x + x * p.cos + z * p.sin;
          xyz[a + 1] = p.y + z * p.slope;
          xyz[a + 2] = p.z - x * p.sin + z * p.cos;
        } else {
          const w = u * p.width * (mist ? 2.3 - f : 1),
            h = v * p.length * (mist ? 2 - f : 1);
          xyz[a] = p.x + view[0] * w + view[1] * h;
          xyz[a + 1] = p.y + view[4] * w + view[5] * h;
          xyz[a + 2] = p.z + view[8] * w + view[9] * h;
        }
        rgba[c] = r;
        rgba[c + 1] = g;
        rgba[c + 2] = b;
        rgba[c + 3] = mist && j >= 0 ? 0 : alpha;
      }
      used++;
    }
    mesh.setEnabled(used > 0);
    if (!used) return;
    mesh.subMeshes[0].indexCount = used * 24;
    mesh.geometry!.updateVerticesDataDirectly(
      VertexBuffer.PositionKind,
      xyz,
      0,
    );
    mesh.geometry!.updateVerticesDataDirectly(VertexBuffer.ColorKind, rgba, 0);
  };
}
