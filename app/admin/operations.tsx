import { useState } from "react";
import { Countdown, type Dashboard } from "../admin";
export const date = (s: string) =>
  new Date(s).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    dateStyle: "medium",
    timeStyle: "short",
  });
type Action = (
  op: string,
  label: string,
  details: Record<string, unknown>,
) => Promise<void>;
type Props = { data: Dashboard; act: Action };
export type Query = {
  page: number;
  term?: string;
  category?: string;
  status?: string;
  report?: string;
};
export function Cases({
  data,
  act,
  q,
  change,
  player,
}: Props & {
  q: Query;
  change: (q: Query) => void;
  player: (s: string) => void;
}) {
  const admin = data.staff === "admin";
  return (
    <div className="rcBox">
      <h2>
        Report queue <span>Page {q.page + 1}</span>
      </h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          change({
            page: 0,
            term: String(f.get("term")),
            category: String(f.get("category")) || undefined,
            status: String(f.get("status")) || undefined,
          });
        }}
      >
        <input
          name="term"
          aria-label="Search reports"
          maxLength={80}
          placeholder="Driver, ID or description"
          defaultValue={q.term}
        />
        <select name="category" aria-label="Category" defaultValue={q.category}>
          <option value="">All categories</option>
          {["Spam", "Cheating", "Harassment", "Abuse"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select name="status" aria-label="Case status" defaultValue={q.status}>
          <option value="">All statuses</option>
          {["Pending", "Investigating", "Resolved", "Dismissed"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button>Filter</button>
      </form>
      {!data.reports.length && <p>No matching reports</p>}
      {data.reports.map((r) => (
        <div className="rcCase" key={r.id}>
          <div className="rcRow">
            <div>
              <strong>
                {r.reason} · {r.status}
              </strong>
              <p>
                @{r.reporter} reported @{r.username} · {date(r.created)}
              </p>
              Assigned to {r.assigned ?? "nobody"}
            </div>
            <button
              onClick={() =>
                change({ ...q, report: q.report === r.id ? undefined : r.id })
              }
            >
              {q.report === r.id ? "Collapse" : "Review"}
            </button>
          </div>
          {q.report === r.id && (
            <>
              <p>
                {r.id} · Last update {date(r.updated || r.created)}
              </p>
              <button onClick={() => player(r.username)}>
                Profile @{r.username}
              </button>
              <p>{r.description || "No description supplied"}</p>
              {r.evidence && (
                <blockquote>Reported message · {r.evidence}</blockquote>
              )}
              {r.race_id && (
                <p>
                  {r.circuit} · {date(r.started_at)} · {r.outcome}{" "}
                  {r.position && "P" + r.position} · {r.race_id}
                </p>
              )}
              <h3>Internal notes and recent moderation</h3>
              {r.history?.map((a, i) => (
                <p key={i}>
                  {date(a.created)} · {a.username} · {a.action} · {a.detail}
                </p>
              ))}
              {["Pending", "Investigating"].includes(r.status) && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget),
                      op = String(f.get("decision")),
                      name =
                        op === "assign"
                          ? String(f.get("assignee"))
                          : r.username;
                    void act(op, op + " @" + name + " · " + r.reason, {
                      name,
                      report: r.id,
                      detail: String(f.get("detail")),
                    });
                  }}
                >
                  <textarea
                    name="detail"
                    aria-label="Reason or internal note"
                    placeholder="Required reason or private note. Warning reasons are shown to the driver."
                    minLength={3}
                    maxLength={500}
                    required
                  />
                  <select name="decision" aria-label="Decision">
                    {[
                      "investigate",
                      "assign",
                      "note",
                      "warn",
                      "suspend",
                      ...(admin ? ["ban"] : []),
                      "resolve",
                      "dismiss",
                    ].map((s) => (
                      <option key={s} value={s}>
                        {s === "suspend" ? "Suspend 24h" : s}
                      </option>
                    ))}
                  </select>
                  <select name="assignee" aria-label="Assign to">
                    {data.roster
                      .filter((p) => p.username !== r.username)
                      .map((p) => (
                        <option key={p.username}>{p.username}</option>
                      ))}
                  </select>
                  <button>Apply decision</button>
                </form>
              )}
            </>
          )}
        </div>
      ))}
      <button
        disabled={!q.page}
        onClick={() => change({ ...q, page: q.page - 1, report: undefined })}
      >
        Previous
      </button>
      <button
        disabled={!data.more}
        onClick={() => change({ ...q, page: q.page + 1, report: undefined })}
      >
        Next
      </button>
    </div>
  );
}
function pht(s: string) {
  return new Date(Date.parse(s) + 8 * 3600000).toISOString().slice(0, 16);
}
function iso(s: string) {
  return new Date(s + ":00+08:00").toISOString();
}
export function Schedule({ data, act }: Props) {
  const { window: w, phase, active } = data.maintenance;
  const admin = data.staff === "admin";
  const [mode, choose] = useState("publish");
  const [start, set] = useState(() => (w ? pht(w.starts) : ""));
  const [duration, minutes] = useState(60);
  const [end, until] = useState(() => (w ? pht(w.estimate) : ""));
  const gated = data.maintenance.begun;
  return (
    <div className="rcBox">
      <h2>
        Maintenance · {phase}
        <span>{active} active races</span>
      </h2>
      {w && (
        <>
          <strong>{w.message}</strong>
          <p>
            Published from {date(w.publish_at)} · Start {date(w.starts)}
          </p>
          <Countdown start={w.starts} drain={w.drain} estimate={w.estimate} />
          {admin && (
            <>
              {!gated ? (
                <button onClick={() => act("cancel", "Cancel maintenance", {})}>
                  Cancel maintenance
                </button>
              ) : (
                <button
                  disabled={phase !== "Maintenance"}
                  onClick={() =>
                    act("reopen", "Check health and reopen gameplay", {})
                  }
                >
                  Check health & reopen
                </button>
              )}
            </>
          )}
        </>
      )}
      <p>
        Overrunning races finish normally. The estimated end never reopens
        gameplay.
      </p>
      {admin && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const startAt = mode === "schedule" ? iso(start) : undefined;
            const stop =
              mode === "emergency"
                ? new Date(Date.now() + duration * 60000).toISOString()
                : iso(end);
            const publishAt = f.get("publish")
              ? iso(String(f.get("publish")))
              : new Date().toISOString();
            if (
              Date.parse(stop) <=
                Math.max(Date.now(), Date.parse(startAt || publishAt)) ||
              (startAt && Date.parse(startAt) < Date.parse(publishAt))
            )
              return alert("Check publishing, start and end times.");
            void act(mode, mode + " · " + date(stop) + " PHT end", {
              kind: mode === "publish" ? "announcement" : undefined,
              publishAt,
              starts: startAt,
              end: stop,
              drain: mode === "schedule" ? Number(f.get("drain")) : undefined,
              body: f.get("body") || undefined,
            });
          }}
        >
          <select
            aria-label="Notice type"
            value={mode}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="publish">Informational announcement</option>
            {!gated && (
              <option value="schedule">
                {w ? "Reschedule" : "Schedule maintenance"}
              </option>
            )}
            {!gated && <option value="emergency">Emergency drain now</option>}
            {w && <option value="extend">Extend estimate</option>}
          </select>
          {mode !== "extend" && (
            <textarea
              key={mode}
              name="body"
              defaultValue={mode === "schedule" ? w?.message : ""}
              placeholder="Message for drivers"
              maxLength={180}
              required
            />
          )}
          <div className="rcFields">
            {["publish", "schedule"].includes(mode) && (
              <label>
                Publish PHT · blank for now
                <input type="datetime-local" name="publish" />
              </label>
            )}
            {mode === "schedule" && (
              <>
                <label>
                  Start PHT
                  <input
                    type="datetime-local"
                    required
                    value={start}
                    onChange={(e) => {
                      const v = e.target.value;
                      set(v);
                      if (v)
                        until(
                          pht(
                            new Date(
                              Date.parse(iso(v)) + duration * 60000,
                            ).toISOString(),
                          ),
                        );
                    }}
                  />
                </label>
                <label>
                  Drain before start (min)
                  <input
                    type="number"
                    name="drain"
                    min="0"
                    max="1440"
                    required
                    defaultValue={w?.drain ?? 30}
                  />
                </label>
              </>
            )}
            {["schedule", "emergency"].includes(mode) && (
              <label>
                Duration (min)
                <input
                  type="number"
                  value={duration}
                  min="1"
                  max="43200"
                  required
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    minutes(n);
                    if (start && n > 0 && n <= 43200)
                      until(
                        pht(
                          new Date(
                            Date.parse(iso(start)) + n * 60000,
                          ).toISOString(),
                        ),
                      );
                  }}
                />
              </label>
            )}
            {mode !== "emergency" && (
              <label>
                End PHT
                <input
                  type="datetime-local"
                  required
                  value={end}
                  onChange={(e) => {
                    until(e.target.value);
                    if (start && e.target.value)
                      minutes(
                        (Date.parse(iso(e.target.value)) -
                          Date.parse(iso(start))) /
                          60000,
                      );
                  }}
                />
              </label>
            )}
          </div>
          <button>Confirm {mode}</button>
        </form>
      )}
      {data.notices.map((n) => (
        <div key={n.kind} className="rcRow">
          <div>
            {n.body}
            <p>
              {n.publish_at && date(n.publish_at)} – {date(n.expires)}
            </p>
          </div>
          {admin && (
            <button
              onClick={() =>
                act("withdraw", "Withdraw announcement", { kind: n.kind })
              }
            >
              Withdraw
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Metrics({ data }: { data: Dashboard }) {
  const { latest, points } = data.metrics,
    a = data.analytics;
  const pct = (n: number) =>
    Number(a.entries) ? ((100 * n) / Number(a.entries)).toFixed(1) + "%" : "—";
  return (
    <div className="rcSplit">
      <div className="rcBox">
        <h2>
          Host counters <span>30s samples · last hour</span>
        </h2>
        <p>
          Linux host view · shared across environments. Disk reflects the
          application filesystem.
        </p>
        {(["cpu", "ram", "disk"] as const).map((key) => (
          <div key={key}>
            {key.toUpperCase()} ·{" "}
            {points.at(-1)?.[key] == null
              ? "Unavailable"
              : points.at(-1)?.[key] + "%"}
            <div className="rcSpark">
              {points.map((p) => (
                <div
                  key={p.at}
                  title={
                    date(new Date(p.at).toISOString()) + " · " + (p[key] ?? "—")
                  }
                  style={{
                    height: p[key] === null ? 0 : Math.max(2, p[key]) + "%",
                  }}
                />
              ))}
            </div>
          </div>
        ))}
        <p>
          RAM {latest.ram ?? "—"} used / {latest.available ?? "—"} available GiB
        </p>
        <p>
          Disk {latest.used ?? "—"} used / {latest.space ?? "—"} available GiB
        </p>
      </div>
      <div className="rcBox">
        <h2>Player activity</h2>
        <p>Sampled since {a.since ?? "first sample"} · Manila calendar days</p>
        <div className="rcMetric">
          Unique accounts · 1 / 7 / 30 days{" "}
          <span>
            {a.daily} / {a.weekly} / {a.monthly}
          </span>
        </div>
        <div className="rcMetric">
          Peak concurrent <span>{a.peak ?? "—"}</span>
        </div>
        <p>
          Separate peaks · {a.members ?? "—"} accounts · {a.guests ?? "—"} guest
          seats. Guests have no persistent identity.
        </p>
        <div className="rcMetric">
          Finishes / DNF{" "}
          <span>
            {pct(+a.finished)} / {pct(+a.entries - +a.finished)}
          </span>
        </div>
        <p>
          {a.entries} recorded account starts · average measured race duration
          (new races only) {a.average ?? "—"} seconds
        </p>
        <h3>Popular tracks · recorded races</h3>
        {data.tracks.map((t) => (
          <div key={t.circuit} className="rcMetric">
            {t.circuit}
            <span>{t.races}</span>
          </div>
        ))}
        <h3>Registrations · 14 days</h3>
        <div className="rcSpark">
          {data.history.map((d) => (
            <div
              key={d.day}
              title={d.day + " · " + d.registrations}
              style={{
                height:
                  Math.max(
                    2,
                    (100 * Number(d.registrations)) /
                      Math.max(
                        1,
                        ...data.history.map((r) => Number(r.registrations)),
                      ),
                  ) + "%",
              }}
            />
          ))}
        </div>
        <p>{data.history.map((d) => d.registrations).join(" · ")}</p>
      </div>
    </div>
  );
}
