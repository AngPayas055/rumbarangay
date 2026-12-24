import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { preferences } from "./preferences";

type Batch = {
  matrices: number[];
  colors: number[];
  kind: "detail" | "solid" | "hill";
};
export function districtArt(scene: Scene) {
  const groups = new Map<string, Batch>();
  const labels = new Map<string, StandardMaterial>();
  const paint = new StandardMaterial("District paint", scene);
  paint.specularColor = Color3.Black();
  const palette = new Map<string, Color3>();
  const transform = Matrix.Identity();
  function place(
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    pitch = 0,
    roll = 0,
    kind: Batch["kind"] = "solid",
  ) {
    const key = [Math.floor(x / 128), Math.floor(z / 128), kind].join("/");
    let batch = groups.get(key);
    if (!batch) {
      batch = { matrices: [], colors: [], kind };
      groups.set(key, batch);
    }
    Matrix.ComposeToRef(
      new Vector3(w, h, d),
      Quaternion.RotationYawPitchRoll(yaw, pitch, roll),
      new Vector3(x, y, z),
      transform,
    );
    batch.matrices.push(...transform.m);
    let c = palette.get(color);
    if (!c) {
      c = Color3.FromHexString("#" + color);
      palette.set(color, c);
    }
    batch.colors.push(c.r, c.g, c.b, 1);
  }
  function label(
    text: string,
    bg: string,
    x: number,
    y: number,
    z: number,
    width: number,
    yaw: number,
  ) {
    const key = bg + text;
    let mat = labels.get(key);
    if (!mat) {
      mat = new StandardMaterial(text, scene);
      const t = new DynamicTexture(
        text,
        { width: 256, height: 64 },
        scene,
        true,
      );
      const ctx = t.getContext();
      ctx.fillStyle = "#" + bg;
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = "#fff9d9";
      ctx.fillRect(4, 4, 248, 2);
      ctx.fillRect(4, 58, 248, 2);
      ctx.font = "900 33px Arial";
      Object.assign(ctx, { textAlign: "center" });
      ctx.fillText(text, 128, 44, 238);
      t.update();
      mat.diffuseTexture = t;
      mat.disableLighting = true;
      mat.emissiveColor = Color3.White();
      labels.set(key, mat);
    }
    const panel = CreatePlane(text, { width, height: width / 4 }, scene);
    panel.material = mat;
    panel.position.set(x, y, z);
    panel.rotation.y = yaw;
    panel.isPickable = false;
    panel.addLODLevel(155, null);
    panel.freezeWorldMatrix();
  }
  function finish() {
    const tiles = Array.from(groups.values(), ({ kind, matrices, colors }) => {
      const mesh =
        kind === "hill"
          ? CreateCylinder(
              "headland",
              {
                height: 1,
                diameterTop: 0.18,
                diameterBottom: 1,
                tessellation: 9,
              },
              scene,
            )
          : CreateBox(kind, {}, scene);
      mesh.material = paint;
      mesh.isPickable = false;
      mesh.thinInstanceSetBuffer(
        "matrix",
        new Float32Array(matrices),
        16,
        true,
      );
      mesh.thinInstanceSetBuffer("color", new Float32Array(colors), 4, true);
      mesh.freezeWorldMatrix();
      const bounds = mesh.getBoundingInfo().boundingSphere;
      return {
        mesh,
        kind,
        center: bounds.centerWorld,
        radius: bounds.radiusWorld,
      };
    });
    groups.clear();
    // Revisit distance bands only after moving or changing graphics settings.
    const last = new Vector3(Infinity, 0, 0);
    const coarse = matchMedia("(pointer:coarse)").matches;
    let previous = "";
    scene.onBeforeRenderObservable.add(() => {
      const camera = scene.activeCamera;
      if (!camera) return;
      const p = camera.position,
        mode = preferences.getState().quality;
      if (previous === mode && Vector3.DistanceSquared(last, p) < 400) return;
      last.copyFrom(p);
      previous = mode;
      const low = mode === "Low" || (mode === "Auto" && coarse);
      for (const { mesh, center, radius, kind } of tiles) {
        const range =
          kind === "hill"
            ? 500
            : kind === "detail"
              ? low
                ? 78
                : 145
              : low
                ? 205
                : 320;
        mesh.setEnabled(
          Vector3.DistanceSquared(p, center) < (range + radius) ** 2,
        );
      }
    });
  }
  return { place, label, finish };
}

export function sea(scene: Scene) {
  const water = CreateBox(
    "Strait",
    { width: 6000, depth: 4000, height: 0.2 },
    scene,
  );
  water.position.y = -3.2;
  water.isPickable = false;
  const mat = new StandardMaterial("Lagoon", scene);
  const t = new DynamicTexture("Ripples", 512, scene, true);
  const ctx = t.getContext();
  ctx.fillStyle = "#118fa8";
  ctx.fillRect(0, 0, 512, 512);
  let seed = 27;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 820; i++) {
    ctx.fillStyle = ["#159fb2", "#12849e", "#26b5bb", "#64d4ca"][i % 4];
    ctx.fillRect(
      random() * 512,
      random() * 512,
      5 + random() * 29,
      1 + random() * 2,
    );
  }
  t.update();
  t.uScale = 75;
  t.vScale = 50;
  mat.diffuseTexture = t;
  mat.specularColor = Color3.Black();
  water.material = mat;
  water.freezeWorldMatrix();
  scene.onBeforeRenderObservable.add(() => {
    if (!preferences.getState().environment) return;
    t.uOffset = (t.uOffset + scene.getEngine().getDeltaTime() * 0.000009) % 1;
  });
}
