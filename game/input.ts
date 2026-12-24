import { create } from "zustand";
import { spawn } from "./state";
export const useHud = create(() => ({
  kart: spawn(),
  paused: false,
  debug: false,
  far: false,
  touch: false,
  fps: 0,
  ready: false,
}));
const keys = new Set<string>();
export const fingers = new Map<number, string>();
export function action(code: string) {
  const s = useHud.getState();
  if (code === "Escape") {
    keys.clear();
    fingers.clear();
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
  const has = (a: string, b = "") =>
    keys.has(a) || keys.has(b) || Array.from(fingers.values()).includes(a);
  return {
    gas: has("KeyW", "ArrowUp"),
    brake: has("KeyS", "ArrowDown"),
    turn: +has("KeyD", "ArrowRight") - +has("KeyA", "ArrowLeft"),
    drift: has("Space"),
    nitro: has("ShiftLeft"),
  };
}
export function listen() {
  useHud.setState({
    touch: matchMedia("(pointer:coarse)").matches,
    paused: false,
  });
  const abort = new AbortController(),
    options = { signal: abort.signal };
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        !/^(Key[WASDRCF]|Arrow(Up|Down|Right|Left)|Space|ShiftLeft|Escape)$/.test(
          e.code,
        )
      )
        return;
      e.preventDefault();
      if (e.repeat) return;
      useHud.setState({ touch: false });
      fingers.clear();
      keys.add(e.code);
      action(e.code);
    },
    options,
  );
  window.addEventListener("keyup", (e) => keys.delete(e.code), options);
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "touch") useHud.setState({ touch: true });
    },
    options,
  );
  window.addEventListener(
    "blur",
    () => {
      if (!useHud.getState().paused) action("Escape");
    },
    options,
  );
  return () => {
    abort.abort();
    keys.clear();
    fingers.clear();
  };
}
