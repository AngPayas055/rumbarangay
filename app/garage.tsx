import { useEffect, useRef } from "react";
import { garage, saveGarage, paintFor } from "../game/garage";
import { models, roster, labels, type Paint } from "../game/roster";
import { cfg } from "../game/config";
import "./garage.css";

function close() {
  garage.setState({ open: false, dragging: false, rev: 0 });
}
export function Garage({ lobby = false }: { lobby?: boolean }) {
  const preview = garage((s) => s.preview),
    selected = garage((s) => s.selected),
    paints = garage((s) => s.paints),
    unsaved = garage((s) => s.unsaved);
  const kart = roster[preview],
    paint = paintFor(preview);
  const drag = useRef<number | null>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  function recolor(slot: keyof Paint, value: string) {
    saveGarage(selected, {
      ...paints,
      [preview]: { ...paint, [slot]: value.slice(1) },
    });
  }
  return (
    <div className="garage" role="dialog" aria-label="Garage">
      <div
        className="turntable"
        aria-label="Rotate kart"
        role="group"
        onPointerDown={(e) => {
          if (!e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = e.clientX;
          garage.setState({ dragging: true });
        }}
        onPointerMove={(e) => {
          if (
            drag.current === null ||
            !e.currentTarget.hasPointerCapture(e.pointerId)
          )
            return;
          const delta = e.clientX - drag.current;
          drag.current = e.clientX;
          garage.setState((s) => ({ angle: s.angle - delta * 0.014 }));
        }}
        onLostPointerCapture={() => {
          drag.current = null;
          garage.setState({ dragging: false });
        }}
      >
        <div className="spinHint">&harr; &nbsp; DRAG TO ROTATE</div>
      </div>
      <div className="garagePanel">
        <div className="garageContent">
          <div className="bayTitle">
            <strong>&#9648;&#9648;&#9648;</strong> GARAGE
          </div>
          <div className="lineup">
            {models.map((m) => (
              <button
                key={m}
                aria-pressed={m === preview}
                onClick={() => garage.setState({ preview: m, rev: 0 })}
              >
                <i style={{ background: "#" + paintFor(m).body }} /> {m}
              </button>
            ))}
          </div>
          <div className="garageHeading">
            <h1>{preview}</h1>
            <button onClick={() => garage.setState({ rev: performance.now() })}>
              &#9654; Engine preview
            </button>
          </div>
          <small>{kart.role.toUpperCase()}</small>
          <p>{kart.description}</p>
          <div className="paints">
            {(["body", "accent", "spoiler"] as const).map((slot) => (
              <label key={slot}>
                <input
                  type="color"
                  aria-label={slot}
                  value={"#" + paint[slot]}
                  onChange={(e) => recolor(slot, e.target.value)}
                />
                {slot}
              </label>
            ))}
            <button
              aria-label="Reset colors"
              title="Reset colors"
              onClick={() =>
                saveGarage(selected, { ...paints, [preview]: kart.paint })
              }
            >
              &#8634;
            </button>
          </div>
          <div className="ratings">
            {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => {
              const pct = Math.round(kart.stats[key] * 100);
              return (
                <div key={key}>
                  <span>{labels[key]}</span>
                  <div>
                    <i style={{ width: (pct - 70) / 0.52 + "%" }} />
                  </div>
                  <span className="value">
                    {key === "speed"
                      ? Math.round(cfg.max * 3.6 * kart.stats.speed) + " km/h"
                      : pct + "%"}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="reference">
            100% = Agila &nbsp; / &nbsp; Higher weight resists contact
          </div>
          {unsaved && (
            <p role="status">
              Storage unavailable. Changes last for this session.
            </p>
          )}
        </div>
        <div className="garageActions">
          <button onClick={close}>
            {lobby ? "Return to Lobby" : "Return to Main Menu"}
          </button>
          <button
            onClick={() => {
              saveGarage(preview);
              close();
            }}
          >
            Select Kart
          </button>
        </div>
      </div>
    </div>
  );
}
