import { useEffect, useState } from "react";
import { request } from "./accounts";
type Dashboard = {
  staff: string;
  health: {
    players: string;
    races: string;
    finishes: string;
    memoryMB: number;
    uptime: number;
    connections: string;
  };
  players: {
    name: string;
    verified: boolean;
    presence: string;
    status: string;
  }[];
  online: string[];
  rooms: { public: boolean; track: string; racing: boolean; count: number }[];
  reports: { id: string; reason: string; username: string; created: string }[];
  audit: { actor: string; target: string; action: string; created: string }[];
};
export function Admin({ close }: { close: () => void }) {
  const [info, set] = useState<Dashboard>(),
    [name, search] = useState(""),
    [error, say] = useState("");
  async function load(filter: string) {
    try {
      set(
        await request("admin", { op: "dashboard", name: filter || undefined }),
      );
      say("");
    } catch {
      set(undefined);
      say("Dashboard unavailable. Check your access.");
    }
  }
  useEffect(() => {
    const t = setTimeout(() => void load(""), 0);
    return () => clearTimeout(t);
  }, []);
  async function act(op: string, target: string, report?: string) {
    if (!confirm(op + " @" + target + "?")) return;
    try {
      await request("admin", { op, name: target, report });
      await load(name);
    } catch {
      say("Action denied or unavailable.");
    }
  }
  return (
    <div className="crewAdmin" role="region" aria-label="Staff dashboard">
      <div className="crewRow">
        <h2>Staff · {info?.staff}</h2>
        <button onClick={close}>Friends</button>
      </div>
      <form
        className="crewRow"
        onSubmit={(e) => {
          e.preventDefault();
          void load(name);
        }}
      >
        <input
          aria-label="Player filter"
          placeholder="Player name"
          minLength={3}
          value={name}
          onChange={(e) => search(e.target.value)}
        />
        <button>Refresh</button>
      </form>
      <p role="status">{error}</p>
      {info && (
        <>
          <p>
            {info.health.players} accounts · {info.health.races} races ·{" "}
            {info.health.finishes} finishes
          </p>
          <p>
            Server up {info.health.uptime}s · {info.health.memoryMB} MB ·{" "}
            {info.health.connections} database connections
          </p>
          <h3>Online</h3>
          <p>{info.online.join(", ") || "None"}</p>
          <h3>Active rooms</h3>
          {info.rooms.map((r, i) => (
            <p key={i}>
              {r.public ? "Public" : "Private"} · {r.track} · {r.count} drivers
              · {r.racing ? "Racing" : "Lobby"}
            </p>
          ))}
          <h3>Reports</h3>
          {info.reports.map((r) => (
            <div className="crewRow" key={r.id}>
              <strong>
                @{r.username} · {r.reason}
              </strong>
              <button onClick={() => act("close", r.username, r.id)}>
                Resolve
              </button>
            </div>
          ))}
          <h3>Players</h3>
          {info.players.map((p) => (
            <div className="crewRow" key={p.name}>
              <strong>
                @{p.name}
                <small>
                  {p.presence} · {p.status} ·{" "}
                  {p.verified ? "Verified" : "Unverified"}
                </small>
              </strong>
              <button onClick={() => act("suspend", p.name)}>
                Suspend 24h
              </button>
              {info.staff === "admin" && (
                <>
                  <button onClick={() => act("ban", p.name)}>Ban</button>
                  <button onClick={() => act("restore", p.name)}>
                    Restore
                  </button>
                </>
              )}
            </div>
          ))}
          <h3>Recent staff actions</h3>
          {info.audit.map((entry, i) => (
            <p key={i}>
              {new Date(entry.created).toLocaleString()} · {entry.actor} ·{" "}
              {entry.action} · {entry.target}
            </p>
          ))}
        </>
      )}
    </div>
  );
}
