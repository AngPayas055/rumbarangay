"use client";
import { useEffect, useRef, useState } from "react";
import { controls } from "../game/controls";
import { Social } from "./social";
import { Multiplayer } from "./multiplayer";
import { useNetwork, closeOnline } from "../game/network";
import { useRace } from "../game/session";
import { ModeSelection, RaceHUD, Results } from "./race-ui";
import { cfg } from "../game/config";
import { useHud } from "../game/input";
import { Mobile } from "./mobile";
import { Lights } from "./race-ui";
import { Menu, Toolbar } from "./menu";
import { preferences } from "../game/preferences";
import { Minimap, type MarkerUpdate } from "./minimap";
import { Launch } from "./install";
export default function Page() {
  return (
    <Launch>
      <Game />
    </Launch>
  );
}
function Game() {
  const [settings, show] = useState(false);
  const keys = controls((s) => s.value.keys);
  const online = useNetwork((s) => s.open);
  const drive = useNetwork((s) => s.drive);
  const marker = useRef<MarkerUpdate>(null);
  const showMap = preferences((s) => s.showMap);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      dispose: (() => void) | undefined;
    useHud.setState({ ready: false, recovering: false });
    const timeout = window.setTimeout(
      () => fail("The circuit took too long to load."),
      30000,
    );
    const unsubscribe = useHud.subscribe(({ ready }) => {
      if (ready) window.clearTimeout(timeout);
    });
    function cleanup() {
      if (!active) return;
      active = false;
      window.clearTimeout(timeout);
      unsubscribe();
      dispose?.();
    }
    function fail(message: string, cause?: unknown) {
      if (!active) return;
      if (cause) console.error("Circuit startup or rendering failed", cause);
      setError(message);
      cleanup();
    }
    async function launch() {
      const target = canvas.current!;
      const supported = ["webgl2", "webgl", "experimental-webgl"].some(
        (type) => {
          for (const options of [{ antialias: true, stencil: true }, {}]) {
            try {
              const gl = target.getContext(
                type,
                options,
              ) as WebGLRenderingContext | null;
              if (gl && !gl.isContextLost()) {
                target.dataset.context = type;
                target.dataset.aa = String(
                  !!gl.getContextAttributes()?.antialias,
                );
                return true;
              }
            } catch {
              /* Try simpler attributes or the next context. */
            }
          }
          return false;
        },
      );
      if (!supported) return fail("WebGL could not start on this device.");
      const { start } = await import("../game/engine");
      if (active)
        dispose = start(
          canvas.current!,
          (e) => fail("The circuit could not be rendered.", e),
          (k) => marker.current?.(k),
        );
    }
    void Promise.resolve()
      .then(() => (active ? launch() : undefined))
      .catch((e) => fail("The game could not start.", e));
    return cleanup;
  }, []);
  const lines = preferences((s) => s.lines);
  const showFPS = preferences((s) => s.showFPS);
  const {
    nitroHeld,
    recommend,
    portrait,
    recovering,
    kart: k,
    paused,
    touch,
    debug,
    fps,
    ready,
  } = useHud();
  const course = useRace((s) => s.course);
  const phase = useRace((s) => s.phase),
    trial = useRace((s) => s.mode === "trial" || s.mode === "quick");
  const playing = useHud((s) => s.playing);
  if (error)
    return (
      <main className="startup-error">
        <div role="alert">
          <strong>RUMBARANGAY</strong>
          <h1>{error}</h1>
          <ul>
            <li>
              Check your internet connection and close other games or tabs.
            </li>
            <li>
              Enable graphics acceleration in your browser settings, then
              restart the browser.
            </li>
            <li>
              Update your browser and graphics drivers, or try another
              WebGL-compatible browser or device.
            </li>
          </ul>
          <button onClick={() => window.location.reload()}>Retry</button>
        </div>
      </main>
    );
  const angle = Math.round((k.yaw - k.path) * 57.296);
  return (
    <main
      onContextMenu={(e) => e.preventDefault()}
      className={"game fixed inset-0 select-none " + (touch ? "mobile" : "")}
    >
      <canvas className="w-full h-full" ref={canvas} />
      <div className="hud tools" hidden={portrait || recovering}>
        <Toolbar
          touch={touch}
          driving={
            playing && !paused && !drive?.finished && phase !== "selection"
          }
        />
      </div>
      <Social
        visible={!portrait && !settings && !playing && !drive && !recovering}
      />
      {online && <Multiplayer close={closeOnline} />}
      {portrait ? (
        <div className="rotate">
          <i />
          Rotate your device to landscape
        </div>
      ) : recovering ? (
        <div className="rotate">Restoring graphics...</div>
      ) : recommend ? null : phase === "selection" ? (
        online ? null : settings ? (
          <Menu main close={() => show(false)} />
        ) : (
          <ModeSelection settings={() => show(true)} />
        )
      ) : phase === "finished" ? (
        <Results />
      ) : drive?.finished ? null : paused ? (
        <Menu />
      ) : (
        <div className={trial ? "hud trial" : "hud"}>
          {drive?.latest && (
            <Lights
              value={
                drive.latest.countdown
                  ? Math.ceil(drive.latest.countdown / 1000)
                  : drive.latest.tick < drive.lobby.hz * 0.85
                    ? "GO!"
                    : ""
              }
            />
          )}
          {trial && <RaceHUD />}
          {showMap && ready && (
            <Minimap
              ref={marker}
              local={drive ? k : undefined}
              participants={
                drive
                  ? Array.from(drive.others.values(), (r) => ({
                      ...r.kart,
                      id: r.player.id,
                      kind: "racer" as const,
                    }))
                  : undefined
              }
              renderParticipant={
                drive
                  ? (p) => (
                      <circle
                        data-peer={p.id}
                        r={4.5}
                        fill={
                          "#" + drive?.others.get(p.id)?.player.kart.paint.body
                        }
                        stroke="white"
                        strokeWidth={1.3}
                      >
                        <title>{drive.others.get(p.id)?.player.nickname}</title>
                      </circle>
                    )
                  : undefined
              }
            />
          )}
          {lines && (
            <div
              className={k.boost || k.speed > 32 ? "rush" : "rush still"}
              style={{
                opacity: k.boost
                  ? 0.96
                  : Math.min(0.7, Math.max(0, (k.speed - 32) / 30)),
              }}
            />
          )}
          {!trial && (
            <header>
              <strong>▰▰▰</strong> RUMBARANGAY{" "}
              <small>{course.name.toUpperCase()}</small>
            </header>
          )}

          <section>
            {showFPS && <em>{fps} FPS</em>}
            <b>{Math.round(Math.abs(k.speed) * 3.6)}</b>{" "}
            {k.speed < 0 ? "R · " : ""}
            KM/H
            <div className="flex justify-between">
              <span>
                {nitroHeld && !k.boost && k.fuel < cfg.minFuel
                  ? "NEED " + cfg.minFuel + "%"
                  : "\u26a1 NITRO"}
              </span>
              {Math.floor(k.fuel)}%
            </div>
            <div className="bar">
              <div style={{ width: k.fuel + "%" }} />
            </div>
          </section>
          {!touch && (
            <footer>
              {keys
                .slice(0, 4)
                .map((k) => k.replace("Key", ""))
                .join(" ")}{" "}
              DRIVE · {keys[4]} DRIFT · {keys[5]} NITRO · {keys[6]} RESET ·{" "}
              {keys[7]} CAMERA · {keys[8]} STATS
            </footer>
          )}
          {touch && <Mobile />}
          {debug && (
            <pre>
              FPS {fps}　 V {(Math.sin(k.path) * k.speed).toFixed(1)},{" "}
              {(Math.cos(k.path) * k.speed).toFixed(1)} m/s
              <br />
              ANGLE {angle}°　 STEER {k.steer.toFixed(2)}
              <br />
              GRIP {k.grip.toFixed(2)}　 DRIFT {String(k.slide)}
            </pre>
          )}
          <output>
            {!ready
              ? "LOADING CIRCUIT…"
              : k.boost
                ? "NITRO!"
                : k.slide
                  ? (k.chain
                      ? "CHAIN!"
                      : Math.abs(angle) > 45
                        ? "COUNTERSTEER"
                        : k.quality > 0.55
                          ? "CLEAN DRIFT"
                          : "DRIFT") +
                    "　" +
                    Math.abs(angle) +
                    "°"
                  : ""}
          </output>
        </div>
      )}{" "}
    </main>
  );
}
