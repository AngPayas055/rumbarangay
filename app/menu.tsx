import { useEffect, useState } from "react";
import { action } from "../game/input";
import { preferences, levels, update } from "../game/preferences";
export function Toolbar({ touch }: { touch: boolean }) {
  const [full, setFull] = useState(false);
  const [hint, setHint] = useState("");
  useEffect(() => {
    function sync() {
      setFull(!!document.fullscreenElement);
      if (!document.fullscreenElement) {
        try {
          screen.orientation?.unlock?.();
        } catch {}
      }
    }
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
  return (
    <nav>
      {touch && (
        <>
          <button aria-label="Reset" onClick={() => action("KeyR")}>
            &#8634;
          </button>
          <button onClick={() => action("KeyC")}>CAM</button>
        </>
      )}
      <button
        aria-label={full ? "Exit fullscreen" : "Enter fullscreen"}
        aria-pressed={full}
        onClick={toggle}
      >
        {full ? "Exit" : "\u26f6"}
      </button>
      <button aria-label="Pause" onClick={() => action("Escape")}>
        &#8545;
      </button>
      {hint && <span role="status">{hint}</span>}
    </nav>
  );
}
export function Menu() {
  const { quality, auto, showFPS } = preferences();
  return (
    <article>
      <div>
        <h1>PAUSED</h1>
        <button onClick={() => action("Escape")}>&#9654; RESUME</button>
        <h2>Settings</h2>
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
            checked={auto}
            onChange={(e) => update({ auto: e.target.checked })}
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
        <details>
          <summary>Install Rumbarangay</summary>Open your browser menu and
          choose Install app or Add to Home Screen. On iPhone or iPad, use the
          Safari Share menu and choose Add to Home Screen.
        </details>
      </div>
    </article>
  );
}
