import type { Circuit } from "./lobby";
export type HistoryRow = {
  raceId: string;
  circuit: Circuit;
  startedAt: string;
  competitors: number;
  status: "finished" | "timeout" | "disconnected";
  position: number | null;
  timeMs: number | null;
};
export type Profile = {
  username: string;
  createdAt: string;
  total: number;
  completed: number;
  victories: number;
  losses: number;
  podiums: number;
  dnf: number;
  winPercent: number;
  best: Partial<Record<Circuit, number>>;
  recent: HistoryRow[];
};
