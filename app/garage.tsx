import { GarageBalance, Shop } from "./shop";
import { useEffect, useRef } from "react";
import {
  garage,
  saveGarage,
  paintFor,
  equip,
  syncGarage,
} from "../game/garage";
import { models, roster, labels, type Paint } from "../game/roster";
import { cfg } from "../game/config";
import "./garage.css";

function close() {
  const { wallet, busy } = garage.getState();
  if (busy) return;
  garage.setState({
    ...(wallet?.revision ? { paints: wallet.paints } : {}),
    zoom: 1,
    open: false,
    shop: false,
    tryOn: null,
    dragging: false,
    rev: 0,
  });
}
export function Garage({ lobby = false }: { lobby?: boolean }) {
  const preview = garage((s) => s.preview),
    selected = garage((s) => s.selected),
    paints = garage((s) => s.paints),
    unsaved = garage((s) => s.unsaved);
  const shop = garage((s) => s.shop),
    trial = garage((s) => s.tryOn);
  const kart = roster[preview],
    paint = paintFor(preview);
  const busy = garage((s) => s.busy),
    owner = garage((s) => s.owner),
    wallet = garage((s) => s.wallet);
  useEffect(() => {
    if (owner) void syncGarage();
  }, [owner]);
  const touches = useRef(new Map<number, number[]>());
  const gap = useRef(0);
  function zoom(factor: number) {
    garage.setState((s) => ({
      zoom: Math.max(0.62, Math.min(1.38, s.zoom * factor)),
    }));
  }
  function distance() {
    const [a, b] = [...touches.current.values()];
    return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
  }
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
        onWheel={(e) => zoom(e.deltaY > 0 ? 1.1 : 0.9)}
        onPointerDown={(e) => {
          touches.current.set(e.pointerId, [e.clientX, e.clientY]);
          gap.current = distance();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = e.clientX;
          garage.setState({ dragging: true });
        }}
        onPointerMove={(e) => {
          if (touches.current.has(e.pointerId))
            touches.current.set(e.pointerId, [e.clientX, e.clientY]);
          if (touches.current.size > 1) {
            const d = distance();
            if (d && gap.current) zoom(gap.current / d);
            gap.current = d;
            return;
          }
          if (
            drag.current === null ||
            !e.currentTarget.hasPointerCapture(e.pointerId)
          )
            return;
          const delta = e.clientX - drag.current;
          drag.current = e.clientX;
          garage.setState((s) => ({ angle: s.angle - delta * 0.014 }));
        }}
        onLostPointerCapture={(e) => {
          touches.current.delete(e.pointerId);
          drag.current = null;
          garage.setState({ dragging: false });
        }}
      >
        <div className="pitZoom" onPointerDown={(e) => e.stopPropagation()}>
          <button aria-label="Zoom out" onClick={() => zoom(1.15)}>
            −
          </button>
          <button onClick={() => garage.setState({ zoom: 1, angle: 2.08 })}>
            Reset view
          </button>
          <button aria-label="Zoom in" onClick={() => zoom(0.85)}>
            +
          </button>
        </div>
        <div className="spinHint">&harr; &nbsp; DRAG TO ROTATE</div>
      </div>
      <div className="garagePanel">
        <div className="bayTitle">
          <strong>&#9648;&#9648;&#9648;</strong> {shop ? "SHOP" : "GARAGE"}
        </div>
        <div className="garageContent">
          <GarageBalance />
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
          {!shop && (
            <>
              <div className="garageHeading">
                <h1>{preview}</h1>
                <button
                  onClick={() => garage.setState({ rev: performance.now() })}
                >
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
                    saveGarage(selected, {
                      ...paints,
                      [preview]: { ...paint, ...kart.paint },
                    })
                  }
                >
                  &#8634;
                </button>
              </div>
            </>
          )}
          <Shop />
          {!shop && (
            <>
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
                          ? Math.round(cfg.max * 3.6 * kart.stats.speed) +
                            " km/h"
                          : pct + "%"}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="reference">
                100% = Agila &nbsp; / &nbsp; Higher weight resists contact
              </div>
            </>
          )}
          {unsaved && (
            <p role="status">
              Storage unavailable. Changes last for this session.
            </p>
          )}
        </div>
        {trial && (
          <button
            className="trialStop"
            onClick={() => garage.setState({ tryOn: null })}
          >
            Previewing {trial.title} &#215; Clear
          </button>
        )}
        <div className="garageActions">
          <button onClick={close}>
            {lobby ? "Return to Lobby" : "Return to Main Menu"}
          </button>
          <button
            disabled={busy || !!trial || (!!owner && !wallet)}
            onClick={async () => {
              if (await equip(preview)) close();
            }}
          >
            Select Kart
          </button>
        </div>
      </div>
    </div>
  );
}
