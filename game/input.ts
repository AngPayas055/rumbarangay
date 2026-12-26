import { mapped, tiltTurn } from "./controls";
import { initialPrompt } from "./fullscreen";
import { preferences } from "./preferences";
import { create } from "zustand";
import { spawn } from "./state";
export const useHud = create(() => ({
  kart: spawn(),
  watching: "",
  playing: false,
  paused: false,
  recommend: false,
  portrait: false,
  recovering: false,
  debug: false,
  far: false,
  touch: false,
  fps: 0,
  nitroHeld: false,
  ready: false,
}));
const keys = new Set<string>();
export const fingers = new Map<number, string>();
export function clearInput() {
  keys.clear();
  fingers.clear();
  resetRequested = false;
  document
    .querySelectorAll("[data-held]")
    .forEach((el) => el.removeAttribute("data-held"));
}
export function action(code: string) {
  const s = useHud.getState();
  if (!s.playing || s.recommend || s.portrait || s.recovering) return;
  if (code === "Escape") {
    clearInput();
    useHud.setState({ paused: !s.paused });
  }
  if (code === "KeyC") useHud.setState({ far: !s.far });
  if (code === "KeyF") useHud.setState({ debug: !s.debug });
  if (code === "KeyR") resetRequested = true;
}
let resetRequested = false;
export function takeReset() {
  const r = resetRequested;
  resetRequested = false;
  return r;
}
export function input() {
  const s = useHud.getState();
  const has = (a: string, b = "") =>
    keys.has(a) || keys.has(b) || Array.from(fingers.values()).includes(a);
  return {
    gas:
      !has("KeyS", "ArrowDown") &&
      (preferences.getState().autoGas || has("KeyW", "ArrowUp")),
    brake: has("KeyS", "ArrowDown"),
    turn:
      +has("KeyD", "ArrowRight") - +has("KeyA", "ArrowLeft") ||
      (s.playing && !s.paused && !s.recommend && !s.portrait && !s.recovering
        ? tiltTurn()
        : 0),
    drift: has("Space"),
    nitro: has("ShiftLeft", "ShiftRight"),
  };
}
export function listen() {
  useHud.setState({
    recommend: initialPrompt(),
    touch: matchMedia("(pointer:coarse)").matches,
    paused: false,
  });
  const abort = new AbortController(),
    options = { signal: abort.signal };
  const orientation = matchMedia("(orientation: portrait)");
  function rotate() {
    clearInput();
    useHud.setState({
      portrait:
        orientation.matches &&
        (navigator.maxTouchPoints > 0 ||
          matchMedia("(any-pointer: coarse)").matches),
    });
  }
  rotate();
  orientation.addEventListener("change", rotate, options);
  screen.orientation?.addEventListener?.("change", rotate, options);
  window.addEventListener("orientationchange", rotate, options);
  function blur() {
    clearInput();
    if (
      useHud.getState().playing &&
      !useHud.getState().portrait &&
      !useHud.getState().recommend
    )
      useHud.setState({ paused: true });
  }
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) blur();
    },
    options,
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        (e.ctrlKey && !e.code.startsWith("Control")) ||
        e.altKey ||
        e.metaKey ||
        !mapped(e.code) ||
        e.defaultPrevented
      )
        return;
      const s = useHud.getState();
      if (
        !s.playing ||
        s.recommend ||
        s.portrait ||
        s.recovering ||
        (s.paused && e.code !== "Escape")
      )
        return;
      e.preventDefault();
      if (e.repeat) return;
      if (e.code !== "Escape") useHud.setState({ touch: false });
      fingers.clear();
      keys.add(mapped(e.code));
      action(mapped(e.code));
    },
    options,
  );
  window.addEventListener("keyup", (e) => keys.delete(mapped(e.code)), options);
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "touch") useHud.setState({ touch: true });
    },
    options,
  );
  window.addEventListener("blur", blur, options);
  return () => {
    abort.abort();
    clearInput();
  };
}
