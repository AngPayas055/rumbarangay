import { useNetwork, closeOnline } from "./network";
import { garage } from "./garage";
import { preferences } from "./preferences";
import { Field } from "./field";
import type { Difficulty } from "./driver";
import { practice, type Track } from "./registry";
import { create } from "zustand";
import { Race, type Mode } from "./race";
import { readBest, saveBest, type Best } from "./records";
import { clearInput, useHud } from "./input";
import type { Kart } from "./state";
function snapshot(
  r: Race,
  previous: Best | null,
  saved: boolean,
  k?: Kart,
  field?: Field,
) {
  return {
    standings: field?.standings() ?? [],
    message: "",
    gap: field ? field.leaderGap() : r.splitDelta(previous?.splits),
    stats: r.summary,
    difficulty: field?.difficulty,
    course: r.course,
    phase: r.phase,
    mode: r.mode,
    laps: r.laps,
    next: r.next,
    progress:
      k && (r.mode === "trial" || r.mode === "quick")
        ? r.course.progress(k, r.laps.length, r.next)
        : 0,
    elapsed: r.elapsed,
    remaining: r.remaining,
    wrong: r.wrong,
    notice: r.elapsed < r.until ? r.notice : "",
    previous,
    saved,
  };
}
export const circuitChoice = create(() => ({ id: practice.trackId }));
export const useRace = create(() => snapshot(new Race(), null, true));
let select:
  | ((mode: Mode | null, course?: Track, difficulty?: Difficulty) => void)
  | undefined;
export function choose(
  mode: Mode | null,
  course?: Track,
  difficulty?: Difficulty,
) {
  select?.(mode, course, difficulty);
}
export function session(k: Kart) {
  let finalized = false;
  let field: Field | undefined;
  const race = new Race();
  let previous = readBest(race.course),
    saved = true;
  let lastPosition = 0,
    finalStretch = false,
    message = "",
    until = 0;
  function publish() {
    const state = snapshot(race, previous, saved, k, field);
    const position = state.standings.findIndex((p) => p.id === "player") + 1;
    if (race.phase === "racing") {
      if (!finalStretch && state.progress >= 95) {
        finalStretch = true;
        message = "FINAL STRETCH";
        until = race.elapsed + 2700;
      } else if (
        position &&
        lastPosition &&
        position !== lastPosition &&
        race.elapsed > 1000 &&
        race.elapsed >= until
      ) {
        message =
          (position < lastPosition ? "UP TO P" : "DOWN TO P") + position;
        until = race.elapsed + 1300;
      }
      lastPosition = position;
    }
    state.message = race.elapsed < until ? message : "";
    useRace.setState(state);
  }
  publish();
  select = (mode, course, difficulty) => {
    if (!mode && (race.phase === "paused" || race.phase === "finished"))
      race.course = practice;
    else if (course && race.phase === "selection") race.course = course;
    if (!race.select(mode, k, performance.now())) return;
    const network = useNetwork.getState().drive;
    if (!mode && network) closeOnline();
    if (mode && network) Object.assign(k, network.local);
    else k.model = garage.getState().selected;
    finalized = false;
    lastPosition = until = 0;
    finalStretch = false;
    message = "";
    field =
      mode === "quick"
        ? new Field(race, k, difficulty ?? preferences.getState().difficulty)
        : undefined;
    clearInput();
    previous = readBest(
      race.course,
      mode === "quick" ? "quick" : "trial",
      field?.difficulty,
    );
    saved = true;
    useHud.setState({
      watching: "",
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
    get field() {
      return field;
    },
    publish,
    finish() {
      if (finalized || race.phase !== "finished") return;
      finalized = true;
      clearInput();
      useHud.setState({ playing: false });
      previous =
        readBest(race.course, field ? "quick" : "trial", field?.difficulty) ??
        previous;
      const position = field
        ? field.standings().findIndex((p) => p.id === "player") + 1
        : undefined;
      saved = saveBest(race, previous, position, k.model, field?.difficulty);
      publish();
    },
    dispose() {
      select = undefined;
      useRace.setState(useRace.getInitialState(), true);
      unsub();
      useHud.setState({ playing: false });
    },
  };
}
