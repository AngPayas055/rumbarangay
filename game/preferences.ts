import { levelsAI, type Difficulty } from "./driver";
import { create } from "zustand";
export const levels = ["Auto", "Low", "Medium", "High"] as const;
export const volumes = {
  master: 75,
  music: 35,
  effects: 70,
  engine: 55,
  ambience: 35,
};
export const toggles = {
  muted: false,
  particles: true,
  shake: true,
  lines: true,
  fov: true,
  environment: true,
};
type Options = typeof volumes &
  typeof toggles & {
    difficulty: Difficulty;
    quality: (typeof levels)[number];
    auto: boolean;
    showFPS: boolean;
    showMap: boolean;
  };
export const preferences = create<Options>(() => ({
  ...volumes,
  ...toggles,
  quality: "Auto",
  difficulty: "Normal",
  auto: false,
  showFPS: false,
  showMap: true,
}));
const key = "rumbarangay.settings";
export function loadSettings() {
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
      auto: data.auto === true,
      showFPS: data.showFPS === true,
      showMap: data.showMap !== false,
    });
  } catch {
    /* Storage may be disabled. */
  }
}
export function update(change: Partial<Options>) {
  preferences.setState(change);
  try {
    localStorage.setItem(key, JSON.stringify(preferences.getState()));
  } catch {
    /* Apply for this session only. */
  }
}
