import { models, type Model } from "./roster";
import { practice } from "./registry";
import { rules } from "./gates";
import type { Race } from "./race";
type Identity = Pick<typeof practice, "trackId" | "trackVersion" | "laps">;
function recordKey(
  { trackId, trackVersion, laps }: Identity = practice,
  mode: "quick" | "trial" = "trial",
  difficulty?: string,
) {
  const identity = {
    trackId,
    trackVersion,
    physicsVersion: rules.physicsVersion,
    rulesVersion: rules.rulesVersion,
    laps,
  };
  return {
    identity,
    key:
      "rumbarangay." +
      mode +
      "." +
      Object.values(identity).join(".") +
      (mode === "quick" && difficulty && difficulty !== "Normal"
        ? "." + difficulty
        : ""),
  };
}
export type Best = ReturnType<typeof recordKey>["identity"] & {
  kart?: Model;
  lapKart?: Model;
  splits?: number[];
  bestPosition?: number;
  last?: Race["summary"] & { elapsed: number; position?: number };
  total: number;
  times: number[];
  lap: number;
  date: string;
  lapDate: string;
};
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
function valid(times: number[], total: number, laps: number) {
  return (
    Array.isArray(times) &&
    times.length === laps &&
    times.every(positive) &&
    positive(total) &&
    times.reduce((a, b) => a + b, 0) === total
  );
}
export function readBest(
  course: Identity & { gates?: unknown[] } = practice,
  mode: "trial" | "quick" = "trial",
  difficulty?: string,
): Best | null {
  const { key, identity } = recordKey(course, mode, difficulty);
  try {
    const b = JSON.parse(localStorage.getItem(key) || "null");
    if (
      b &&
      Object.entries(identity).every(([k, v]) => b[k] === v) &&
      valid(b.times, b.total, course.laps) &&
      positive(b.lap) &&
      b.lap <= Math.min(...b.times) &&
      [b.date, b.lapDate].every(
        (s) => typeof s === "string" && Number.isFinite(Date.parse(s)),
      )
    ) {
      if (
        !Array.isArray(b.splits) ||
        (course.gates &&
          b.splits.length !== course.gates.length * course.laps) ||
        !b.splits.every(
          (t: number, i: number) =>
            positive(t) && t < b.total && (!i || t > b.splits[i - 1]),
        )
      )
        delete b.splits;
      if (!positive(b.bestPosition)) delete b.bestPosition;
      if (!positive(b.last?.elapsed)) delete b.last;
      if (!models.includes(b.kart)) b.kart = "Agila";
      if (!models.includes(b.lapKart)) b.lapKart = "Agila";
      return b;
    }
  } catch {
    /* Private browsing or malformed records. */
  }
  return null;
}
export function saveBest(
  r: Race,
  old: Best | null,
  position?: number,
  kart: Model = "Agila",
  difficulty?: string,
) {
  if (
    (r.mode !== "trial" && r.mode !== "quick") ||
    r.phase !== "finished" ||
    !valid(r.laps, r.elapsed, r.course.laps)
  )
    return false;
  const { key, identity } = recordKey(r.course, r.mode, difficulty);
  const now = new Date().toISOString(),
    fast = Math.min(...r.laps);
  const win = !old || r.elapsed < old.total,
    lapWin = !old || fast < old.lap;

  const best: Best = {
    ...identity,
    kart: win ? kart : old.kart,
    lapKart: lapWin ? kart : old.lapKart,
    splits:
      win || (!old.splits && r.elapsed === old.total) ? r.splits : old.splits,
    bestPosition: position
      ? Math.min(position, old?.bestPosition ?? Infinity)
      : undefined,
    last: { ...r.summary, elapsed: r.elapsed, position },
    total: win ? r.elapsed : old.total,
    times: win ? r.laps : old.times,
    date: win ? now : old.date,
    lap: lapWin ? fast : old.lap,
    lapDate: lapWin ? now : old.lapDate,
  };
  try {
    localStorage.setItem(key, JSON.stringify(best));
    return true;
  } catch {
    return false;
  }
}
