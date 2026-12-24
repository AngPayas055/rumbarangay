import { Engine } from "@babylonjs/core/Engines/engine";
import { world } from "./scene";
import { listen, input, useHud, takeReset } from "./input";
import { spawn } from "./state";
import { cfg } from "./config";
import { reset } from "./collision";
import { step } from "./physics";
export function start(canvas: HTMLCanvasElement) {
  const engine = new Engine(canvas, true),
    { scene, draw, camera } = world(engine);
  const stop = listen(),
    k = spawn(),
    resize = () => engine.resize();
  window.addEventListener("resize", resize);
  let acc = 0,
    last = 0;
  engine.runRenderLoop(() => {
    const { paused, far } = useHud.getState();
    const dt = Math.min(0.1, engine.getDeltaTime() / 1000);
    if (takeReset()) reset(k);
    if (!paused) acc += dt;
    const controls = input();
    while (acc >= cfg.dt) {
      step(k, controls);
      acc -= cfg.dt;
    }
    draw(k, paused ? 0 : dt);
    camera(k, far, dt);
    scene.render();
    if (performance.now() - last > 65) {
      last = performance.now();
      useHud.setState({
        kart: { ...k },
        fps: Math.round(engine.getFps()),
        ready: scene.isReady(),
      });
    }
  });
  return () => {
    engine.stopRenderLoop();
    stop();
    window.removeEventListener("resize", resize);
    scene.dispose();
    engine.dispose();
  };
}
