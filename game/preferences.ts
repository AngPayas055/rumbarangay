import { levelsAI } from "./driver";
import { create } from "zustand";
import {
  general,
  levels,
  toggles,
  volumes,
  type Options,
} from "../shared/controls";
export { levels, toggles, volumes };
export const preferences = create<Options>(() => ({ ...general }));
const key = "rumbarangay.settings";
let loaded = false;
export function loadSettings() {
  if (loaded) return;
  loaded = true;
  try {
    const data = JSON.parse(localStorage.getItem(key) || "{}");
    const audio = { ...volumes },
      visual = { ...toggles };
    for (const k of Object.keys(audio) as (keyof typeof audio)[])
      if (Number.isFinite(data[k]))
        audio[k] = Math.min(100, Math.max(0, data[k]));
    for (const k of Object.keys(visual) as (keyof typeof visual)[])
      if (typeof data[k] === "boolean") visual[k] = data[k];
    preferences.setState({
      ...audio,
      ...visual,
      difficulty: levelsAI.includes(data.difficulty)
        ? data.difficulty
        : "Normal",
      quality: levels.includes(data.quality) ? data.quality : "Auto",
      autoGas: data.autoGas !== false,
      showFPS: data.showFPS === true,
      showMap: data.showMap !== false,
    });
  } catch {
    /* Storage may be disabled. */
  }
}
export function update(change: Partial<Options>) {
  preferences.setState(change);
  if (onUpdate) {
    onUpdate(preferences.getState());
    return;
  }
  saveGuest();
}
let onUpdate: ((value: Options) => void) | undefined;
export function bindSettings(save: (value: Options) => void) {
  onUpdate = save;
}
export function saveGuest() {
  try {
    localStorage.setItem(key, JSON.stringify(preferences.getState()));
  } catch {
    /* Apply for this session only. */
  }
}
