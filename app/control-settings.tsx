import { preferences, update } from "../game/preferences";
import { useEffect, useState } from "react";
import {
  bindings,
  actions,
  defaults,
  ranges,
  validKey,
} from "../shared/controls";
import { controls, change, calibrate, tiltTurn } from "../game/controls";
import { Mobile } from "./mobile";
import "./controls.css";
const titles = {
  sensitivity: "Tilt sensitivity",
  dead: "Dead zone (degrees)",
  size: "Button size",
  opacity: "Button opacity",
  steering: "Steering size",
  lift: "Steering height",
  actionLift: "Pedal height",
};
function SteeringMeter() {
  const [turn, set] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => set(tiltTurn()), 80);
    return () => clearInterval(timer);
  }, []);
  return <meter aria-label="Steering preview" min={-1} max={1} value={turn} />;
}
export function ControlSettings() {
  const autoGas = preferences((s) => s.autoGas);
  const { value: p, status, sensor } = controls();
  const [capture, set] = useState(-1);
  const [invalid, reject] = useState(false);
  const [message, say] = useState("");
  useEffect(() => {
    if (capture < 0) return;
    function bind(e: KeyboardEvent) {
      if (e.key === "Tab") return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (e.key === "Escape") {
        set(-1);
        return;
      }
      const code =
        e.code && e.code !== "Unidentified"
          ? e.code
          : /^[a-z]$/i.test(e.key)
            ? "Key" + e.key.toUpperCase()
            : /^[0-9]$/.test(e.key)
              ? "Digit" + e.key
              : e.key;
      if (!validKey(code)) {
        reject(true);
        return;
      }
      const keys = controls.getState().value.keys.slice(),
        other = keys.indexOf(code);
      if (other >= 0) keys[other] = keys[capture];
      keys[capture] = code;
      change({ keys });
      set(-1);
      say(bindings[actions[capture]] + " bound to " + code);
    }
    window.addEventListener("keydown", bind, true);
    return () => window.removeEventListener("keydown", bind, true);
  }, [capture]);
  return (
    <div className="settingsControls">
      <small>{status}</small>
      <label>
        Auto-accelerate
        <input
          type="checkbox"
          checked={autoGas}
          onChange={(e) => update({ autoGas: e.target.checked })}
        />
      </label>
      <Mobile preview />
      <div className="controlRow">
        <button aria-pressed={!p.tilt} onClick={() => change({ tilt: false })}>
          Touch
        </button>
        <button aria-pressed={p.tilt} onClick={() => change({ tilt: true })}>
          Enable tilt
        </button>
        <button
          disabled={sensor !== "Tilt active"}
          onClick={() => {
            calibrate();
            say("Neutral saved on this device");
          }}
        >
          Calibrate
        </button>
      </div>
      <p>{sensor}</p>
      {p.tilt && <SteeringMeter />}
      {(Object.keys(ranges) as (keyof typeof ranges)[]).map((key) => (
        <label key={key}>
          {titles[key]}
          <input
            type="range"
            aria-label={titles[key]}
            min={ranges[key][0]}
            max={ranges[key][1]}
            value={p[key]}
            onChange={(e) => change({ [key]: e.target.valueAsNumber })}
          />
          <strong>{p[key]}</strong>
        </label>
      ))}
      <label>
        Mirrored layout
        <input
          type="checkbox"
          checked={p.mirror}
          onChange={() => change({ mirror: !p.mirror })}
        />
      </label>
      <label>
        Vibration (supported devices)
        <input
          type="checkbox"
          checked={p.vibrate}
          onChange={() => change({ vibrate: !p.vibrate })}
        />
      </label>
      <details>
        <summary>Action layout</summary>
        <p>
          Choose a slot to swap buttons. Sizes use a percentage of the main
          button size.
        </p>
        {["Brake", "Gas", "Drift", "Nitro"].map((name, i) => (
          <div key={name}>
            <label>
              {name} position
              <select
                value={p.slots[i]}
                onChange={(e) => {
                  const slots = p.slots.slice(),
                    other = slots.indexOf(Number(e.target.value));
                  [slots[i], slots[other]] = [slots[other], slots[i]];
                  change({ slots });
                }}
              >
                {[
                  "Lower inner",
                  "Lower outer",
                  "Upper inner",
                  "Upper outer",
                ].map((text, n) => (
                  <option key={text} value={n + 2}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {name} size
              <input
                type="range"
                min={75}
                max={100}
                value={p.sizes[i]}
                onChange={(e) => {
                  const sizes = p.sizes.slice();
                  sizes[i] = e.target.valueAsNumber;
                  change({ sizes });
                }}
              />
              <strong>{p.sizes[i]}%</strong>
            </label>
          </div>
        ))}
      </details>
      <details>
        <summary>Keyboard bindings</summary>
        {actions.map((action, i) => (
          <label key={action}>
            {bindings[action]}
            <button
              onBlur={() => set(-1)}
              aria-pressed={capture === i}
              onClick={(e) => {
                e.currentTarget.focus();
                reject(false);
                set(i);
              }}
            >
              {capture === i
                ? invalid
                  ? "Unsupported - try again"
                  : "Press key..."
                : p.keys[i]}
            </button>
          </label>
        ))}
        <p>
          Select a binding and press a key. Esc cancels. Duplicate keys swap.
        </p>
      </details>
      <p role="status">{message}</p>
      <button
        onClick={() => {
          change({ ...defaults, general: p.general });
          say("");
        }}
      >
        Reset to defaults
      </button>
    </div>
  );
}
