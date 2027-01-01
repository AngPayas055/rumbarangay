import { Scene } from "@babylonjs/core/scene";
import type { Engine } from "@babylonjs/core/Engines/engine";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { art } from "./art";
import { display } from "./kart";
import { spawn } from "./state";
import { garage, paintFor } from "./garage";

export function workshop(engine: Engine) {
  const scene = new Scene(engine),
    p = art(scene);
  scene.clearColor = new Color4(0.03, 0.08, 0.16, 1);
  const camera = new FreeCamera("showroom", new Vector3(0, 2.75, -6.4), scene);
  camera.viewport.width = 0.62;
  camera.setTarget(new Vector3(0, 0.86, 0));
  camera.minZ = 0.1;
  new HemisphericLight("softbox", Vector3.Up(), scene).intensity = 0.86;
  const cyan = "52ffef",
    yellow = "ffce28",
    ink = "101d31",
    steel = "334860";
  for (const side of [-1, 1]) {
    const light = new PointLight("rim", new Vector3(side * 3, 3, 1), scene);
    light.diffuse = Color3.FromHexString("#" + (side < 0 ? cyan : yellow));
    light.intensity = 0.56;
  }
  p(ink, 44, 0.2, 32, 0, -0.28, 0);
  p("1d324c", 40, 12, 0.3, 0, 4, 5);
  for (let i = -9; i <= 9; i++) {
    p(steel, 0.06, 8, 0.25, i * 1.2, 3, 4.8);
    p(steel, 0.023, 0.01, 18, i * 1.2, -0.17, 0);
  }
  for (let i = 0; i < 8; i++) {
    p(ink, 5.7, 0.46, 0.14, 0, i * 0.5, 4.65);
    p(steel, 30, 0.01, 0.023, 0, -0.17, 4 - i * 1.3);
  }
  for (const s of [-1, 1]) {
    const neon = s < 0 ? cyan : yellow;
    const strip = p(neon, 0.08, 5, 0.12, s * 2.9, 2.3, 4.4);
    (strip.material as StandardMaterial).emissiveColor = Color3.FromHexString(
      "#" + neon,
    );
    p(neon, 6, 0.07, 0.12, s * 3, 3.88, 4.38);
    p(neon, 5, 0.02, 0.05, s * 4, -0.16, -0.95);
    p(ink, 1.28, 3, 0.15, s * 4.06, 3.14, 4.3);
    for (let i = 0; i < 3; i++)
      p(neon, 0.78, 0.21, 0.1, s * 4.06, 2.03 + i * 0.35, 4.12).rotation.z =
        s * 0.31;
    // Drawer cabinet, worktop, canisters and spare wheels.
    p("a82e42", 1.65, 1.31, 1, s * 3.57, 0.5, 3.1);
    p(steel, 1.75, 0.12, 1.1, s * 3.57, 1.22, 3.1);
    for (let j = 0; j < 4; j++)
      p(ink, 1.4, 0.075, 0.08, s * 3.57, 0.14 + j * 0.28, 2.56);
    for (let j = 0; j < 3; j++)
      p(
        j === 0 ? neon : steel,
        0.22,
        0.39,
        0.22,
        s * (3.2 + j * 0.33),
        1.47,
        3,
        undefined,
        8,
      );
    for (let j = 0; j < 3; j++) {
      p(
        "090f1b",
        1.05,
        0.29,
        1.05,
        s * 2.86,
        0.01 + j * 0.33,
        1.84,
        undefined,
        16,
      );
      p(ink, 0.63, 0.31, 0.63, s * 2.86, 0.01 + j * 0.33, 1.84, undefined, 16);
    }
  }
  for (const [color, r, y] of [
    [steel, 5.65, -0.11],
    [cyan, 5.52, -0.06],
    [ink, 5.45, -0.04],
    [yellow, 4.97, -0.025],
    ["40536b", 4.92, -0.01],
  ] as const)
    p(color, r, 0.12, r, 0, y, 0, undefined, 64);
  // Batch fixed workshop geometry by material.
  const groups = new Map<string, Mesh[]>();
  for (const m of scene.meshes) {
    const list = groups.get(m.name) ?? [];
    list.push(m as Mesh);
    groups.set(m.name, list);
  }
  for (const group of groups.values())
    Mesh.MergeMeshes(group, true, true)?.freezeWorldMatrix();
  const sign = CreatePlane("banner", { width: 5.3, height: 0.98 }, scene);
  sign.position.set(0, 3.29, 4.4);
  const mat = new StandardMaterial("brand", scene),
    tex = new DynamicTexture(
      "logo",
      { width: 1024, height: 192 },
      scene,
      false,
    );
  const ctx = tex.getContext();
  ctx.fillStyle = "#08182f";
  ctx.fillRect(0, 0, 1024, 192);
  ctx.font = "italic 900 104px Arial";
  ctx.fillStyle = "#ffffff";
  const left = (1024 - ctx.measureText("RUMBARANGAY").width) / 2;
  ctx.fillText("RUMBA", left, 134);
  ctx.fillStyle = "#ffdc36";
  ctx.fillText("RANGAY", left + ctx.measureText("RUMBA").width, 134);
  tex.update();
  mat.disableLighting = true;
  mat.emissiveTexture = tex;
  sign.material = mat;
  const kart = spawn(),
    render = display(scene, p);
  kart.z = 0;
  let spin = 0;
  return {
    dispose: () => scene.dispose(),
    frame(dt: number) {
      const { preview, angle, dragging } = garage.getState();
      const portrait = engine.getRenderHeight() > engine.getRenderWidth();
      camera.viewport.width = portrait ? 1 : 0.62;
      camera.viewport.height = portrait ? 0.4 : 1;
      camera.viewport.y = portrait ? 0.6 : 0;
      camera.fov =
        garage.getState().zoom *
        Math.max(0.74, 2 * Math.atan(0.44 / engine.getAspectRatio(camera)));
      if (!dragging) spin += dt * 0.29;
      kart.yaw = angle + spin;
      kart.model = preview;
      const { tryOn } = garage.getState();
      const base = paintFor(preview);
      render(kart, tryOn ? { ...base, [tryOn.kind]: tryOn.id } : base, dt, 0);
      scene.render();
    },
  };
}
