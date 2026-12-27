import { preferences } from "./preferences";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Kart } from "./state";
export function chase() {
  const cam = new FreeCamera("follow", Vector3.Zero());
  cam.minZ = 0.2;
  let yaw = 0,
    pulse = 0;
  const target = new Vector3();
  return (
    k: Kart,
    far: boolean,
    dt: number,
    height = 0,
    slope = 0,
    impact = 0,
    remaining = 0,
    launch = 0,
  ) => {
    if (Math.abs(k.path - yaw) > Math.PI) yaw = k.path;
    yaw += (k.path + 0.28 * (k.yaw - k.path) - yaw) * (1 - Math.exp(-9 * dt));
    const intro = (remaining / 3000) ** 2,
      angle = yaw + intro * 1.15;
    const x = Math.sin(angle),
      z = Math.cos(angle),
      d = (far ? 9 : 6.3) + intro * 2 + launch;

    const prefs = preferences.getState();
    pulse = prefs.shake
      ? Math.max(pulse * Math.exp(-22 * dt), Math.min(1, impact / 24))
      : 0;
    cam.position.set(
      k.x - x * d,
      height +
        (far ? 4.6 : 3.25) -
        slope * d +
        0.092 * pulse +
        1.6 * intro +
        (prefs.shake ? 0.035 * Math.sin(remaining * 0.066) : 0),
      k.z - z * d,
    );
    cam.setTarget(
      target.set(k.x + x * 5, height + 0.99 + 5 * slope, k.z + z * 5),
    );
    if (!prefs.fov) {
      cam.fov = 0.9;
      return;
    }
    cam.fov +=
      (0.83 +
        launch * 0.21 +
        Math.abs(k.speed) * 0.003 +
        (k.boost ? 0.11 : 0) -
        cam.fov) *
      (1 - Math.exp(-6 * dt));
  };
}
