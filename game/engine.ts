import { useNetwork } from "./network";
import { idle } from "../shared/drive";
import { ground } from "./surface";
import { garage, restoreGarage } from "./garage";
import { workshop } from "./workshop";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { GameAudio } from "./audio";

import type { Track } from "./registry";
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
  const engine = new Engine(canvas, canvas.dataset.aa !== "false", {
    disableWebGL2Support:
      !!canvas.dataset.context && canvas.dataset.context !== "webgl2",
  });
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
    let active: ReturnType<typeof world> | undefined,
      current: Track | undefined;
    const menuColor = new Color4(0.025, 0.08, 0.17, 1);
    let previousView = "";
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
        if (!race.mode) {
          if (active) {
            active.scene.dispose();
            active = undefined;
            current = undefined;
            switching = false;
            acc = 0;
          }
          if (race.phase === "loading") {
            race.loaded();
            game.publish();
            useHud.setState({ ready: true });
          }
          if (garage.getState().open) {
            bay ??= workshop(engine);
            bay.frame(Math.min(0.1, engine.getDeltaTime() / 1000));
          } else {
            if (bay) {
              bay.dispose();
              bay = undefined;
            }
            engine.clear(menuColor, true, true, true);
          }
          audio.update(race, k, input(), undefined, 0, false, false);
          return;
        }
        if (bay) {
          bay.dispose();
          bay = undefined;
          k.model = garage.getState().selected;
        }
        if (!active || current !== race.course) {
          active?.scene.dispose();
          current = race.course;
          active = world(engine, current);
          switching = true;
          switchStart = performance.now();
          acc = 0;
        }
        const { scene, draw, camera, rivals, fx, peers } = active;
        const network = useNetwork.getState().drive;
        const paint = network?.lobby.players.find((p) => p.id === network.id)
          ?.kart.paint;
        if (switching) {
          if (network) peers(network.others, k, 0);
          rivals(game.field, k);
          const start = ground(k, current);
          draw(k, 0, start.y, Math.atan(start.slope), paint);
          camera(k, !!s.far, 1, start.y, start.slope);
          scene.render();
          if (!scene.isReady()) {
            if (performance.now() - switchStart > 30000)
              throw Error("Track loading timed out");
            return;
          }
          switching = false;
          network?.ready();
          race.prepare(performance.now());
        }

        const far = s.far;
        const dt = Math.min(0.1, engine.getDeltaTime() / 1000);
        if (race.phase === "ready") acc = 0;
        const priorLight = Math.ceil(race.remaining / 1000);
        const delta = race.advance(performance.now());
        if (priorLight !== Math.ceil(race.remaining / 1000)) last = -Infinity;
        const paused = race.phase !== "racing";
        const controls =
          network && (paused || network.finished || !network.connected)
            ? idle
            : input();
        if (network) {
          network.advance(dt, controls, takeReset() && !paused);
          Object.assign(k, network.local);
          peers(network.others, network.target?.kart ?? k, dt);
          acc = 0;
        } else if (takeReset() && !paused) {
          if (race.mode !== "practice") {
            race.recover(k);
            acc = 0;
          } else reset(k, current);
        }
        if (!paused && !network)
          acc += race.mode !== "practice" ? Math.min(delta, 0.1) : dt;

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
        const bots = race.phase === "finished" ? field?.bots : undefined;
        const bot =
          bots?.find((b) => !b.done && b.id === s.watching) ??
          bots?.find((b) => !b.done);
        if (bot && bot.id !== s.watching) useHud.setState({ watching: bot.id });
        const follow = network?.target?.kart ?? bot?.kart;
        rivals(field, follow ?? k);
        onPose(k);
        const road = ground(k, current),
          { yaw, slope: gradient } = road;
        const model = draw(
          k,
          paused ? 0 : dt,
          road.y,
          Math.atan(gradient * Math.cos(k.yaw - yaw)),
          paint,
        );
        model.setEnabled(!follow);
        const view = bot?.id ?? network?.target?.player.id ?? "";
        if (view !== previousView) {
          previousView = view;
          if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
            canvas.animate([{ opacity: 0.15 }, { opacity: 1 }], {
              duration: 380,
              easing: "ease-out",
            });
        }
        const impact = paused ? 0 : k.impact;
        k.impact = 0;

        const light = network ? network.latest?.countdown : race.remaining;
        const elapsed = network
          ? ((network.latest?.tick || 0) * 1000) / network.lobby.hz
          : race.mode === "practice"
            ? 0
            : race.elapsed;
        audio.update(
          race,
          k,
          controls,
          field,
          impact,
          road.distance >= current.road,
          current.coastal?.(road.index) ?? false,
          network?.others.values(),
          network ? light : undefined,
          network?.finished,
        );
        fx(
          race,
          k,
          paused ? 0 : dt,
          road.y,
          gradient * Math.cos(k.yaw - yaw),
          impact,
          network?.others.values(),
        );
        if (follow) {
          const surface = ground(follow, current);
          camera(
            follow,
            false,
            dt,
            surface.y,
            surface.slope * Math.cos(follow.path - surface.yaw),
          );
        } else
          camera(
            k,
            far,
            dt,
            road.y,
            gradient * Math.cos(k.path - yaw),
            impact,
            light,
            elapsed > 0 ? Math.max(0, 1 - elapsed / 750) ** 2 : 0,
          );
        scene.render();
        if (performance.now() - last > 65) {
          last = performance.now();
          if ((race.mode !== "practice" && race.active) || resultsChanged) {
            game.publish();
            resultsChanged = false;
          }
          if (s.ready && !race.active) return;
          useHud.setState({
            kart: { ...k },
            nitroHeld: controls.nitro,
            fps: Math.round(engine.getFps()),
            ready: true,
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
