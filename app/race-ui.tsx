import { levelsAI, type Difficulty } from "../game/driver";
import { aiConfig } from "../game/field";
import { useState } from "react";
import { tracks } from "../game/registry";
import { readBest } from "../game/records";
import { choose, useRace } from "../game/session";
import { time } from "../game/race";
import { rules as defaults } from "../game/gates";
import "./race.css";

export function ModeSelection() {
  const initial = useRace((s) => s.course);
  const [rules, pick] = useState(initial);
  const [difficulty, setDifficulty] = useState<Difficulty>("Normal");
  const best = readBest(rules);
  return (
    <div className="race-panel">
      <div className="picker">
        <h1>
          RUMBA<span>RANGAY</span>
        </h1>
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
                onClick={() => setDifficulty(level)}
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
              <p>{difficulty} / 1 lap</p>
            </button>
          )}
        </div>
        <div className="credit">
          {rules.description} &nbsp;{" "}
          {rules.environment === "strait" && <Attribution />}
        </div>
        {best && (
          <p>
            LOCAL BEST &nbsp; {time(best.total)}
            {rules.laps > 1 && <> &nbsp; / &nbsp; LAP {time(best.lap)}</>}
          </p>
        )}
      </div>
    </div>
  );
}

export function RaceHUD() {
  const r = useRace();
  const rules = r.course,
    gates = rules.gates;
  const current = r.elapsed - r.laps.reduce((a, b) => a + b, 0);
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
          {rules.laps === 1 ? (
            <>
              Progress <time>{r.progress}%</time>
            </>
          ) : (
            <>
              Lap <time>{time(current)}</time>
            </>
          )}
        </div>
        <div>
          Total <time>{time(r.elapsed)}</time>
        </div>
        <div>
          {r.mode === "quick" ? (
            <>{r.difficulty}</>
          ) : (
            <>
              Best{" "}
              <time>
                {time(
                  rules.laps === 1
                    ? (r.previous?.total ?? Infinity)
                    : Math.min(...r.laps),
                )}
              </time>
            </>
          )}
        </div>
      </div>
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
    course: rules,
    elapsed,
    laps,
    previous,
    saved,
    mode,
    standings,
    difficulty,
  } = useRace();
  if (mode === "quick")
    return (
      <div className="race-panel">
        <div className="results">
          <small>
            {rules.name} / {difficulty}
          </small>
          <h1>
            FINISHED {standings.findIndex((p) => p.id === "player") + 1}/
            {standings.length}
          </h1>
          <ol className="order">
            {standings.map((p, i) => (
              <li key={p.id} className={p.id === "player" ? "fast" : ""}>
                <span style={{ color: "#" + p.color }}>&#9679;</span> {i + 1}.{" "}
                {p.name}
                <time>{p.finish === null ? "Racing" : time(p.finish)}</time>
              </li>
            ))}
          </ol>
          <div className="end-actions">
            <button onClick={() => choose("quick")}>Race Again</button>
            <button onClick={() => choose(null)}>Main Menu</button>
          </div>
        </div>
      </div>
    );
  const fast = Math.min(...laps),
    diff = previous ? elapsed - previous.total : 0;
  return (
    <div className="race-panel">
      <div className="results">
        <small>
          {rules.name} &nbsp; / &nbsp; {rules.laps} LAP
          {rules.laps === 1 ? "" : "S"}
        </small>
        <h1>
          {!previous || diff < 0 ? "NEW PERSONAL BEST" : "TRIAL COMPLETE"}
        </h1>
        <div className="finish-time">{time(elapsed)}</div>
        {rules.laps > 1 && (
          <div className="splits">
            {laps.map((lap, i) => (
              <div key={i} className={lap === fast ? "fast" : ""}>
                Lap {i + 1} {lap === fast && " / Fastest"}
                <time>{time(lap)}</time>
              </div>
            ))}
          </div>
        )}
        {previous && (
          <p>
            Previous best {time(previous.total)} &nbsp;{" "}
            {diff === 0
              ? "Matched"
              : (diff < 0 ? "-" : "+") + time(Math.abs(diff))}
          </p>
        )}
        <p>
          Personal best{rules.laps > 1 ? " lap" : ""}{" "}
          {time(Math.min(fast, previous?.lap ?? Infinity))} &nbsp; / &nbsp;{" "}
          {saved ? "Local record" : "Storage unavailable"}
        </p>
        <div className="end-actions">
          <button onClick={() => choose("trial")}>Race Again</button>
          <button onClick={() => choose("practice")}>Return to Practice</button>
          <button onClick={() => choose(null)}>Main Menu</button>
        </div>
      </div>
    </div>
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
