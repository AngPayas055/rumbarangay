import type { Model, Paint } from "../game/roster";
export const defaultGraceSeconds = 60;
export const tracks = {
  juanico: "San Juanico Circuit",
  marilaque: "Marilaque Mountain Circuit",
  highland: "Route 955 Highland Circuit",
} as const;
export type Circuit = keyof typeof tracks;
export type PublicRoom = {
  code: string;
  host: string;
  circuit: Circuit;
  players: number;
  capacity: number;
  status: "Open" | "Full" | "Preparing" | "Racing" | "Reconnecting";
};
export const alphabet = "ACDEFGHJKMNPQRTUVWXY34679";
export const codePattern = new RegExp("^[" + alphabet + "]{6}$");
export type Kart = { model: Model; paint: Paint };
export type Guest = { nickname: string; kart: Kart };
export type Player = Guest & { id: string; ready: boolean; online: boolean };
export type RaceResult = { id: string; nickname: string } & (
  { position: number; timeMs: number } | { dnf: "Disconnected" | "Time limit" }
);
export type OnlineRace = {
  raceId?: string;
  circuit: Circuit;
  results: RaceResult[];
  secondsLeft?: number;
};
export type Lobby = {
  isPublic?: boolean;
  race?: OnlineRace;
  code: string;
  players: Player[];
  host: string;
  circuit: Circuit;
  preparing: boolean;
  driving: boolean;
  run: number;
  hz: number;
  loaded: number;
  grace: number;
};
export type Command =
  | { type: "sync" | "prepare" | "cancel" }
  | { type: "loaded" | "failed"; run: number }
  | { type: "ready"; ready: boolean }
  | { type: "kart"; kart: Kart }
  | { type: "circuit"; circuit: Circuit };
export function canPrepare(s: Lobby) {
  return s.players.length >= 2 && s.players.every((p) => p.online && p.ready);
}
