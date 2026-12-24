import geo from "../public/geo/juanico.json";
import { track, startLine } from "./track";
import { rules, gates } from "./gates";
import { spawn } from "./state";
import { cfg } from "./config";
import { projectCourse, type Pose } from "./minimap";
type Definition = {
  trackId: string;
  name: string;
  description: string;
  difficulty: string;
  trackVersion: number;
  laps: number;
  grid: Pose;
  finish: Pose;
  points: { x: number; z: number; y?: number }[];
  gates: Pose[];
  road: number;
  wall: number;
  environment: "circuit" | "strait";
};
function define(d: Definition) {
  const length = d.points.reduce((sum, p, i) => {
    const q = d.points[(i + 1) % d.points.length];
    return sum + Math.hypot(q.x - p.x, q.z - p.z);
  }, 0);
  const map = projectCourse({ points: d.points, closed: true });
  return { ...d, length, map, preview: map.path, recovery: d.gates };
}
export type Track = ReturnType<typeof define>;
export const practice = define({
  trackId: rules.trackId,
  name: rules.name,
  description: "Open straights and linked bends",
  difficulty: "Beginner",
  trackVersion: rules.trackVersion,
  laps: rules.laps,
  grid: spawn(),
  finish: startLine,
  points: track,
  gates,
  road: cfg.road,
  wall: cfg.wall,
  environment: "circuit",
});
export const rush = define({
  trackId: "san-juanico-rush",
  name: "San Juanico Rush",
  description: "Leyte to Samar and back",
  difficulty: "Beginner / Intermediate",
  trackVersion: 1,
  laps: 3,
  grid: geo.grid,
  finish: geo.finish,
  points: geo.points,
  gates: geo.gates,
  road: geo.settings.wall - 0.8,
  wall: geo.settings.wall,
  environment: "strait",
});
export const tracks = [practice, rush];
