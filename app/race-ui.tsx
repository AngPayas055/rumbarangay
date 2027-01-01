import { request as accountRequest } from "./accounts";
import { Notices } from "./admin";
import { Install } from "./install";
import { Feed, Rejoin } from "./multiplayer";
import { useHud } from "../game/input";
import { AccountButton } from "./accounts";
import build from "../build-info.json";
import { useNetwork } from "../game/network";
import { Garage } from "./garage";
import { garage } from "../game/garage";
import { levelsAI } from "../game/driver";
import { aiConfig } from "../game/field";
import { useEffect, useRef, useState } from "react";
import { preferences, update } from "../game/preferences";
import { circuits, training, loadTrack } from "../game/catalog";
import type { Mode } from "../game/race";
import { readBest } from "../game/records";
import { choose, useRace, circuitChoice } from "../game/session";
import { time } from "../game/race";
import { rules as defaults } from "../game/gates";
import "./race.css";
import "./circuits.css";

function Backdrop({ file }: { file: string }) {
  const water = file === "juanico",
    farm = file === "highland";
  return (
    <g className="horizon">
      <circle cx="252" cy="65" r="36" fill={farm ? "#ffc85a" : "#ffdf91"} />
      <path
        fill={water ? "#2c8695" : farm ? "#a4655e" : "#307f76"}
        d="M-430 135L-300 35 -176 89 -118 31 41 135 130 90 198 135 330 60 630 110V200H-430Z"
      />
      <path
        fill={farm ? "#663960" : "#144055"}
        d="M-430 153L-223 76 -114 125 -41 104 92 158 167 123 244 153 384 83 588 139V200H-430Z"
      />
      {water ? (
        <>
          <path fill="#0e607a" d="M-410 157H600V200H-410Z" />
          <path
            fill="none"
            stroke="#30c6af"
            strokeWidth="6"
            d="M-420 145H590M-178 180V145L-136 96 -96 145 -56 96 -16 145V180M-96 180V145M245 180V145L285 96 325 145 365 96 405 145V180M325 180V145"
          />
        </>
      ) : farm ? (
        <path
          fill="#bf9153"
          d="M-370 166L-65 130 108 190 390 133 600 200H-370Z"
        />
      ) : (
        <path
          fill="#135244"
          d="M-370 200L-196 127 -128 153 -93 121 25 190 150 176 298 123 360 158 480 118V200Z"
        />
      )}
      <path
        fill="#061931"
        opacity=".72"
        d="M-510 136L-180 161 40 208 323 149 610 179V215H-510Z"
      />
    </g>
  );
}
export function ModeSelection({ settings }: { settings: () => void }) {
  const id = circuitChoice((s) => s.id),
    rules = circuits.find((c) => c.trackId === id) ?? training;
  const difficulty = preferences((s) => s.difficulty);
  const quick = rules.file ? readBest(rules, "quick", difficulty) : null;
  const best = readBest(rules);
  const request = useRef<AbortController | null>(null);
  const [busy, loading] = useState(false),
    [error, failed] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  async function begin(mode: Mode) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    loading(true);
    failed(false);
    try {
      const notices = await accountRequest("notices").catch(() => null);
      const closed = notices?.notices?.find(
        (n: { kind: string }) =>
          n.kind === "Maintenance" || n.kind === "Draining",
      );
      if (closed) {
        if (!controller.signal.aborted) window.alert(closed.body);
        return;
      }
      const track = await loadTrack(rules, controller.signal);
      if (!controller.signal.aborted) choose(mode, track, difficulty);
    } catch {
      if (!controller.signal.aborted) failed(true);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) loading(false);
    }
  }
  const open = garage((s) => s.open),
    selected = garage((s) => s.selected);
  if (open) return <Garage />;
  return (
    <div className="race-panel circuitScreen">
      {!busy && (
        <small
          style={{
            position: "fixed",
            right: "max(8px, env(safe-area-inset-right))",
            bottom: "max(4px, env(safe-area-inset-bottom))",
            pointerEvents: "none",
            font: "10px monospace",
            color: "#ffffffaa",
            textShadow: "0 1px 3px black",
          }}
        >
          {build.environment.toUpperCase()} &middot; v{build.version} &middot;
          Build {build.build} &middot; {build.sha}
        </small>
      )}
      <div className="picker" inert={busy}>
        <div className="circuitTop">
          <h1>
            RUMBA<span>RANGAY</span>
          </h1>
          <AccountButton />
          <button
            className="menuShop"
            onClick={() =>
              garage.setState({
                open: true,
                shop: true,
                preview: selected,
                angle: 2.08,
              })
            }
          >
            Shop
          </button>
          <button
            className="openGarage"
            aria-label="Garage"
            onClick={() =>
              garage.setState({
                open: true,
                shop: false,
                preview: selected,
                angle: 2.08,
              })
            }
          >
            &#9648;&#9648;&#9648; Garage <span>{selected} &#8599;</span>
          </button>
        </div>
        <Notices />
        <div className="circuitTitle">
          <small>CHOOSE CIRCUIT</small>
          {!busy && <Install />}
          <Rejoin
            join={(resumeCode) =>
              useNetwork.setState({ open: true, resumeCode })
            }
          />
          <button onClick={settings}>Settings</button>
          <button
            aria-pressed={rules === training}
            onClick={() => circuitChoice.setState({ id: training.trackId })}
          >
            Practice Circuit
          </button>
        </div>
        <div className="courses">
          {circuits.map((t, i) => (
            <button
              key={t.trackId}
              aria-pressed={rules === t}
              aria-label={t.name}
              onClick={() => {
                failed(false);
                circuitChoice.setState({ id: t.trackId });
              }}
            >
              <svg
                viewBox="0 0 200 200"
                aria-hidden="true"
                className="routeArt"
              >
                <Backdrop file={t.file} />
                <path
                  d={t.preview}
                  fill="none"
                  stroke="#04152d"
                  strokeWidth={i ? 10 : 8}
                  strokeLinejoin="round"
                />
                <path
                  d={t.preview}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={i ? 5 : 3}
                  strokeLinejoin="round"
                />
              </svg>
              <div>
                <small>
                  0{i + 1} / {(t.length / 1000).toFixed(1)} KM
                </small>
                {t.file === "juanico" ? "San Juanico Circuit" : t.name}
                <p>{t.region}</p>
              </div>
            </button>
          ))}
        </div>
        <div className="circuitInfo">
          <div>
            <strong>{rules.name}</strong> &middot; {rules.description}
            <p>
              {rules.difficulty} &middot; {(rules.length / 1000).toFixed(2)} km
              &middot; {rules.laps} {rules.laps === 1 ? "lap" : "laps"} &middot;{" "}
              {rules.duration}
            </p>
          </div>
          <div>
            <small>TRIAL BEST</small>
            {best ? time(best.total) + " / " + best.kart : "No time yet"}
            {best && rules.laps > 1 && (
              <p>
                Lap {time(best.lap)} / {best.lapKart}
              </p>
            )}
          </div>
        </div>
        {rules.file && (
          <div
            className="ai-options"
            role="group"
            aria-label="Opponent difficulty"
          >
            <small>AI difficulty</small>
            {levelsAI.map((level) => (
              <button
                key={level}
                aria-pressed={difficulty === level}
                onClick={() => update({ difficulty: level })}
              >
                {level}
              </button>
            ))}
          </div>
        )}
        <div className="choices">
          <button aria-label="Practice" onClick={() => begin("practice")}>
            <small>01 / FREE DRIVE</small>Practice <span>&#8599;</span>
            <p>Unlimited track time</p>
          </button>
          <button aria-label="Time Trial" onClick={() => begin("trial")}>
            <small>02 / SOLO</small>Time Trial <span>&#8599;</span>
            <p>
              {rules.laps} lap{rules.laps === 1 ? "" : "s"} &nbsp; / &nbsp; Beat
              your best
            </p>
          </button>
          {rules.file && (
            <button aria-label="Quick Race" onClick={() => begin("quick")}>
              <small>03 / {aiConfig.count} RIVALS</small>Quick Race
              <p>
                {difficulty} /{" "}
                {quick?.bestPosition ? "Best P" + quick.bestPosition : "1 lap"}
              </p>
            </button>
          )}
          <button
            aria-label="Multiplayer"
            onClick={() => useNetwork.setState({ open: true })}
          >
            <small>04 / ONLINE</small>Multiplayer
            <p>Private room / 2-8 players</p>
          </button>
        </div>
        <div className="credit">
          <Attribution />
          {error && (
            <div role="alert">
              Circuit unavailable. Check your connection and try again.
            </div>
          )}
        </div>
      </div>
      {busy && (
        <div className="routeLoad" role="status">
          Loading {rules.name}...
        </div>
      )}
    </div>
  );
}

