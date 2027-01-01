import type { Finish } from "./garage";
import type { Scene } from "@babylonjs/core/scene";
import type { Model } from "./roster";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { preferences } from "./preferences";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Part } from "./art";
import type { Kart } from "./state";
export function vehicle(
  p: Part,
  root: TransformNode,
  id: Model,
  look?: Finish,
) {
  const scene = root.getScene();
  const body = new TransformNode("shell", scene);
  body.parent = root;
  const halo = new StandardMaterial("exhaust", scene);
  root.onDisposeObservable.add(() => halo.dispose());
  halo.disableLighting = true;
  halo.emissiveColor = new Color3(0.06, 0.91, 1);
  halo.alpha = 0.28;
  const black = "171931",
    gold = "ffb914",
    red = "fa3626";
  const wheels: TransformNode[] = [],
    jets: { flame: TransformNode; glow: ReturnType<typeof CreateCylinder> }[] =
      [];
  p("344055", 2.3, 0.02, 3.2, 0, 0.115, 0, root, 16).material!.alpha = 0.32;
  p(black, 1.62, 0.35, 2.75, 0, 0.45, 0, body);
  const wing = "ffba15";
  const height = {
    Agila: 1.31,
    Kidlat: 1.48,
    Bagwis: 1.15,
    Buhawi: 1.54,
    Alon: 1.26,
  }[id];
  const span = id === "Buhawi" ? 1.74 : id === "Alon" ? 2.62 : 2.38;
  p(
    red,
    1.53,
    0.42,
    id === "Kidlat" ? 1.6 : 2.58,
    0,
    0.68,
    id === "Kidlat" ? -0.48 : 0,
    body,
  );
  if (id === "Kidlat") {
    // Formula nose and two-level front splitter.
    p(red, 0.65, 0.43, 1.69, 0, 0.65, 0.86, body).rotation.x = 0.18;
    p(gold, 2.24, 0.11, 0.48, 0, 0.28, 1.49, body);
    p(wing, span, 0.09, 0.32, 0, height - 0.25, -1.28, body);
  } else if (id === "Bagwis") {
    p(red, 2.04, 0.52, 1.55, 0, 0.64, 0.84, body, 8);
    p(gold, 2.15, 0.14, 1.68, 0, 0.44, 0.84, body, 8);
  } else if (id === "Buhawi") {
    p(gold, 2.04, 0.34, 0.35, 0, 0.59, 1.4, body);
    p(red, 1.32, 0.46, 0.88, 0, 0.94, 0.95, body);
    p(black, 0.82, 0.22, 0.43, 0, 1.21, 1, body);
    p(gold, 0.66, 0.09, 0.05, 0, 1.21, 1.22, body);
  } else if (id === "Alon") {
    p(red, 2.06, 0.45, 0.62, 0, 0.73, 1.16, body).rotation.x = 0.13;
    p(gold, 2.2, 0.12, 0.52, 0, 0.42, 1.32, body);
    p(black, 1.48, 0.17, 0.18, 0, 0.63, 1.45, body);
  } else {
    p(gold, 1.95, 0.25, 0.52, 0, 0.48, 1.39, body);
    p(red, 1.38, 0.34, 0.97, 0, 0.92, 0.97, body, 8);
    p(gold, 0.23, 0.06, 0.95, 0, 1.09, 0.97, body);
  }
  p(black, 0.96, 0.9, 0.28, 0, 1.15, -0.45, body).rotation.x = -0.17;
  p(black, 0.96, 0.18, 0.85, 0, 0.93, 0, body);
  if (look?.avatar) {
    const shell = look.avatar === "mango" ? "ff9422" : "9052ff";
    p(shell, 0.72, 0.54, 0.52, 0, 1.26, 0, body, 8);
    p(shell, 0.72, 0.6, 0.72, 0, 1.79, 0, body, 12);
    p("132b42", 0.74, 0.24, 0.74, 0, 1.8, 0.04, body, 12);
    p("73fff4", 0.44, 0.07, 0.08, 0, 1.85, 0.39, body);
    p("ffffff", 0.17, 0.03, 0.62, 0, 2.1, 0, body);
  }
  if (look?.skin)
    for (const side of [-1, 1]) {
      const stripe =
        look.skin === "pulse" ? "22ffda" : side < 0 ? "1358ff" : "ed1536";
      p(
        stripe,
        span * 0.42,
        0.025,
        0.48,
        span * 0.24 * side,
        height + 0.081,
        -1.32,
        body,
      );
      p(stripe, 0.05, 0.23, 0.96, 1.23 * side, 0.57, 0, body);
      p("ffffff", 0.05, 0.055, 0.96, 1.23 * side, 0.725, 0, body);
    }
  const wheel = CreateTorus(
    "steering",
    { diameter: 0.57, thickness: 0.08 },
    scene,
  );
  wheel.parent = body;
  wheel.position.set(0, 1.29, 0.64);
  wheel.rotation.x = 1.1;
  wheel.material = p(black, 0.5, 0.08, 0.1, 0, 1.3, 0.64, body).material;
  p(wing, span, 0.14, 0.49, 0, height, -1.32, body);
  for (const s of [-1, 1]) {
    p(
      black,
      0.11,
      height - 0.76,
      0.16,
      s * 0.65,
      (height + 0.76) / 2,
      -1.32,
      body,
    );
    p(wing, 0.12, 0.36, 0.62, s * (span / 2 - 0.04), height, -1.32, body);
    p(
      "daffff",
      0.31,
      0.12,
      0.21,
      s * (id === "Kidlat" ? 0.18 : 0.57),
      id === "Kidlat" ? 0.57 : 0.76,
      id === "Kidlat" ? 1.71 : id === "Bagwis" ? 1.51 : 1.39,
      body,
    );
    p(red, 0.52, 0.37, 1.06, s * 0.96, 0.55, 0, body);
    p(gold, 0.55, 0.08, 1.1, s * 0.96, 0.42, 0, body);
    if (id === "Kidlat") {
      p(red, 0.15, 0.39, 0.6, s * 1.07, 0.44, 1.46, body);
      p(red, 0.18, 0.76, 0.74, s * 0.65, 1.12, -0.85, body).rotation.x = 0.45;
    } else if (id === "Bagwis") {
      p(gold, 0.55, 0.14, 1.65, s * 1.01, 0.82, -0.3, body).rotation.x = 0.29;
      p(red, 0.46, 0.21, 1.6, s * 0.98, 0.91, -0.3, body).rotation.x = 0.29;
    } else if (id === "Buhawi") {
      p(black, 0.47, 0.89, 0.47, s * 0.83, 1.14, -0.77, body, 10);
      p(gold, 0.51, 0.16, 0.51, s * 0.83, 1.55, -0.77, body, 10);
      p(black, 0.37, 0.05, 0.37, s * 0.83, 1.64, -0.77, body, 10);
    } else if (id === "Alon") {
      for (const z of [-1, 1])
        p(red, 0.64, 0.22, 1.06, s * 0.96, 0.99, z, body, 8);
      p(gold, 0.13, 0.59, 0.62, s * 1.23, 0.86, -0.3, body).rotation.x = -0.56;
    }
    p("ff9372", 0.43, 0.13, 0.08, s * 0.54, 0.74, -1.34, body);
    p(black, 0.32, 0.42, 0.32, s * 0.34, 0.45, -1.48, body, 12).rotation.x =
      Math.PI / 2;
    const flame = CreateCylinder(
      "jet",
      {
        diameterTop: 1,
        diameterBottom: 0.06,
        height: 1,
        tessellation: 8,
      },
      scene,
    );
    const sample = p("49faff", 1, 1, 1, 0, 0, 0, body);
    flame.material = sample.material;
    sample.dispose();
    flame.parent = body;
    flame.position.set(s * 0.34, 0.45, -1.68);
    flame.scaling.set(0.3, 1, 0.3);
    const glow = flame.clone("glow", flame, true);
    glow.material = halo;
    glow.position.setAll(0);
    glow.scaling.set(1.8, 1.06, 1.8);
    jets.push({ flame, glow });
    for (const z of [-1, 1]) {
      const axle = new TransformNode("axle", scene);
      axle.parent = root;
      axle.position.set(s * 0.99, 0.46, z);
      p(black, 0.82, 0.48, 0.82, 0, 0, 0, axle, 16).rotation.z = Math.PI / 2;
      p(
        look?.wheels === "sun"
          ? "ffce30"
          : look?.wheels === "tide"
            ? "2bf4ff"
            : gold,
        look?.wheels?.length ? 0.63 : 0.49,
        0.5,
        look?.wheels?.length ? 0.63 : 0.49,
        0,
        0,
        0,
        axle,
        12,
      ).rotation.z = Math.PI / 2;
      p("384358", 0.51, 0.11, 0.31, 0, 0, 0, axle);
      wheels.push(axle);
    }
  }
  return (k: Kart, dt: number, y = 0, pitch = 0) => {
    root.position.set(k.x, y, k.z);
    root.rotation.x = -pitch;
    root.rotation.y = k.yaw;
    body.rotation.z = -k.steer * 0.1 * Math.min(1, Math.abs(k.speed) / 20);
    wheel.rotation.y = k.steer;
    for (const w of wheels) {
      w.rotation.x += (k.speed * dt) / 0.41;
      w.rotation.y = w.position.z > 0 ? k.steer * 0.5 : 0;
    }
    for (const { flame: j, glow } of jets) {
      glow.isVisible = k.boost && preferences.getState().particles;
      j.rotation.x = Math.PI / 2;
      j.scaling.y =
        (k.boost ? 2 : 0.16) * (0.8 + 0.2 * Math.sin(performance.now() * 0.05));
      j.position.z = -1.65 - j.scaling.y / 2;
    }
  };
}

