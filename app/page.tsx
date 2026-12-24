"use client";
import { useEffect, useRef } from "react";
import { useHud, action } from "../game/input";
import { Mobile } from "./mobile";
export default function Game() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true,
      dispose: (() => void) | undefined;
    import("../game/engine").then((m) => {
      if (active) dispose = m.start(canvas.current!);
    });
    return () => {
      active = false;
      dispose?.();
    };
  }, []);
  const { kart: k, paused, touch, debug, fps, ready } = useHud();
  const angle = Math.round((k.yaw - k.path) * 57.296);
  return (
    <main className={"fixed inset-0 select-none " + (touch ? "mobile" : "")}>
      <canvas className="w-full h-full" ref={canvas} />
      {(k.boost || k.speed > 40) && <div className="rush" />}
      <header>
        <strong>▰▰▰</strong> RUMBARANGGAY <small>01　/　PRACTICE CIRCUIT</small>
      </header>
      <button
        aria-label="Pause"
        className="pause"
        onClick={() => action("Escape")}
      >
        Ⅱ
      </button>
      <section>
        <b>{Math.round(Math.abs(k.speed) * 3.6)}</b> {k.speed < 0 ? "R · " : ""}
        KM/H
        <div className="flex justify-between">
          <span>⚡ NITRO</span>
          {Math.floor(k.fuel)}%
        </div>
        <div className="bar">
          <div style={{ width: k.fuel + "%" }} />
        </div>
      </section>
      {!touch && (
        <footer>
          WASD　 DRIVE　　 SPACE　 DRIFT　　 SHIFT　 NITRO　　 R　 RESET　　 C　
          CAMERA　　 F　 STATS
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
      {paused && (
        <article>
          PAUSED<button onClick={() => action("Escape")}>▶ RESUME</button>
        </article>
      )}
      <div className="rotate">↻　Rotate your device to landscape</div>
    </main>
  );
}
