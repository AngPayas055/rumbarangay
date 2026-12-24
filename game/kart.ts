import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Part } from "./art";
import type { Kart } from "./state";
export function vehicle(p: Part) {
  const root = new TransformNode("kart"),
    body = new TransformNode("shell");
  body.parent = root;
  const black = "171931",
    gold = "ffb914",
    red = "fa3626";
  const wheels: TransformNode[] = [],
    jets: TransformNode[] = [];
  p("344055", 2.3, 0.02, 3.2, 0, 0.115, 0, root, 16).material!.alpha = 0.32;
  p(black, 1.62, 0.35, 2.75, 0, 0.45, 0, body);
  p(red, 1.53, 0.45, 2.62, 0, 0.68, 0, body);
  p(gold, 1.95, 0.25, 0.52, 0, 0.48, 1.39, body);
  p(black, 0.96, 0.9, 0.28, 0, 1.15, -0.45, body).rotation.x = -0.17;
  p(black, 0.96, 0.18, 0.85, 0, 0.93, 0, body);
  const wheel = CreateTorus("steering", { diameter: 0.57, thickness: 0.08 });
  wheel.parent = body;
  wheel.position.set(0, 1.29, 0.64);
  wheel.rotation.x = 1.1;
  wheel.material = p(black, 0.5, 0.08, 0.1, 0, 1.3, 0.64, body).material;
  p(gold, 2.38, 0.14, 0.49, 0, 1.31, -1.32, body);
  for (const s of [-1, 1]) {
    p(black, 0.11, 0.6, 0.16, s * 0.65, 1, -1.32, body);
    p(red, 0.14, 0.36, 0.62, s * 1.16, 1.32, -1.32, body);
    p("ff9372", 0.43, 0.13, 0.08, s * 0.54, 0.74, -1.34, body);
    p(black, 0.32, 0.42, 0.32, s * 0.34, 0.45, -1.48, body, 12).rotation.x =
      Math.PI / 2;
    jets.push(p("49faff", 0.23, 1, 0.23, s * 0.34, 0.45, -1.68, body, 8));
    for (const z of [-1, 1]) {
      const axle = new TransformNode("axle");
      axle.parent = root;
      axle.position.set(s * 0.99, 0.46, z);
      p(black, 0.82, 0.48, 0.82, 0, 0, 0, axle, 16).rotation.z = Math.PI / 2;
      p(gold, 0.49, 0.5, 0.49, 0, 0, 0, axle, 12).rotation.z = Math.PI / 2;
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
    for (const j of jets) {
      j.rotation.x = Math.PI / 2;
      j.scaling.y =
        (k.boost ? 2 : 0.16) * (0.8 + 0.2 * Math.sin(performance.now() * 0.05));
      j.position.z = -1.65 - j.scaling.y / 2;
    }
  };
}
