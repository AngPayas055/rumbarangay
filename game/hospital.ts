import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateBoxVertexData } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
type Anchor = { x: number; z: number };
function location(anchor: Anchor) {
  return { x: anchor.x + 16, z: anchor.z - 16 };
}

// Set the forecourt back from the curved Leyte approach. Keep the original
// roadside wayfinding sign between the two approaches.

// Keep vegetation out of the forecourt and leave a sightline from the turn.
export function nearCampus(anchor: Anchor, x: number, z: number, hill = false) {
  const site = location(anchor);
  const pad = hill ? 70 : 0;
  return (
    Math.abs(x - site.x + 4) < 64 + pad &&
    z > site.z - 36 - pad &&
    z < site.z + 145 + pad
  );
}

export function hospital(scene: Scene, anchor: Anchor) {
  const site = location(anchor),
    boardX = anchor.x - 7 - site.x,
    boardZ = anchor.z + 99 - site.z;
  const white = "fff8e4",
    glass = "17546e",
    teal = "008685",
    trim = "76d6cd",
    gold = "ffb630",
    stone = "c7d8cf";
  const material = new StandardMaterial("campus", scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  const cube = CreateBoxVertexData({ size: 1 });
  let positions: number[] = [],
    indices: number[] = [],
    colors: number[] = [],
    normals: number[] = [];
  // Bake the blocks into vertex-coloured batches, with no per-window meshes.
  function block(
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const base = positions.length / 3,
      c = Color3.FromHexString("#" + color);
    const p = cube.positions!;
    for (let i = 0; i < p.length; i += 3) {
      positions.push(
        site.x + x + p[i] * w,
        y + p[i + 1] * h,
        site.z + z + p[i + 2] * d,
      );
      const shade =
        0.8 + 0.16 * cube.normals![i + 1] + 0.12 * cube.normals![i + 2];
      colors.push(c.r * shade, c.g * shade, c.b * shade, 1);
      normals.push(
        cube.normals![i],
        cube.normals![i + 1],
        cube.normals![i + 2],
      );
    }
    for (const index of cube.indices!) indices.push(base + index);
  }
  function batch(name: string, distance: number) {
    const m = new Mesh(name, scene),
      data = new VertexData();
    Object.assign(data, { positions, indices, normals, colors });
    data.applyToMesh(m);
    m.material = material;
    m.isPickable = false;
    m.addLODLevel(distance, null);
    m.freezeWorldMatrix();
    positions = [];
    indices = [];
    colors = [];
    normals = [];
  }
  function wing(
    x: number,
    z: number,
    width: number,
    depth: number,
    floors: number,
  ) {
    const h = floors * 3.7;
    block(white, x, h / 2, z, width, h, depth);
    block(teal, x, h, z, width + 1.8, 1.1, depth + 1.8);
    block(stone, x, h + 1.3, z - 2, width * 0.52, 1.7, depth * 0.52);
    for (let i = 0; i < floors; i++) {
      const y = i * 3.7 + 1.9;
      block(glass, x, y, z, width + 0.16, 2, depth + 0.16);
      block(trim, x, y - 1.1, z, width + 1, 0.32, depth + 1);
    }
    for (let dx = -width / 2 + 1; dx < width / 2; dx += 4)
      block(white, x + dx, h / 2, z + depth / 2 + 0.15, 0.55, h, 0.65);
  }
  wing(-27, 2, 24, 25, 5);
  wing(27, 3, 24, 31, 4);
  wing(0, 0, 32, 23, 7);
  block(teal, 0, 14, 12, 10, 28, 2);
  block(glass, 0, 9, 13, 7, 18, 1);
  // Hospital wayfinding letter on a teal lift tower.
  for (const x of [-2.2, 2.2]) block(white, x, 24, 13.2, 1.45, 6, 0.5);
  block(white, 0, 24, 13.2, 5, 1.35, 0.5);
  for (const x of [-10, 10]) {
    block(gold, x, 12.8, 12.2, 1.25, 25.6, 1.2);
    for (const z of [15, 24]) block(white, x, 2.6, z, 0.85, 5.2, 0.85);
  }
  block(teal, 0, 5.4, 19, 24, 1, 13);
  block(gold, 0, 5.9, 19, 24.4, 0.32, 13.4);
  block(stone, 0, 0.24, 17, 24, 0.48, 8);
  // West-facing emergency wing visible on the outbound bend.
  block(teal, -39.3, 13, 2, 0.7, 10, 10);
  block(white, -39.8, 13, 2, 0.4, 7, 2);
  block(white, -39.8, 13, 2, 0.4, 2, 7);
  batch("Cabalawan Medical Center", 400);

  block(stone, 0, 0, 12, 87, 0.12, 66);
  block("526875", 0, 0.09, 32, 82, 0.08, 22);
  block("526875", 0, 0.09, 59, 11, 0.08, 32);
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 9; i++)
      block(white, s * (8 + i * 3.4), 0.16, 38, 0.16, 0.04, 6);
    for (const z of [24, 42]) block("25865b", s * 24, 0.56, z, 32, 0.94, 1.6);
    for (let j = 0; j < 4; j++) {
      const x = s * (19 + j * 7);
      block("86572f", x, 4, 46, 0.64, 8, 0.64);
      block("218148", x, 8, 46, 6, 1.3, 2);
      block("31a963", x, 8.4, 46, 2, 1.3, 6);
      block("56c84a", x, 9, 46, 3, 1.2, 3);
    }
  }
  for (let i = -3; i <= 3; i++) block(white, i * 1.2, 0.16, 26, 0.65, 0.03, 7);
  batch("Forecourt", 190);

  // One locally drawn sign texture shared by the canopy and approach board.
  const panel = new StandardMaterial("Hospital signage", scene);
  const texture = new DynamicTexture(
    "Cabalawan wayfinding",
    { width: 512, height: 128 },
    scene,
    true,
  );
  const ctx = texture.getContext();
  ctx.fillStyle = "#064967";
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = "#4de4ca";
  ctx.fillRect(8, 8, 110, 112);
  ctx.fillStyle = "#07304a";
  ctx.font = "900 96px Arial";
  ctx.fillText("H", 28, 98);
  ctx.fillStyle = "white";
  ctx.font = "900 50px Arial";
  ctx.fillText("CABALAWAN", 132, 58);
  ctx.font = "bold 38px Arial";
  ctx.fillText("MEDICAL CENTER", 132, 107);
  texture.update();
  panel.diffuseTexture = texture;
  panel.disableLighting = true;
  panel.emissiveColor = Color3.White();
  function sign(x: number, y: number, z: number, width: number, yaw: number) {
    const m = CreatePlane("Hospital sign", { width, height: width / 4 }, scene);
    m.material = panel;
    m.position.set(site.x + x, y, site.z + z);
    m.rotation.y = Math.PI + yaw;
    m.isPickable = false;
    m.addLODLevel(230, null);
    m.freezeWorldMatrix();
  }
  sign(0, 7.8, 25.8, 18, 0);
  for (const s of [-1, 1])
    block(
      glass,
      boardX + s * 2 * Math.cos(0.68),
      2.5,
      boardZ - s * 2 * Math.sin(0.68),
      0.33,
      5,
      0.33,
    );
  batch("Sign supports", 230);
  sign(boardX, 5.6, boardZ, 12, 0.68);
}
