import { useBackdrop } from "./use-backdrop";
import { createPortal } from "react-dom";
import { ControlSettings } from "./control-settings";
import { useNetwork } from "../game/network";
import { Attribution } from "./race-ui";
import { choose, useRace } from "../game/session";
import { useEffect, useState } from "react";
import { canRecommend, isStandalone, rememberChoice } from "../game/fullscreen";
import { action, clearInput, useHud } from "../game/input";
import { preferences, levels, update } from "../game/preferences";
function FullIcon({ exit = false }: { exit?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="square"
    >
      <path
        d={
          exit
            ? "M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6"
            : "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"
        }
      />
    </svg>
  );
}
function dismiss() {
  rememberChoice();
  clearInput();
  useHud.setState({ recommend: false });
}
export function Toolbar({
  touch,
  driving,
}: {
  touch: boolean;
  driving: boolean;
}) {
  // Native modal dialogs sit above all z-index layers and make siblings inert.
  const [modal, setModal] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    const sync = () =>
      setModal(document.querySelector<HTMLDialogElement>("dialog[open]"));
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
      childList: true,
    });
    sync();
    return () => observer.disconnect();
  }, []);
  const recommend = useHud((s) => s.recommend);
  const [hideToggle, setHideToggle] = useState(false);
  const [full, setFull] = useState(false);
  const [hint, setHint] = useState("");
  useEffect(() => {
    function sync() {
      setFull(!!document.fullscreenElement);
      setHideToggle(isStandalone() && !document.fullscreenEnabled);
      if (document.fullscreenElement && useHud.getState().recommend) dismiss();
      if (!document.fullscreenElement && !isStandalone()) {
        try {
          screen.orientation?.unlock?.();
        } catch {}
      }
    }
    if (isStandalone() && navigator.maxTouchPoints) {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      void orientation?.lock?.("landscape").catch(() => {});
    }
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  useEffect(() => {
    if (hint) {
      const t = setTimeout(() => setHint(""), 4000);
      return () => clearTimeout(t);
    }
  }, [hint]);
  async function toggle() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      if (
        !document.documentElement.requestFullscreen ||
        document.fullscreenEnabled === false
      ) {
        setHint("Fullscreen unavailable. Try Add to Home Screen.");
        return;
      }
      await document.documentElement.requestFullscreen({
        navigationUI: "hide",
      });
      if (recommend) dismiss();
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      if (navigator.maxTouchPoints && document.fullscreenElement) {
        try {
          await orientation?.lock?.("landscape");
        } catch {
          /* Rotation remains manual. */
        }
      }
    } catch {
      setHint("Fullscreen is unavailable in this browser.");
    }
  }
  const fullscreenBackdrop = useBackdrop(() => {
    setHint("");
    dismiss();
  });
  if (recommend)
    return (
      <div
        {...fullscreenBackdrop}
        className="fs-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fs-title"
        aria-describedby="fs-description"
      >
        <div className="fs-card">
          <FullIcon />
          <h1 id="fs-title">BETTER IN FULLSCREEN</h1>
          <p id="fs-description">
            Enjoy a wider view of the track and more room for your racing
            controls.
          </p>
          {hint && <p role="status">{hint}</p>}
          <button className="fs-enter" onClick={toggle}>
            ENTER FULLSCREEN
          </button>
          <button
            className="fs-skip"
            onClick={() => {
              setHint("");
              dismiss();
            }}
          >
            Continue without fullscreen
          </button>
        </div>
      </div>
    );
  const highlight = driving && touch && !full && canRecommend();
  const toolbar = (
    <nav
      aria-label="Display controls"
      className={driving ? "driveTools" : "screenTools"}
    >
      {driving && touch && (
        <>
          <button aria-label="Reset" onClick={() => action("KeyR")}>
            &#8634;
          </button>
          <button onClick={() => action("KeyC")}>CAM</button>
        </>
      )}
      {(!hideToggle || full) && (
        <button
          type="button"
          className={
            highlight ? "fs-highlight fullscreenToggle" : "fullscreenToggle"
          }
          aria-label={full ? "Exit fullscreen" : "Enter fullscreen"}
          aria-pressed={full}
          onClick={toggle}
        >
          {touch ? (
            <>
              <FullIcon exit={full} />
            </>
          ) : full ? (
            "Exit"
          ) : (
            "\u26f6"
          )}
        </button>
      )}
      {driving && (
        <button aria-label="Pause" onClick={() => action("Escape")}>
          &#8545;
        </button>
      )}
      {hint && <span role="status">{hint}</span>}
    </nav>
  );
  return modal ? createPortal(toolbar, modal) : toolbar;
}
export function Menu({
  main = false,
  close,
}: { main?: boolean; close?: () => void } = {}) {
  const backdrop = useBackdrop(main ? close : undefined);
  const [controls, tab] = useState(main);
  const [home, setHome] = useState(false);
  const [editing, edit] = useState(false);
  const online = useNetwork((s) => !!s.drive);
  const bridge = useRace((s) => s.course.environment !== "circuit");
  const trial = useRace((s) => s.mode === "trial" || s.mode === "quick");
  const { quality, autoGas, showFPS, showMap } = preferences();
  if (online && home && !main) {
    if (editing) return <Menu main close={() => edit(false)} />;
    return (
      <div className="race-panel circuitScreen">
        <div className="picker">
          <div className="circuitTop">
            <h1>
              RUMBA<span>RANGAY</span>
            </h1>
            <button onClick={() => edit(true)}>Settings</button>
          </div>
          <div className="circuitTitle">
            <small>RACE IN PROGRESS</small>
          </div>
          <p>Your seat is connected. The race clock is still running.</p>
          <div className="choices">
            <button aria-label="Leave Room" onClick={() => choose(null)}>
              Leave Room<p>Retire and choose another mode</p>
            </button>
            <button
              aria-label="Return to Race"
              onClick={() => action("Escape")}
            >
              Return to Race<p>Resume driving</p>
            </button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <article className={main ? "settingsBackdrop" : undefined} {...backdrop}>
      <div>
        {main ? (
          <>
            <h1>Settings</h1>
            <button onClick={close}>Done</button>
          </>
        ) : (
          <>
            <h1>{online ? "ONLINE" : "PAUSED"}</h1>
            {online && <p>Controls paused. Other drivers are still moving.</p>}
            <button onClick={() => action("Escape")}>&#9654; RESUME</button>
            <div className="race-actions">
              {trial && (
                <button
                  onClick={() => {
                    if (window.confirm("Restart and discard this run?"))
                      choose(useRace.getState().mode);
                  }}
                >
                  Restart Race
                </button>
              )}
              <button
                onClick={() => {
                  if (online) setHome(true);
                  else if (
                    !trial ||
                    window.confirm("Leave this race and discard your times?")
                  )
                    choose(null);
                }}
              >
                Main Menu
              </button>
            </div>
          </>
        )}
        <div className="controlRow">
          <button aria-pressed={!controls} onClick={() => tab(false)}>
            General
          </button>
          <button aria-pressed={controls} onClick={() => tab(true)}>
            Controls
          </button>
        </div>
        {controls ? (
          <ControlSettings />
        ) : (
          <>
            <label>
              Graphics
              <select
                value={quality}
                onChange={(e) =>
                  update({ quality: e.target.value as typeof quality })
                }
              >
                {levels.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            <label>
              Auto-accelerate
              <input
                type="checkbox"
                checked={autoGas}
                onChange={(e) => update({ autoGas: e.target.checked })}
              />
            </label>
            <label>
              Show FPS
              <input
                type="checkbox"
                checked={showFPS}
                onChange={(e) => update({ showFPS: e.target.checked })}
              />
            </label>
            <label>
              Show minimap
              <input
                type="checkbox"
                checked={showMap}
                onChange={(e) => update({ showMap: e.target.checked })}
              />
            </label>
            <details className="mixer">
              <summary>Audio &amp; effects</summary>
              <EffectsSettings />
            </details>
            {bridge && (
              <p className="credit">
                <Attribution />
              </p>
            )}
            <details>
              <summary>About Rumbarangay</summary>
              Rumbarangay contains fictionalized representations of real
              Philippine locations. The game is not affiliated with or endorsed
              by any institution depicted or referenced.
            </details>
            <details>
              <summary>Install Rumbarangay</summary>Open your browser menu and
              choose Install app or Add to Home Screen. On iPhone or iPad, use
              the Safari Share menu and choose Add to Home Screen.
            </details>
          </>
        )}
      </div>
    </article>
  );
}

function EffectsSettings() {
  const settings = preferences();
  return (
    <>
      <label>
        Mute audio
        <input
          type="checkbox"
          checked={settings.muted}
          onChange={(e) => update({ muted: e.target.checked })}
        />
      </label>
      {(
        [
          ["master", "Master"],
          ["music", "Music"],
          ["effects", "Sound effects"],
          ["engine", "Engine"],
          ["ambience", "Ambience"],
        ] as const
      ).map(([key, title]) => (
        <label key={key}>
          {title}
          <input
            type="range"
            min={0}
            max={100}
            aria-label={title}
            value={settings[key]}
            onChange={(e) => update({ [key]: e.target.valueAsNumber })}
          />
          <span>{settings[key]}%</span>
        </label>
      ))}
      {(
        [
          ["particles", "Particle effects"],
          ["shake", "Camera shake"],
          ["lines", "Speed lines"],
          ["fov", "Dynamic field of view"],
          ["environment", "Environmental effects"],
        ] as const
      ).map(([key, title]) => (
        <label key={key}>
          {title}
          <input
            type="checkbox"
            checked={settings[key]}
            onChange={(e) => update({ [key]: e.target.checked })}
          />
        </label>
      ))}
    </>
  );
}
