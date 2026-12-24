import { create } from "zustand";
import { models, roster, type Model, type Paint } from "./roster";
const key = "rumbarangay.garage";
type Finishes = Partial<Record<Model, Paint>>;
export const garage = create(() => ({
  selected: "Agila" as Model,
  paints: {} as Finishes,
  open: false,
  preview: "Agila" as Model,
  angle: 2.08,
  dragging: false,
  rev: 0,
  unsaved: false,
}));
export function restoreGarage() {
  garage.setState(garage.getInitialState(), true);
  try {
    const data = JSON.parse(localStorage.getItem(key) || "{}");
    const paints: Finishes = {};
    for (const id of models) {
      const p = data.paints?.[id];
      if (
        p &&
        [p.body, p.accent, p.spoiler].every(
          (v) => typeof v === "string" && /^[a-f0-9]{6}$/i.test(v),
        )
      )
        paints[id] = p;
    }
    garage.setState({
      selected: models.includes(data.selected) ? data.selected : "Agila",
      paints,
    });
  } catch {
    /* Storage is optional. */
  }
}
export function paintFor(id: Model) {
  return garage.getState().paints[id] ?? roster[id].paint;
}
export function saveGarage(selected: Model, paints = garage.getState().paints) {
  let unsaved = false;
  try {
    localStorage.setItem(key, JSON.stringify({ selected, paints }));
  } catch {
    unsaved = true;
  }
  garage.setState({ selected, paints, unsaved });
}
