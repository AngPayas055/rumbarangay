import { useEffect, useState } from "react";
import { request } from "./accounts";
export type Dashboard = {
  more: boolean;
  maintenance: {
    begun: boolean;
    phase: string;
    active: number;
    window: null | {
      starts: string;
      estimate: string;
      publish_at: string;
      drain: number;
      message: string;
    };
  };
  metrics: {
    build: string;
    commit: string;
    latest: {
      cpu?: number;
      ram?: number;
      available?: number;
      used?: number;
      space?: number;
    };
    points: {
      at: number;
      cpu: number | null;
      ram: number | null;
      disk: number | null;
    }[];
  };
  analytics: {
    daily: string;
    weekly: string;
    monthly: string;
    since: string;
    peak: number;
    members: number;
    guests: number;
    average: string;
    entries: string;
    finished: string;
  };
  tracks: { circuit: string; races: string }[];

  staff: string;
  roster: { username: string; role: string }[];
  history: { day: string; registrations: string; races: number }[];
  profile: { starts: number; wins: number; losses: number; dnf: number } | null;
  notices: {
    kind: string;
    publish_at?: string;
    starts?: string;
    estimate?: string;
    drain?: number;
    body: string;
    expires: string;
  }[];
  health: {
    completed: string;
    cpu: number | null;
    disk: number | null;
    online: number;
    players: string;
    races: string;
    finishes: string;
    memoryMB: number;
    uptime: number;
    connections: string;
  };
  players: {
    name: string;
    role: string | null;
    joined: string;
    expires: string | null;
    verified: boolean;
    presence: string;
    status: string;
  }[];
  online: string[];
  rooms: {
    live?: {
      latencies: string[];
      hz: number | null;
      state: string;
      drivers: string[];
      finished: number;
    };
    public: boolean;
    track: string;
    racing: boolean;
    count: number;
  }[];
  reports: {
    status: string;
    updated: string;
    assigned: string;
    description: string;
    evidence: string;
    race_id: string;
    circuit: string;
    started_at: string;
    position: number;
    outcome: string;
    history?: {
      action: string;
      username: string;
      created: string;
      detail: string;
    }[];
    id: string;
    reason: string;
    reporter: string;
    username: string;
    created: string;
  }[];
  audit: {
    detail: string;
    report_id: string;
    actor: string;
    target: string;
    action: string;
    created: string;
  }[];
};

export function Admin() {
  return (
    <a href="/admin" target="_blank" rel="noopener noreferrer">
      Open race control ↗
    </a>
  );
}
export function Notices() {
  const [items, set] = useState<Dashboard["notices"]>([]);
  useEffect(() => {
    let active = true;
    async function get() {
      try {
        const r = await request("notices");
        if (active) set(r.notices ?? []);
      } catch {
        if (active) set([]);
      }
    }
    void get();
    const timer = setInterval(get, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  return (
    <>
      {items.map((n) => (
        <div
          key={n.kind}
          style={{ overflowWrap: "anywhere", fontSize: 14, padding: "6px 0" }}
        >
          {n.starts && (
            <Countdown
              start={n.starts}
              drain={n.drain ?? 30}
              estimate={n.estimate!}
            />
          )}
          <strong>{n.kind.toUpperCase()} · </strong>
          {n.body}
        </div>
      ))}
    </>
  );
}

export function Countdown({
  start,
  drain,
  estimate,
}: {
  start: string;
  drain: number;
  estimate: string;
}) {
  const [now, set] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.ceil((Date.parse(start) - now) / 1000);
  return (
    <p>
      {seconds > 0
        ? "Maintenance in " +
          Math.floor(seconds / 60) +
          "m " +
          (seconds % 60) +
          "s · " +
          (seconds <= drain * 60
            ? "New races paused"
            : "Races pause " + drain + " min before start")
        : "New races paused until staff reopen"}{" "}
      · Estimate{" "}
      {new Date(estimate).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}{" "}
      PHT
    </p>
  );
}
