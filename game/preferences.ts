import { levelsAI, type Difficulty } from "./driver";
import { create } from "zustand";
export const levels = ["Auto", "Low", "Medium", "High"] as const;
type Options = {
  difficulty: Difficulty;
  quality: (typeof levels)[number];
  auto: boolean;
  showFPS: boolean;
  showMap: boolean;
};
export const preferences = create<Options>(() => ({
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
    preferences.setState({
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
