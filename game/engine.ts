import { garage, restoreGarage } from "./garage";
import { workshop } from "./workshop";
import geo from "../public/geo/juanico.json";
import { GameAudio } from "./audio";
import { nearest } from "./track";
import { practice } from "./registry";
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
  restoreGarage();
  const engine = new Engine(canvas, true);
  const audio = new GameAudio();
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
    audio.dispose();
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
    let { scene, draw, camera, rivals, fx } = world(engine),
      current = practice;
    let resultsChanged = false;
    let switching = false;
    let switchStart = 0;
    stop = listen();
    const k = spawn(garage.getState().selected);
    let bay: ReturnType<typeof workshop> | undefined;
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
        if (garage.getState().open && race.phase === "selection") {
          bay ??= workshop(engine);
          bay.frame(Math.min(0.1, engine.getDeltaTime() / 1000));
          audio.update(race, k, input(), undefined, 0, false, false);
          return;
        }
        if (bay) {
          bay.dispose();
          bay = undefined;
          k.model = garage.getState().selected;
        }
        if (current !== race.course) {
          scene.dispose();
          current = race.course;
          ({ scene, draw, camera, rivals, fx } = world(engine, current));
          switching = true;
          switchStart = performance.now();
          acc = 0;
        }
        if (switching) {
          rivals(game.field, k);
          draw(k, 0);
          camera(k, !!s.far, 1);
          scene.render();
          if (!scene.isReady()) {
            if (performance.now() - switchStart > 30000)
              throw Error("Track loading timed out");
            return;
          }
          switching = false;
          race.prepare(performance.now());
        }

        const far = s.far;
        const dt = Math.min(0.1, engine.getDeltaTime() / 1000);
        if (race.phase === "ready") acc = 0;
        const priorLight = Math.ceil(race.remaining / 1000);
        const delta = race.advance(performance.now());
        if (priorLight !== Math.ceil(race.remaining / 1000)) last = -Infinity;
        const paused = race.phase !== "racing";
        if (takeReset() && !paused) {
          if (race.mode !== "practice") {
            race.recover(k);
            acc = 0;
          } else reset(k, current);
        }
        if (!paused)
          acc += race.mode !== "practice" ? Math.min(delta, 0.1) : dt;
        const controls = input();
        while (!paused && acc >= cfg.dt) {
          if (game.field) {
            acc -= cfg.dt;
            game.field.tick(race.elapsed - acc * 1000, controls);
            if (!race.active) {
              game.finish();
              acc = 0;
              break;
            }
            continue;
          }
          const x = k.x,
            z = k.z;
          const recovered = step(k, controls, current);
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
        const field = game.field;
        if (
          paused &&
          field &&
          race.phase === "finished" &&
          field.bots.some((b) => !b.done)
        ) {
          const previousClock = field.clock;
          const finished = field.bots.filter((b) => b.done).length;
          acc += dt;
          while (acc >= cfg.dt) {
            field.tick(field.clock + cfg.dt * 1000, controls);
            acc -= cfg.dt;
          }
          resultsChanged ||=
            field.bots.filter((b) => b.done).length !== finished ||
            Math.floor(field.clock / 500) !== Math.floor(previousClock / 500);
        }
        rivals(field, k);
        onPose(k);
        const surface =
          current.environment === "strait"
            ? nearest(k.x, k.z, current.points)
            : null;
        const tangent = surface ? current.points[surface.index] : null;
        const next = surface
          ? current.points[(surface.index + 1) % current.points.length]
          : null;
        const yaw =
          tangent && next
            ? Math.atan2(next.x - tangent.x, next.z - tangent.z)
            : 0;
        const gradient = surface?.slope ?? 0;
        draw(
          k,
          paused ? 0 : dt,
          surface?.y,
          Math.atan(gradient * Math.cos(k.yaw - yaw)),
        );
        const impact = paused ? 0 : k.impact;
        k.impact = 0;
        const road = surface ?? nearest(k.x, k.z, current.points);
        const spineIndex =
          road.index < geo.mid
            ? road.index
            : geo.mid + geo.spine.length - 1 - road.index;
        const span = surface ? geo.spine[spineIndex] : undefined;
        audio.update(
          race,
          k,
          controls,
          field,
          impact,
          road.distance >= current.road,
          !!span && span.d >= geo.begin - 45 && span.d <= geo.end + 45,
        );
        fx(
          race,
          k,
          paused ? 0 : dt,
          road.y,
          gradient * Math.cos(k.yaw - yaw),
          impact,
        );
        camera(
          k,
          far,
          dt,
          surface?.y,
          gradient * Math.cos(k.path - yaw),
          impact,
        );
        scene.render();
        if (performance.now() - last > 65) {
          last = performance.now();
          if (race.phase === "loading" && scene.isReady()) {
            race.loaded();
            game.publish();
          } else if (
            (race.mode !== "practice" && race.active) ||
            resultsChanged
          ) {
            game.publish();
            resultsChanged = false;
          }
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
