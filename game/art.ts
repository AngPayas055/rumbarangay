import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
export function art(scene: Scene) {
  const colors = new Map<string, StandardMaterial>();
  function part(
    color: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    parent?: TransformNode,
    round = 0,
  ) {
    const m = round
      ? CreateCylinder(
          color,
          { diameter: 1, height: 1, tessellation: round },
          scene,
        )
      : CreateBox(color, {}, scene);
    m.scaling.set(w, h, d);
    m.position.set(x, y, z);
    m.parent = parent ?? null;
    if (!colors.has(color)) {
      const mat = new StandardMaterial(color, scene);
      mat.diffuseColor = Color3.FromHexString("#" + color);
      mat.specularColor = Color3.Black();
      colors.set(color, mat);
    }
    m.material = colors.get(color)!;
    return m;
  }
  return part;
}
export type Part = ReturnType<typeof art>;
