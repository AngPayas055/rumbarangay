import { session } from "./session";
import { preferences, loadSettings } from "./preferences";
import { clearInput } from "./input";
import { Engine } from "@babylonjs/core/Engines/engine";
import { world } from "./scene";
import { listen, input, useHud, takeReset } from "./input";
import { spawn } from "./state";
import { cfg } from "./config";
import { reset } from "./collision";
import { step } from "./physics";
export function start(
  canvas: HTMLCanvasElement,
  onError: (error: unknown) => void,
  onPose: (kart: Readonly<ReturnType<typeof spawn>>) => void,
) {
  loadSettings();
  const engine = new Engine(canvas, true);
  let recovery: number | undefined;
  engine.onContextLostObservable.add(() => {
    clearInput();
    useHud.setState({ recovering: true });
    window.clearTimeout(recovery);
    recovery = window.setTimeout(
      () => onError(new Error("Graphics recovery timed out")),
      15000,
    );
  });
  engine.onContextRestoredObservable.add(() => {
    window.clearTimeout(recovery);
    useHud.setState({ recovering: false });
  });
  function scale() {
    const mode = preferences.getState().quality;
    const ratio =
      mode === "Low"
        ? 0.65
        : mode === "Medium"
          ? 0.85
          : mode === "High"
            ? Math.min(1.5, devicePixelRatio)
            : matchMedia("(pointer:coarse)").matches
              ? 0.85
              : 1;
    engine.setHardwareScalingLevel(1 / ratio);
  }
  const unsubscribe = preferences.subscribe((s, prev) => {
    if (s.quality !== prev.quality) scale();
  });
  const observer =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => engine.resize());

  let endSession: (() => void) | undefined;
  let stop: (() => void) | undefined;
  const resize = () => engine.resize();
  function dispose() {
    window.clearTimeout(recovery);
    observer?.disconnect();
    unsubscribe();
    window.visualViewport?.removeEventListener("resize", resize);
    engine.stopRenderLoop();
    endSession?.();
    stop?.();
    window.removeEventListener("resize", resize);
    // Engine disposal also releases any partially constructed scenes.
    engine.dispose();
  }
  try {
    scale();
    observer?.observe(canvas);
    window.visualViewport?.addEventListener("resize", resize);
    const { scene, draw, camera } = world(engine);
    stop = listen();
    const k = spawn();
    const game = session(k),
      { race } = game;
    endSession = game.dispose;
    window.addEventListener("resize", resize);
    let acc = 0,
      last = 0;
    engine.runRenderLoop(() => {
      try {
        const s = useHud.getState();
        if (s.recovering) return;
        const far = s.far;
        const dt = Math.min(0.1, engine.getDeltaTime() / 1000);
        if (race.phase === "ready") acc = 0;
        const priorLight = Math.ceil(race.remaining / 1000);
        const delta = race.advance(performance.now());
        if (priorLight !== Math.ceil(race.remaining / 1000)) last = -Infinity;
        const paused = race.phase !== "racing";
        if (takeReset() && !paused) {
          if (race.mode === "trial") {
            race.recover(k);
            acc = 0;
          } else reset(k);
        }
        if (!paused) acc += race.mode === "trial" ? Math.min(delta, 0.1) : dt;
        const controls = input();
        while (!paused && acc >= cfg.dt) {
          const x = k.x,
            z = k.z;
          const recovered = step(k, controls);
          acc -= cfg.dt;
          if (race.mode === "trial") {
            if (recovered) race.recover(k);
            else race.move({ x, z }, k, race.elapsed - acc * 1000);
            if (!race.active) {
              game.finish();
              acc = 0;
              break;
            }
          }
        }
        onPose(k);
        draw(k, paused ? 0 : dt);
        camera(k, far, dt);
        scene.render();
        if (performance.now() - last > 65) {
          last = performance.now();
          if (race.phase === "loading" && scene.isReady()) {
            race.loaded();
            game.publish();
          } else if (race.mode === "trial" && race.active) game.publish();
          if (s.ready && !race.active) return;
          useHud.setState({
            kart: { ...k },
            nitroHeld: controls.nitro,
            fps: Math.round(engine.getFps()),
            ready: race.phase !== "loading",
          });
        }
      } catch (error) {
        queueMicrotask(() => onError(error));
      }
    });
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
