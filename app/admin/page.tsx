"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import type { Dashboard } from "../admin";
import { request } from "../accounts";
import "./dashboard.css";

import { Economy } from "./economy";
const tabs = [
  "Overview",
  "Players",
  "Live rooms",
  "Reports",
  "Staff",
  "Notices",
  "Audit log",
  "Economy",
];
import { date, Metrics, Schedule, Cases, type Query } from "./operations";
export default function RaceControl() {
  const [q, change] = useState<Query>({ page: 0 });
  const [loadedFilter, loaded] = useState("");
  const [data, set] = useState<Dashboard>(),
    [tab, select] = useState("Overview"),
    [filter, search] = useState(""),
    [latency, ping] = useState(0),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [revision, reload] = useState(0);

  useEffect(() => {
    if (busy) return;
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      const start = performance.now();
      try {
        const result = await request("admin", {
          op: "dashboard",
          ...q,
          name: filter || undefined,
        });
        if (active) {
          loaded(filter);
          set(result);
          ping(Math.round(performance.now() - start));
          fail("");
        }
      } catch (e) {
        if (active) {
          set(undefined);
          fail(e instanceof Error ? e.message : "Unavailable");
        }
      } finally {
        if (active) timer = setTimeout(load, 10000);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [filter, revision, busy, q]);
  async function act(
    op: string,
    label: string,
    details: Record<string, unknown>,
  ) {
    if (["warn", "suspend", "ban", "restore"].includes(op) && !details.detail) {
      const reason = window.prompt(
        "Reason (3–500 characters). Warning reasons are visible to the driver.",
      );
      if (!reason || reason.trim().length < 3 || reason.length > 500) return;
      details = { ...details, detail: reason };
    }
    if (busy || !window.confirm(label + "?")) return;

    lock(true);
    try {
      await request("admin", { op, ...details });
    } catch {
      window.alert(
        "Action could not be confirmed. Check the refreshed records.",
      );
    } finally {
      lock(false);
      reload((n) => n + 1);
    }
  }
  function player(name: string) {
    search(name);
    select("Players");
  }
  const admin = data?.staff === "admin";
  const h = data?.health;
  const peak = Math.max(1, ...(data?.history.map((d) => d.races) ?? []));
  const rooms = (
    <div className="rcBox">
      <h2>
        Live rooms <span>{data?.rooms.length}</span>
      </h2>
      {data?.rooms.length === 0 && <p>No rooms open</p>}
      {data?.rooms.map((r, i) => (
        <div className="rcRow" key={i}>
          <div>
            <strong>{r.track.toUpperCase()}</strong> ·{" "}
            {r.public ? "Public" : "Private"} · {r.count} drivers
            <p>{r.live?.drivers.join(" · ")}</p>
          </div>
          <div>
            {r.live?.state}
            <p>{r.live?.latencies.join(" · ")}</p>
            {r.racing && (
              <p>
                {r.live?.finished} results ·{" "}
                {r.live?.hz == null ? "Sampling" : r.live.hz + " Hz"}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
  return (
    <div className="controlHQ">
      <div className="rcShell">
        <div className="rcRail">
          <Link prefetch={false} href="/" className="rcBrand">
            RUMBA<span>RANGAY</span>
          </Link>
          {data && (
            <div className="rcLinks" aria-label="Dashboard sections">
              {tabs
                .filter((t) => admin || t !== "Economy")
                .map((t, i) => (
                  <button
                    key={t}
                    aria-current={tab === t ? "page" : undefined}
                    onClick={() => select(t)}
                  >
                    <span>0{i + 1}</span>
                    {t}
                    {t === "Reports" && !!data.reports.length
                      ? " · " + data.reports.length
                      : ""}
                  </button>
                ))}
            </div>
          )}
          <Link prefetch={false} href="/">
            ← Back to game
          </Link>
        </div>
        <div className="rcMain">
          <div className="rcHead">
            <div>
              <small>
                {data && (
                  <span className="rcEnv">
                    {data.metrics.build.toUpperCase()} ·{" "}
                    {data.metrics.commit.slice(0, 8)} · PHT
                  </span>
                )}{" "}
                RACE CONTROL / {data?.staff.toUpperCase() ?? "STAFF ONLY"}
              </small>
              <h1>{data ? tab : "Race control"}</h1>
            </div>
            {data && (
              <button onClick={() => reload((n) => n + 1)}>
                ↻ Refresh · 10s auto
              </button>
            )}
          </div>
          {error && (
            <div className="rcBox" role="alert">
              {error} Sign in with a staff account in the game.{" "}
              <button onClick={() => reload((n) => n + 1)}>Retry</button>
            </div>
          )}
          {!data && !error && <p>Checking staff access…</p>}
          {data && h && (
            <fieldset disabled={busy}>
              {admin && tab === "Economy" && <Economy />}
              {tab === "Overview" && (
                <>
                  <div className="rcStats">
                    {[
                      ["Registered", h.players],
                      ["Online", h.online],
                      ["Active rooms", data.rooms.length],
                      ["Completed races", h.completed],
                    ].map(([k, v]) => (
                      <div className="rcBox" key={k}>
                        {k}
                        <div className="rcNum">{v}</div>
                      </div>
                    ))}
                  </div>
                  <div className="rcSplit">
                    <div className="rcBox">
                      <h2>
                        Race history <span>14 days · PHT</span>
                      </h2>
                      <div className="rcGraph">
                        {data.history.map((d) => (
                          <div
                            key={d.day}
                            title={d.day + " · " + d.races + " completed"}
                          >
                            <span>{d.races}</span>
                            <div
                              style={{
                                height: Math.max(2, (105 * d.races) / peak),
                              }}
                            />
                          </div>
                        ))}
                      </div>
                      <div className="rcAxis">
                        <span>{data.history[0]?.day}</span>
                        <span>Today</span>
                      </div>
                      <p>
                        {h.races} races recorded · {h.finishes} driver finishes
                      </p>
                      <p>
                        Completed races include at least one registered
                        finisher.
                      </p>
                    </div>
                    <div className="rcBox">
                      <h2>{data.metrics.build} · backend</h2>
                      {Object.entries({
                        "CPU · one core":
                          h.cpu == null ? "Sampling" : h.cpu + "%",
                        "RAM · backend": h.memoryMB + " MB",
                        "Disk · app volume":
                          h.disk == null ? "Unavailable" : h.disk + "%",
                        "API round trip": latency + " ms",
                        "DB connections": h.connections,
                        Uptime: Math.floor(h.uptime / 60) + " min",
                      }).map(([label, value]) => (
                        <div className="rcMetric" key={label}>
                          {label}
                          <span>{value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  {rooms}
                  <Metrics data={data} />
                </>
              )}
              {tab === "Live rooms" && rooms}
              {tab === "Players" && (
                <div className="rcBox">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      search(
                        String(
                          new FormData(e.currentTarget).get("name"),
                        ).trim(),
                      );
                      reload((n) => n + 1);
                    }}
                  >
                    <input
                      key={filter}
                      aria-label="Username"
                      placeholder="Username prefix"
                      name="name"
                      pattern="[a-zA-Z0-9_]{3,20}"
                      defaultValue={filter}
                    />
                    <button>Search</button>
                    <button type="button" onClick={() => search("")}>
                      All
                    </button>
                  </form>
                  <p>First 40 matches · Select a driver to inspect</p>
                  {!data.players.length && <p>No matching drivers</p>}
                  {data.players.map((p) => (
                    <div className="rcRow" key={p.name}>
                      <button onClick={() => player(p.name)}>@{p.name}</button>
                      <span>
                        {p.presence} · {p.status} {p.role}
                      </span>
                      {data.profile &&
                        loadedFilter === filter &&
                        filter.toLowerCase() === p.name.toLowerCase() && (
                          <div style={{ width: "100%" }}>
                            Joined {date(p.joined)} ·{" "}
                            {p.verified ? "Verified" : "Unverified"}{" "}
                            {p.status === "Suspended" && p.expires
                              ? "until " + date(p.expires)
                              : ""}
                            <p>
                              {data.profile.starts} starts · {data.profile.wins}{" "}
                              wins · {data.profile.losses} losses ·{" "}
                              {data.profile.dnf} DNF
                            </p>
                            {!p.role &&
                              [
                                ...(p.status === "Active"
                                  ? [
                                      ["warn", "Warn"],
                                      ["suspend", "Suspend 24h"],
                                    ]
                                  : []),
                                ...(admin
                                  ? [
                                      ...(p.status !== "Banned"
                                        ? [["ban", "Ban"]]
                                        : []),
                                      ...(p.status !== "Active"
                                        ? [["restore", "Restore access"]]
                                        : p.verified
                                          ? [["grant", "Grant moderator to"]]
                                          : []),
                                    ]
                                  : []),
                              ].map(([op, label]) => (
                                <button
                                  className="rcAction"
                                  key={op}
                                  onClick={() =>
                                    act(op, label + " @" + p.name, {
                                      name: p.name,
                                    })
                                  }
                                >
                                  {label}
                                </button>
                              ))}
                          </div>
                        )}
                    </div>
                  ))}
                </div>
              )}
              {tab === "Reports" && (
                <Cases
                  data={data}
                  q={q}
                  change={change}
                  act={act}
                  player={player}
                />
              )}
              {tab === "Staff" && (
                <div className="rcBox">
                  <h2>Staff roster</h2>
                  <p>
                    Moderators can suspend drivers for 24 hours and resolve
                    reports. Administrators manage restrictions, moderators and
                    notices.
                  </p>
                  {admin && (
                    <button onClick={() => select("Players")}>
                      Find a driver to promote
                    </button>
                  )}
                  {data.roster.map((p) => (
                    <div className="rcRow" key={p.username}>
                      @{p.username} · {p.role}
                      {admin && p.role === "moderator" && (
                        <button
                          onClick={() =>
                            act("remove", "Remove moderator @" + p.username, {
                              name: p.username,
                            })
                          }
                        >
                          Remove moderator
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {tab === "Notices" && <Schedule data={data} act={act} />}
              {tab === "Audit log" && (
                <div className="rcBox">
                  <h2>Staff activity · latest 50</h2>
                  {!data.audit.length && <p>No recorded actions</p>}
                  {data.audit.map((a, i) => (
                    <div className="rcRow" key={i}>
                      <div>
                        {a.actor ?? "Former staff"} ·{" "}
                        <strong>{a.action}</strong> {a.target}
                      </div>
                      <p>
                        {date(a.created)} · {a.report_id} {a.detail}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </fieldset>
          )}
        </div>
      </div>
    </div>
  );
}
