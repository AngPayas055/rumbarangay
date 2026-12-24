import { Garage } from "./garage";
import { garage } from "../game/garage";
import { levelsAI } from "../game/driver";
import { aiConfig } from "../game/field";
import { useState } from "react";
import { preferences, update } from "../game/preferences";
import { tracks } from "../game/registry";
import { readBest } from "../game/records";
import { choose, useRace } from "../game/session";
import { time } from "../game/race";
import { rules as defaults } from "../game/gates";
import "./race.css";

export function ModeSelection() {
  const initial = useRace((s) => s.course);
  const [rules, pick] = useState(initial);
  const difficulty = preferences((s) => s.difficulty);
  const quick =
    rules.environment === "strait" ? readBest(rules, "quick") : null;
  const best = readBest(rules);
  const open = garage((s) => s.open),
    selected = garage((s) => s.selected);
  if (open) return <Garage />;
  return (
    <div className="race-panel">
      <div className="picker">
        <h1>
          RUMBA<span>RANGAY</span>
        </h1>
        <button
          className="openGarage"
          aria-label="Garage"
          onClick={() =>
            garage.setState({ open: true, preview: selected, angle: 2.08 })
          }
        >
          &#9648;&#9648;&#9648; Garage <span>{selected} &#8599;</span>
        </button>
        <div className="courses">
          {tracks.map((t, i) => (
            <button
              key={t.trackId}
              aria-pressed={rules === t}
              aria-label={t.name}
              onClick={() => pick(t)}
            >
              <svg viewBox="0 0 200 200">
                <path
                  d={t.preview}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={i ? 3 : 7}
                />
              </svg>
              <div>
                <small>
                  0{i + 1} / {(t.length / 1000).toFixed(2)} KM / {t.laps} LAP
                  {t.laps === 1 ? "" : "S"}
                </small>
                {t.name}
                <p>{t.difficulty}</p>
              </div>
            </button>
          ))}
        </div>
        {rules.environment === "strait" && (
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
          <button
            aria-label="Practice"
            onClick={() => choose("practice", rules)}
          >
            <small>01 / FREE DRIVE</small>Practice <span>&#8599;</span>
            <p>Unlimited track time</p>
          </button>
          <button
            aria-label="Time Trial"
            onClick={() => choose("trial", rules)}
          >
            <small>02 / SOLO</small>Time Trial <span>&#8599;</span>
            <p>
              {rules.laps} lap{rules.laps === 1 ? "" : "s"} &nbsp; / &nbsp; Beat
              your best
            </p>
          </button>
          {rules.environment === "strait" && (
            <button
              aria-label="Quick Race"
              onClick={() => choose("quick", rules, difficulty)}
            >
              <small>03 / {aiConfig.count} RIVALS</small>Quick Race
              <p>
                {difficulty} /{" "}
                {quick?.bestPosition ? "Best P" + quick.bestPosition : "1 lap"}
              </p>
            </button>
          )}
        </div>
        <div className="credit">
          {rules.description} &nbsp;{" "}
          {rules.environment === "strait" && <Attribution />}
        </div>
        {best && (
          <p>
            TRIAL BEST &nbsp; {time(best.total)} &middot; {best.kart}
            {rules.laps > 1 && (
              <>
                {" "}
                &nbsp; / &nbsp; LAP {time(best.lap)} &middot; {best.lapKart}
              </>
            )}
          </p>
        )}
      </div>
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
      {countdown && (
        <div className="lights" key={countdown}>
          {countdown}
        </div>
      )}
      {warning && <div className="warning">{warning}</div>}
    </>
  );
}

export function Results() {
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
      <div className="race-panel classification">
        <div className="results">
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