function delta(ms: number) {
  return (
    (ms > 0 ? "+" : ms < 0 ? "-" : "") + (Math.abs(ms) / 1000).toFixed(3) + "s"
  );
}
export function RaceHUD() {
  const r = useRace();
  const rules = r.course,
    gates = rules.gates;

  const countdown = r.remaining
    ? Math.ceil(r.remaining / 1000)
    : r.elapsed < 850
      ? "GO!"
      : "";
  const warning = r.wrong >= defaults.wrongWaySeconds ? "WRONG WAY" : r.notice;
  return (
    <>
      <div className="timing">
        <div>
          <strong>
            {r.mode === "quick" ? (
              "POS " +
              (r.standings.findIndex((p) => p.id === "player") + 1) +
              "/" +
              r.standings.length
            ) : (
              <>
                LAP {r.laps.length + 1}/{rules.laps}
              </>
            )}
          </strong>
          <span>
            {r.next === gates.length
              ? "FINISH"
              : "GATE " + (r.next + 1) + "/" + gates.length}
          </span>
        </div>
        <div>
          Progress <b>{r.progress}%</b>
        </div>
        <div>
          Time <time>{time(r.elapsed)}</time>
        </div>
        <div>
          {r.gap !== null ? (
            <>
              {r.mode === "quick" ? "Leader at gate" : "PB split"}{" "}
              <time className={r.gap <= 0 ? "ahead" : "behind"}>
                {delta(r.gap)}
              </time>
            </>
          ) : r.mode === "quick" ? (
            r.difficulty
          ) : (
            <>
              Best <time>{time(r.previous?.total ?? Infinity)}</time>
            </>
          )}
        </div>
        <i
          className="race-meter"
          style={{ transform: "scaleX(" + r.progress / 100 + ")" }}
        />
      </div>
      {!warning && !countdown && r.message && (
        <div className="race-flash" key={r.message}>
          {r.message}
        </div>
      )}
      <Lights value={countdown} />
      {warning && <div className="warning">{warning}</div>}
    </>
  );
}

