import type { Model } from "./roster";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Part } from "./art";
import type { Field } from "./field";
import type { Kart } from "./state";
import type { Remote } from "./network";
import type { Track } from "./registry";
import { display, vehicle } from "./kart";
import { ground } from "./surface";

export function opponents(scene: Scene, make: Part) {
  const models: ReturnType<typeof model>[] = [];
  const templates = new Map<Model, Map<string, Mesh>>();
  // Bake each design once, including its wheels. Instances share geometry
  // and paint except for the individually coloured body and spoiler.
  function build(id: Model) {
    const parts = new Map<string, Mesh>();
    templates.set(id, parts);
    const template = new TransformNode("template", scene);
    vehicle(make, template, id);
    const groups = new Map<string, Mesh[]>();
    for (const mesh of template.getChildMeshes()) {
      const color = mesh.material!.name;
      if (color === "49faff" || color === "exhaust") continue;
      const list = groups.get(color) ?? [];
      list.push(mesh as Mesh);
      groups.set(color, list);
    }
    for (const [key, list] of groups) {
      const merged = Mesh.MergeMeshes(list, true, true)!;
      merged.isVisible = false;
      merged.isPickable = false;
      parts.set(key, merged);
    }
    template.dispose();
    return parts;
  }
  function model(color: string, name: string, id: Model) {
    const parts = templates.get(id) ?? build(id);
    const root = new TransformNode("opponent", scene);
    const paint = make(color, 1, 1, 1, 0, 0, 0);
    for (const [key, source] of parts) {
      const tinted = key === "fa3626" || key === "ffba15";
      const m = tinted
        ? source.clone(color, null, true)
        : source.createInstance(key);
      if (tinted) m.material = paint.material;
      m.parent = root;
      m.isVisible = true;
      m.isPickable = false;
    }
    paint.dispose();
    const jets = [-1, 1].map((s) =>
      make("49faff", 0.22, 0.22, 1, s * 0.34, 0.45, -2, root, 8),
    );
    for (const j of jets) j.rotation.x = Math.PI / 2;
    // One cached nameplate per kart. The depth buffer hides it behind scenery.
    const tag = nameplate(scene, root, name, color);
    return { root, jets, tag, view: new Vector3(), size: 0 };
  }
  const labels: typeof models = [];
  // Resolve overlaps in camera space, keeping the nearer driver's label.
  // Reuse the same small buffer and vectors on each render.
  scene.onBeforeRenderObservable.add(() => {
    const camera = scene.activeCamera;
    if (!camera || !models.length) return;
    labels.length = 0;
    const matrix = camera.getViewMatrix();
    for (const m of models) {
      if (!m.root.isEnabled()) continue;
      const p = m.view;
      p.copyFrom(m.root.position);
      p.y += m.tag.position.y;
      Vector3.TransformCoordinatesToRef(p, matrix, p);
      m.tag.isVisible = false;
      if (p.z < 4 || p.z > 62) continue;
      p.x /= p.z;
      p.y /= p.z;
      m.size = m.tag.scaling.x / p.z;
      labels.push(m);
    }
    labels.sort((a, b) => a.view.z - b.view.z);
    for (let i = 0; i < labels.length; i++) {
      const m = labels[i];
      m.tag.isVisible = true;
      for (let j = 0; j < i; j++) {
        const prior = labels[j],
          size = m.size + prior.size;
        if (
          prior.tag.isVisible &&
          Math.abs(prior.view.x - m.view.x) < 1.68 * size &&
          Math.abs(prior.view.y - m.view.y) < 0.5 * size
        ) {
          m.tag.isVisible = false;
          break;
        }
      }
    }
  });
  return (field: Field | undefined, player: Kart) => {
    const bots = field?.bots;
    for (let i = 0; i < Math.max(models.length, bots?.length ?? 0); i++) {
      const bot = bots?.[i];
      if (!bot || !field) {
        models[i].root.setEnabled(false);
        continue;
      }
      const { root, jets, tag } =
        models[i] ?? (models[i] = model(bot.color, bot.name, bot.kart.model));
      const k = bot.kart;
      const visible =
        !bot.done && (k.x - player.x) ** 2 + (k.z - player.z) ** 2 < 260 ** 2;
      root.setEnabled(visible);
      if (!visible) continue;
      const distance = Math.hypot(k.x - player.x, k.z - player.z);

      tag.scaling.setAll(Math.min(1.65, 0.37 + distance * 0.022));
      const { y, slope, yaw } = ground(k, field.race.course);
      root.position.set(k.x, y, k.z);
      root.rotation.set(-Math.atan(slope * Math.cos(k.yaw - yaw)), k.yaw, 0);
      for (const jet of jets) {
        jet.scaling.set(0.22, k.boost ? 1.9 : 0.16, 0.22);
        jet.position.z = -1.65 - jet.scaling.y / 2;
      }
    }
  };
}

function nameplate(
  scene: Scene,
  root: TransformNode,
  name: string,
  color: string,
) {
  const tag = CreatePlane(name, { width: 3.2, height: 0.88 }, scene);
  const mat = new StandardMaterial(name, scene);
  const texture = new DynamicTexture(
    name,
    { width: 256, height: 70 },
    scene,
    true,
  );
  const c = texture.getContext();
  c.fillStyle = "#091d38";
  c.fillRect(0, 0, 256, 70);
  c.fillStyle = "#" + color;
  c.fillRect(0, 61, 256, 9);
  c.fillStyle = "#ffffff";
  c.font = "bold 47px Arial";
  Object.assign(c, { textAlign: "center" });
  c.fillText(name, 128, 48, 242);
  texture.update();
  mat.diffuseTexture = texture;
  mat.disableLighting = true;
  mat.emissiveColor = Color3.White();
  tag.material = mat;
  tag.isPickable = false;
  tag.billboardMode = Mesh.BILLBOARDMODE_ALL;
  tag.parent = root;
  tag.position.y = 2.36;
  return tag;
}
export function onlineKarts(scene: Scene, make: Part, course: Track) {
  function create(r: Remote) {
    const render = display(scene, make, true);
    const root = render(r.kart, r.player.kart.paint, 0);
    const tag = nameplate(
      scene,
      root,
      r.player.nickname,
      r.player.kart.paint.body,
    );
    return { root, render, tag };
  }
  const models = new Map<string, ReturnType<typeof create>>();
  return (others: Map<string, Remote>, local: Kart, dt: number) => {
    for (const [id, m] of models)
      if (!others.has(id)) {
        m.tag.dispose(false, true);
        m.root.dispose();
        models.delete(id);
      }
    for (const [id, r] of others) {
      let m = models.get(id);
      if (!m) {
        m = create(r);
        models.set(id, m);
      }
      const k = r.kart,
        d = Math.hypot(k.x - local.x, k.z - local.z);
      m.root.setEnabled(d < 260);
      if (d >= 260) continue;
      const road = ground(k, course);
      m.render(
        k,
        r.player.kart.paint,
        dt,
        road.y,
        Math.atan(road.slope * Math.cos(k.yaw - road.yaw)),
      );
      m.tag.isVisible = d < 80;
      m.tag.scaling.setAll(Math.min(1.8, 0.47 + d * 0.023));
    }
  };
}
