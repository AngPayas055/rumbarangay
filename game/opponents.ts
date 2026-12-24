import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Part } from "./art";
import type { Field } from "./field";
import type { Kart } from "./state";
import { vehicle } from "./kart";
import { nearest } from "./track";

export function opponents(scene: Scene, make: Part) {
  const models: ReturnType<typeof model>[] = [];
  const parts = new Map<string, Mesh>();
  // Bake the existing kart once, including its wheels. Instances share geometry
  // and paint except for the individually coloured body and spoiler.
  function build() {
    const template = new TransformNode("template", scene);
    vehicle(make, template);
    const groups = new Map<string, Mesh[]>();
    for (const mesh of template.getChildMeshes()) {
      const color = mesh.material!.name;
      if (color === "49faff") continue;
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
  }
  function model(color: string) {
    if (!parts.size) build();
    const root = new TransformNode("opponent", scene);
    const paint = make(color, 1, 1, 1, 0, 0, 0);
    for (const [key, source] of parts) {
      const tinted = key === "fa3626" || key === "ffb914";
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
    return { root, jets };
  }
  return (field: Field | undefined, player: Kart) => {
    const bots = field?.bots;
    for (let i = 0; i < Math.max(models.length, bots?.length ?? 0); i++) {
      const bot = bots?.[i];
      if (!bot || !field) {
        models[i].root.setEnabled(false);
        continue;
      }
      const { root, jets } = models[i] ?? (models[i] = model(bot.color));
      const k = bot.kart;
      const visible =
        !bot.done && (k.x - player.x) ** 2 + (k.z - player.z) ** 2 < 260 ** 2;
      root.setEnabled(visible);
      if (!visible) continue;
      const road = field.race.course.points;
      const { index, y, slope } = nearest(k.x, k.z, road);
      const a = road[index],
        b = road[(index + 1) % road.length];
      root.position.set(k.x, y, k.z);
      root.rotation.set(
        -Math.atan(slope * Math.cos(k.yaw - Math.atan2(b.x - a.x, b.z - a.z))),
        k.yaw,
        0,
      );
      for (const jet of jets) {
        jet.scaling.set(0.22, k.boost ? 1.9 : 0.16, 0.22);
        jet.position.z = -1.65 - jet.scaling.y / 2;
      }
    }
  };
}