export function Lights({ value }: { value: string | number }) {
  return value ? (
    <div className="lights" data-launch={value === "GO!"} key={value}>
      {value}
    </div>
  ) : null;
}
export function Results() {
  const [folded, fold] = useState(false);
  const watching = useHud((s) => s.watching);
  const {
    course,
    elapsed,
    laps,
    previous,
    saved,
    mode,
    standings,
    difficulty,
    stats,
  } = useRace();
  const particles = preferences((s) => s.particles);
  const quality = preferences((s) => s.quality);
  const [changing, setChanging] = useState(false);
  const quick = mode === "quick";
  const rank = standings.findIndex((p) => p.id === "player") + 1;
  const best = !previous || elapsed < previous.total;
  const running = standings.filter(
    (p) => p.finish === null && !p.dnf && p.id !== "player",
  );
  const target = running.find((p) => p.id === watching) ?? running[0];
  const leader = standings[0]?.finish;
  const headline = quick
    ? "P" + rank + " / " + standings.length
    : "TRIAL COMPLETE";
  const fastest = Math.min(...laps);
  const facts = [
    ["Top speed", stats.topKmh.toFixed(1), "km/h"],
    ["Average", stats.averageKmh.toFixed(1), "km/h"],
    ["Overtakes", quick ? stats.overtakes : "\u2014", ""],
    ["Drift", stats.driftMeters.toFixed(1), "m"],
    ["Nitro", stats.nitroSeconds.toFixed(1), "s"],
  ];
  return (
    <>
      {quick && rank > 0 && rank <= 3 && particles && (
        <div className="podium-sparks" aria-hidden="true">
          {Array.from(
            { length: quality === "High" ? 38 : quality === "Low" ? 12 : 22 },
            (_, i) => (
              <i
                key={i}
                style={{
                  left: ((i * 37) % 100) + "%",
                  animationDelay: (i % 7) * 0.06 + "s",
                  animationDuration: 1.05 + (i % 4) * 0.2 + "s",
                }}
              />
            ),
          )}
        </div>
      )}
      <div className="finish-banner" aria-hidden="true">
        <span>FINISH</span> {headline}
      </div>
      {target && (
        <Feed
          name={target.name}
          speed={target.speed}
          position={standings.indexOf(target) + 1}
          progress={target.progress}
          cycle={(d) =>
            useHud.setState({
              watching:
                running[
                  (running.indexOf(target) + d + running.length) %
                    running.length
                ].id,
            })
          }
        />
      )}
      <div className="race-panel classification">
        <button className="fold" onClick={() => fold(!folded)}>
          {folded ? "Show standings" : "Minimize"}
        </button>
        <div className="results" hidden={folded}>
          <div className="finish-head">
            <div>
              <small>
                {course.name} / {quick ? difficulty : "Time Trial"} /{" "}
                {garage.getState().selected}
              </small>
              <h1>{headline}</h1>
            </div>
            <div className="finish-clock">
              <time>{time(elapsed)}</time>
              <div>
                {best
                  ? saved
                    ? "NEW PERSONAL BEST"
                    : "FINISH TIME"
                  : "PB " + time(previous.total) + " / " + previous.kart}{" "}
                {previous && <em>{delta(elapsed - previous.total)}</em>}
              </div>
            </div>
          </div>
          <div className="finish-body">
            {quick ? (
              <div className="ranking">
                <div className="row">
                  <span>Pos</span>
                  <span>Driver</span>
                  <span>Time</span>
                  <span>Gap</span>
                </div>
                {standings.map((p, i) => (
                  <div
                    key={p.id}
                    className={"row " + (p.id === "player" ? "mine" : "")}
                  >
                    <span>{p.dnf ? "\u2014" : i + 1}</span>
                    <span>
                      <i style={{ background: "#" + p.color }} />
                      {p.name}
                    </span>
                    <span>
                      {p.dnf
                        ? "DNF"
                        : p.finish === null
                          ? "Racing"
                          : time(p.finish)}
                    </span>
                    <span>
                      {i === 0
                        ? "Leader"
                        : p.finish === null || !leader
                          ? "\u2014"
                          : delta(p.finish - leader)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="lap-list">
                <h2>Lap times</h2>
                {laps.map((lap, i) => (
                  <div key={i}>
                    Lap {i + 1}
                    {lap === fastest && laps.length > 1 ? " / Fastest" : ""}
                    <time>{time(lap)}</time>
                  </div>
                ))}
                <div>
                  Personal best lap{" "}
                  <time>
                    {time(Math.min(fastest, previous?.lap ?? Infinity))}
                  </time>
                </div>
                {previous?.last && (
                  <div>
                    Previous run <time>{time(previous.last.elapsed)}</time>
                  </div>
                )}
              </div>
            )}
            <div className="run-stats">
              <h2>Driving stats</h2>
              {facts.map(([name, value, unit]) => (
                <div key={name}>
                  {name}
                  <b>
                    {value} <em>{unit}</em>
                  </b>
                </div>
              ))}
            </div>
          </div>
          {!saved && (
            <p>Local storage unavailable. This result was not saved.</p>
          )}
          <div className="end-actions">
            {changing ? (
              <>
                <button onClick={() => setChanging(false)}>Back</button>
                {levelsAI.map((level) => (
                  <button
                    key={level}
                    aria-pressed={level === difficulty}
                    onClick={() => {
                      update({ difficulty: level });
                      choose("quick", course, level);
                    }}
                  >
                    {level}
                  </button>
                ))}
              </>
            ) : (
              <>
                <button onClick={() => choose(mode)}>Race Again</button>
                {quick ? (
                  <button onClick={() => setChanging(true)}>
                    Change Difficulty
                  </button>
                ) : (
                  <button onClick={() => choose("practice")}>
                    Return to Practice
                  </button>
                )}
                <button onClick={() => choose(null)}>Main Menu</button>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export function Attribution() {
  return (
    <span>
      <a
        target="_blank"
        rel="noreferrer"
        href="https://www.openstreetmap.org/copyright"
      >
        &copy; OpenStreetMap contributors
      </a>{" "}
      /{" "}
      <a target="_blank" rel="noreferrer" href="/geo/index.html">
        ODbL data
      </a>
    </span>
  );
}
