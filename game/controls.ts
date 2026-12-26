import {
  preferences,
  loadSettings,
  bindSettings,
  saveGuest,
} from "./preferences";
import { create } from "zustand";
import { actions, defaults, valid, type Settings } from "../shared/controls";
export const controls = create(() => ({
  value: defaults,
  status: "Local",
  sensor: "Touch",
}));
let owner = "",
  device = "",
  cache = "",
  timer: number | undefined;
type Request = (
  action: string,
  data: Record<string, unknown>,
) => Promise<{ value?: Settings }>;
let request: Request;
let revision = 0,
  dirty = false,
  saving = false;
function remember() {
  try {
    localStorage.setItem(
      cache,
      JSON.stringify({ value: controls.getState().value, dirty }),
    );
  } catch {
    controls.setState({ status: "Session only" });
  }
}
// Older profiles stored auto=false even when the player never touched the toggle.
function readProfile(value: unknown): value is Settings {
  if (value && typeof value === "object" && "general" in value) {
    const options = value.general;
    if (
      options &&
      typeof options === "object" &&
      "auto" in options &&
      !("autoGas" in options)
    ) {
      const { auto, ...previous } = options;
      if (typeof auto !== "boolean") return false;
      value.general = { ...previous, autoGas: true };
    }
  }
  return valid(value);
}
export function selectControls(username: string, post: Request) {
  request = post;
  if (!device) {
    loadSettings();
    bindSettings((general) => {
      change({ general });
      if (!owner) saveGuest();
    });
    device = matchMedia("(pointer:coarse)").matches ? "mobile" : "desktop";
    window.addEventListener("online", () => void sync());
  }
  const key =
    "rum.controls." +
    device +
    "." +
    (username ? "player." + username : "guest");
  if (cache !== key) {
    if (cache && !owner) remember();
    revision++;
    owner = username;
    cache = key;
    dirty = false;
    let value =
      owner || revision > 1
        ? defaults
        : { ...defaults, general: preferences.getState() };
    try {
      const local = JSON.parse(localStorage.getItem(key) || "null");
      if (readProfile(local?.value)) {
        value = local.value;
        dirty = !!local.dirty;
      }
    } catch {}
    preferences.setState(value.general);
    controls.setState({ value, status: owner ? "Loading" : "Guest · local" });
    watchTilt(value.tilt);
  }
  void sync();
}
export async function sync() {
  if (!owner || saving) return;
  const rev = revision,
    write = dirty;
  saving = true;
  try {
    const result = await request("controls", {
      username: owner,
      device,
      ...(write ? { value: controls.getState().value } : {}),
    });
    if (rev !== revision) return;
    if (!write && readProfile(result.value)) {
      preferences.setState(result.value.general);
      if (controls.getState().value.tilt !== result.value.tilt)
        watchTilt(result.value.tilt);
      controls.setState({ value: result.value });
    }
    dirty = false;
    controls.setState({ status: "Synced · " + device });
    remember();
  } catch {
    if (rev === revision)
      controls.setState({
        status: dirty
          ? "Saved locally · retry pending"
          : "Offline · local controls",
      });
  } finally {
    saving = false;
    if (rev !== revision) void sync();
  }
}
export function change(patch: Partial<Settings>) {
  const value = { ...controls.getState().value, ...patch };
  if (!valid(value)) return;
  revision++;
  dirty = !!owner;
  controls.setState({ value, status: owner ? "Saving..." : "Guest · local" });
  remember();
  if (patch.tilt !== undefined) watchTilt(value.tilt, true);
  window.clearTimeout(timer);
  timer = window.setTimeout(sync, 450);
}
export function mapped(code: string) {
  const index = controls.getState().value.keys.indexOf(code);
  if (index >= 0) return actions[index];
  if (
    [
      "Escape",
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "ShiftRight",
    ].includes(code)
  )
    return code;
  return "";
}
let raw = 0,
  filtered = 0,
  last = -Infinity,
  side = 0,
  neutral = 0,
  attempt = 0;
const orientation = () => screen.orientation?.angle ?? window.orientation;
function sample(e: DeviceOrientationEvent) {
  if (
    e.beta === null ||
    !Number.isFinite(e.beta) ||
    !matchMedia("(orientation: landscape)").matches
  )
    return;
  const sign = orientation() === 270 || orientation() === -90 ? -1 : 1;
  const now = performance.now();
  if (sign !== side) {
    side = sign;
    last = -Infinity;
    try {
      neutral = Number(localStorage.getItem("rum.neutral." + side)) || 0;
    } catch {
      neutral = 0;
    }
  }
  raw = e.beta * side;
  const { dead, sensitivity } = controls.getState().value;
  const angle = raw - neutral;
  const steer =
    Math.sign(angle) *
    Math.min(1, (Math.max(0, Math.abs(angle) - dead) * sensitivity) / 3000);
  filtered += (steer - filtered) * (1 - Math.exp(-(now - last) / 65));
  last = now;
  if (controls.getState().sensor !== "Tilt active")
    controls.setState({ sensor: "Tilt active" });
}
export function tiltTurn() {
  return controls.getState().value.tilt && performance.now() - last < 450
    ? filtered
    : 0;
}
export function calibrate() {
  if (performance.now() - last >= 450) return;
  neutral = raw;
  filtered = 0;
  try {
    localStorage.setItem("rum.neutral." + side, String(raw));
  } catch {}
}
async function watchTilt(enable: boolean, gesture = false) {
  const id = ++attempt;
  last = -Infinity;
  filtered = 0;
  window.removeEventListener("deviceorientation", sample);
  const report = (sensor: string) => {
    if (id === attempt) controls.setState({ sensor });
  };
  if (!enable) return report("Touch");
  if (!isSecureContext)
    return report("Touch fallback · tilt needs HTTPS or USB localhost");
  if (!window.DeviceOrientationEvent)
    return report("Touch fallback · sensor unavailable");
  const api = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
    requestPermission?: () => Promise<string>;
  };
  try {
    if (api.requestPermission) {
      if (!gesture && controls.getState().sensor !== "Tilt active")
        return report("Tap Enable tilt · touch active");
      if (gesture && (await api.requestPermission()) !== "granted")
        return report("Permission denied · touch active");
    }
    if (id !== attempt) return;
    report("Waiting for tilt · touch active");
    window.addEventListener("deviceorientation", sample);
    setTimeout(() => {
      if (performance.now() - last > 450)
        report("No sensor data · touch active");
    }, 1800);
  } catch {
    report("Tilt unavailable · touch active");
  }
}
