import type { Track } from "./registry";
import { create } from "zustand";
import { Race, type Mode } from "./race";
import { readBest, saveBest, type Best } from "./records";
import { clearInput, useHud } from "./input";
import type { Kart } from "./state";
function snapshot(r: Race, previous: Best | null, saved: boolean, k?: Kart) {
  return {
    course: r.course,
    phase: r.phase,
    mode: r.mode,
    laps: r.laps,
    next: r.next,
    progress:
      k && r.mode === "trial" ? r.course.progress(k, r.laps.length, r.next) : 0,
    elapsed: r.elapsed,
    remaining: r.remaining,
    wrong: r.wrong,
    notice: r.elapsed < r.until ? r.notice : "",
    previous,
    saved,
  };
}
export const useRace = create(() => snapshot(new Race(), null, true));
let select: ((mode: Mode | null, course?: Track) => void) | undefined;
export function choose(mode: Mode | null, course?: Track) {
  select?.(mode, course);
}
export function session(k: Kart) {
  const race = new Race();
  let previous = readBest(race.course),
    saved = true;
  function publish() {
    useRace.setState(snapshot(race, previous, saved, k));
  }
  publish();
  select = (mode, course) => {
    if (course && race.phase === "selection") race.course = course;
    if (!race.select(mode, k, performance.now())) return;
    clearInput();
    previous = readBest(race.course);
    saved = true;
    useHud.setState({
      playing: !!mode,
      paused: false,
      kart: { ...k },
      nitroHeld: false,
    });
    publish();
  };
  const blocked = () => {
    const s = useHud.getState();
    return s.paused || s.recovering || s.recommend || s.portrait;
  };
  const unsub = useHud.subscribe(() => {
    const phase = race.phase;
    race.pause(blocked(), performance.now());
    if (phase !== race.phase) publish();
  });
  return {
    race,
    publish,
    finish() {
      clearInput();
      useHud.setState({ playing: false });
      previous = readBest(race.course) ?? previous;
      saved = saveBest(race, previous);
      publish();
    },
    dispose() {
      select = undefined;
      unsub();
      useHud.setState({ playing: false });
    },
  };
}
