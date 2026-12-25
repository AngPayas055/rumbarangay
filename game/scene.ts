import { mountains } from "./mountains";
import type { Kart } from "./state";
import { paintFor } from "./garage";
import { effects } from "./effects";
import { onlineKarts, opponents } from "./opponents";
import { strait } from "./strait";
import { practice } from "./registry";
import { Scene } from "@babylonjs/core/scene";
import type { Engine } from "@babylonjs/core/Engines/engine";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { art } from "./art";
import { display } from "./kart";
import { scenery } from "./scenery";
import { chase } from "./camera";
export function world(engine: Engine, course = practice) {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.32, 0.8, 1, 1);
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogStart = 65;
  scene.fogEnd = 260;
  scene.fogColor = new Color3(0.65, 0.91, 1);
  new HemisphericLight("sky", Vector3.Up(), scene).intensity = 0.81;
  new DirectionalLight("sun", new Vector3(-0.6, -1, 0.4), scene).intensity =
    0.77;
  const make = art(scene);
  const camera = chase();
  if (course.strait) {
    scene.fogStart = 115;
    scene.fogEnd = 500;
    strait(scene, make, course.strait);
  } else if (course.environment === "circuit") scenery(make);
  else mountains(scene, course);
  const render = display(scene, make);
  if (course.environment === "strait" && scene.activeCamera)
    scene.activeCamera.maxZ = 550;
  return {
    fx: effects(scene),
    scene,
    draw: (k: Kart, dt: number, y = 0, pitch = 0, paint = paintFor(k.model)) =>
      render(k, paint, dt, y, pitch),
    peers: onlineKarts(scene, make, course),
    rivals: opponents(scene, make),
    camera,
  };
}
