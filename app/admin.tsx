import { useEffect, useState } from "react";
import { request } from "./accounts";
export type Dashboard = {
  staff: string;
  roster: { username: string; role: string }[];
  history: { day: string; races: number }[];
  profile: { starts: number; wins: number; losses: number; dnf: number } | null;
  notices: { kind: string; body: string; expires: string }[];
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
    id: string;
    reason: string;
    reporter: string;
    username: string;
    created: string;
  }[];
  audit: { actor: string; target: string; action: string; created: string }[];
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
    const timer = setInterval(get, 60000);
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
          <strong>{n.kind.toUpperCase()} · </strong>
          {n.body}
        </div>
      ))}
    </>
  );
}
