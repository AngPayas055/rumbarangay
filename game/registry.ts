import { roadFrames } from "./surface";
export type StraitData = typeof import("../public/geo/juanico.json");
import { track, startLine, nearest } from "./track";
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
  environment: "circuit" | "strait" | "forest" | "highland";
  strait?: StraitData;
  coastal?: (index: number) => boolean;
};
export function define(d: Definition) {
  const offsets: number[] = [];
  const length = d.points.reduce((sum, p, i) => {
    offsets.push(sum);
    const q = d.points[(i + 1) % d.points.length];
    return sum + Math.hypot(q.x - p.x, q.z - p.z);
  }, 0);
  function position(p: { x: number; z: number }) {
    const { index, fraction } = nearest(p.x, p.z, d.points);
    return (
      offsets[index] +
      fraction * ((offsets[index + 1] ?? length) - offsets[index])
    );
  }
  const origin = position(d.finish);
  const along = (p: { x: number; z: number }) =>
    (position(p) - origin + length) % length;
  const bounds = [0, ...d.gates.map(along), length];
  function validated(p: { x: number; z: number }, next: number) {
    const distance = along(p);
    const low = bounds[next],
      high = bounds[next + 1];
    if (next === 0 && distance > length - 100) return distance - length;
    return distance >= low && distance <= high ? distance : low;
  }
  function progress(
    p: { x: number; z: number },
    completed: number,
    next: number,
  ) {
    if (completed >= d.laps) return 100;
    const current = Math.max(0, validated(p, next));
    return Math.min(
      99,
      Math.floor((100 * (completed + current / length)) / d.laps),
    );
  }
  const map = projectCourse({ points: d.points, closed: true });
  return {
    ...d,
    frames:
      d.environment === "forest" || d.environment === "highland"
        ? roadFrames(d.points, d.wall)
        : undefined,
    length,
    validated,
    progress,
    map,
    preview: map.path,
    recovery: d.gates,
  };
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
export function sanJuanico(geo: StraitData) {
  return define({
    strait: geo,
    coastal(index) {
      const span =
        geo.spine[
          index < geo.mid ? index : geo.mid + geo.spine.length - 1 - index
        ];
      return !!span && span.d >= geo.begin - 45 && span.d <= geo.end + 45;
    },
    trackId: "san-juanico-rush",
    name: "San Juanico Rush",
    description: "Bridge straights and twin turnarounds",
    difficulty: "Beginner / Intermediate",
    trackVersion: 2,
    laps: 1,
    grid: geo.grid,
    finish: geo.finish,
    points: geo.points,
    gates: geo.gates,
    road: geo.settings.wall - 0.8,
    wall: geo.settings.wall,
    environment: "strait",
  });
}