const slots = { fa3626: "body", ffb914: "accent", ffba15: "spoiler" } as const;
export function display(scene: Scene, p: Part, disposable = false) {
  const materials = new Map<string, StandardMaterial>();
  for (const key of Object.keys(slots)) {
    const mat = new StandardMaterial(key, scene);
    mat.specularColor = new Color3(0.26, 0.26, 0.26);
    materials.set(key, mat);
  }
  let root: TransformNode | undefined,
    draw: ReturnType<typeof vehicle>,
    last: Finish | undefined;
  return (k: Kart, paint: Finish, dt: number, y = 0, pitch = 0) => {
    if (
      root?.name !== k.model ||
      last?.skin !== paint.skin ||
      last?.avatar !== paint.avatar ||
      last?.wheels !== paint.wheels
    ) {
      const old = root;
      root = undefined;
      old?.dispose();
      root = new TransformNode(k.model, scene);
      draw = vehicle(p, root, k.model, paint);
      if (disposable) {
        const current = root;
        root.onDisposeObservable.add(() => {
          if (root === current) materials.forEach((mat) => mat.dispose());
        });
      }
      for (const m of root.getChildMeshes()) {
        const mat = materials.get(m.material!.name);
        if (mat) m.material = mat;
      }
    }
    if (last !== paint) {
      for (const [key, slot] of Object.entries(slots))
        materials.get(key)!.diffuseColor = Color3.FromHexString(
          "#" + paint[slot],
        );
      last = paint;
    }
    draw(k, dt, y, pitch);
    return root;
  };
}
