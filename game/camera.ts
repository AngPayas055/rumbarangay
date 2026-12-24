import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Kart } from "./state";
export function chase() {
  const cam = new FreeCamera("follow", Vector3.Zero());
  cam.minZ = 0.2;
  let yaw = 0;
  return (k: Kart, far: boolean, dt: number, height = 0, slope = 0) => {
    if (Math.abs(k.path - yaw) > Math.PI) yaw = k.path;
    yaw += (k.path + 0.28 * (k.yaw - k.path) - yaw) * (1 - Math.exp(-9 * dt));
    const x = Math.sin(yaw),
      z = Math.cos(yaw),
      d = far ? 9 : 6.3;
    cam.position.set(
      k.x - x * d,
      height + (far ? 4.6 : 3.25) - slope * d,
      k.z - z * d,
    );
    cam.setTarget(
      new Vector3(k.x + x * 5, height + 0.99 + 5 * slope, k.z + z * 5),
    );
    cam.fov +=
      (0.83 + Math.abs(k.speed) * 0.003 + (k.boost ? 0.11 : 0) - cam.fov) *
      (1 - Math.exp(-6 * dt));
  };
}
