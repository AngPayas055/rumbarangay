import { choose, useRace } from "../game/session";
import { time } from "../game/race";
import { rules, gates } from "../game/gates";
import "./race.css";

export function ModeSelection() {
  const best = useRace((s) => s.previous);
  return (
    <div className="race-panel">
      <div className="picker">
        <small>01 &nbsp; / &nbsp; {rules.name}</small>
        <h1>
          RUMBA<span>RANGAY</span>
        </h1>
        <div className="choices">
          <button aria-label="Practice" onClick={() => choose("practice")}>
            <small>01 / FREE DRIVE</small>Practice <span>&#8599;</span>
            <p>Unlimited track time</p>
          </button>
          <button aria-label="Time Trial" onClick={() => choose("trial")}>
            <small>02 / SOLO</small>Time Trial <span>&#8599;</span>
            <p>{rules.laps} laps &nbsp; / &nbsp; Beat your best</p>
          </button>
        </div>
        {best && (
          <p>
            LOCAL BEST &nbsp; {time(best.total)} &nbsp; / &nbsp; LAP{" "}
            {time(best.lap)}
          </p>
        )}
      </div>
    </div>
  );
}

export function RaceHUD() {
  const r = useRace();
  const current = r.elapsed - r.laps.reduce((a, b) => a + b, 0);
  const countdown = r.remaining
    ? Math.ceil(r.remaining / 1000)
    : r.elapsed < 850
      ? "GO!"
      : "";
  const warning = r.wrong >= rules.wrongWaySeconds ? "WRONG WAY" : r.notice;
  return (
    <>
      <div className="timing">
        <div>
          <strong>
            LAP {r.laps.length + 1}/{rules.laps}
          </strong>
          <span>
            {r.next === gates.length
              ? "FINISH"
              : "GATE " + (r.next + 1) + "/" + gates.length}
          </span>
        </div>
        <div>
          Lap <time>{time(current)}</time>
        </div>
        <div>
          Total <time>{time(r.elapsed)}</time>
        </div>
        <div>
          Best <time>{time(Math.min(...r.laps))}</time>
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
  const { elapsed, laps, previous, saved } = useRace();
  const fast = Math.min(...laps),
    diff = previous ? elapsed - previous.total : 0;
  return (
    <div className="race-panel">
      <div className="results">
        <small>
          {rules.name} &nbsp; / &nbsp; {rules.laps} LAPS
        </small>
        <h1>
          {!previous || diff < 0 ? "NEW PERSONAL BEST" : "TRIAL COMPLETE"}
        </h1>
        <div className="finish-time">{time(elapsed)}</div>
        <div className="splits">
          {laps.map((lap, i) => (
            <div key={i} className={lap === fast ? "fast" : ""}>
              Lap {i + 1} {lap === fast && " / Fastest"}
              <time>{time(lap)}</time>
            </div>
          ))}
        </div>
        {previous && (
          <p>
            Previous best {time(previous.total)} &nbsp;{" "}
            {diff === 0
              ? "Matched"
              : (diff < 0 ? "-" : "+") + time(Math.abs(diff))}
          </p>
        )}
        <p>
          Personal best lap {time(Math.min(fast, previous?.lap ?? Infinity))}{" "}
          &nbsp; / &nbsp; {saved ? "Local record" : "Storage unavailable"}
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
