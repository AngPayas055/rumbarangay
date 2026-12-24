import { practice } from "./registry";
import { rules } from "./gates";
import type { Race } from "./race";
function recordKey({ trackId, trackVersion, laps } = practice) {
  const identity = {
    trackId,
    trackVersion,
    physicsVersion: rules.physicsVersion,
    rulesVersion: rules.rulesVersion,
    laps,
  };
  return {
    identity,
    key: "rumbarangay.trial." + Object.values(identity).join("."),
  };
}
export type Best = ReturnType<typeof recordKey>["identity"] & {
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
export function readBest(course = practice): Best | null {
  const { key, identity } = recordKey(course);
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
    )
      return b;
  } catch {
    /* Private browsing or malformed records. */
  }
  return null;
}
export function saveBest(r: Race, old: Best | null) {
  const { key, identity } = recordKey(r.course);
  if (
    r.mode !== "trial" ||
    r.phase !== "finished" ||
    !valid(r.laps, r.elapsed, r.course.laps)
  )
    return false;
  const now = new Date().toISOString(),
    fast = Math.min(...r.laps);
  const win = !old || r.elapsed < old.total,
    lapWin = !old || fast < old.lap;
  if (!win && !lapWin) return true;
  const best: Best = {
    ...identity,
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
