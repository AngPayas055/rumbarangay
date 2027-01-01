import { create } from "zustand";
import { models, roster, type Model, type Paint } from "./roster";
const key = "rumbarangay.garage";
export type Kind = "skin" | "wheels" | "avatar";
export type Finish = Paint & Partial<Record<Kind, string>>;
type Finishes = Partial<Record<Model, Finish>>;
export type Item = {
  id: string;
  kind: Kind;
  title: string;
  minimum: number;
  price: number;
  revision: number;
  available: boolean;
};
type Wallet = {
  displayName?: string | null;
  selected: Model;
  paints: Finishes;
  revision: number;
  xp: number;
  gold: number;
  owned: string[];
  catalog: Item[];
  history: {
    id: string;
    created: string;
    item: string | null;
    xp: number;
    gold: number;
  }[];
  result?: { id: string | null; xp: number; gold: number; total_xp: number };
};
export function level(xp: number) {
  return 1 + Math.floor(xp / 500);
}
type Post = (action: string, data: Record<string, unknown>) => Promise<Wallet>;
let post: Post,
  generation = 0;
export const garage = create(() => ({
  shop: false,
  tryOn: null as Item | null,
  selected: "Agila" as Model,
  paints: {} as Finishes,
  open: false,
  owner: "",
  wallet: null as Wallet | null,
  busy: false,
  error: "",
  zoom: 1,
  preview: "Agila" as Model,
  angle: 2.08,
  dragging: false,
  rev: 0,
  unsaved: false,
}));
export function restoreGarage() {
  if (garage.getState().owner) return;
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
        paints[id] = { body: p.body, accent: p.accent, spoiler: p.spoiler };
    }
    garage.setState({
      selected: models.includes(data.selected) ? data.selected : "Agila",
      paints,
    });
  } catch {
    /* Storage is optional. */
  }
}
export function paintFor(id: Model): Finish {
  return garage.getState().paints[id] ?? roster[id].paint;
}
export function saveGarage(selected: Model, paints = garage.getState().paints) {
  if (garage.getState().owner) {
    garage.setState({ paints });
    return;
  }
  let unsaved = false;
  try {
    localStorage.setItem(key, JSON.stringify({ selected, paints }));
  } catch {
    unsaved = true;
  }
  garage.setState({ selected, paints, unsaved });
}

export function selectGarage(owner: string, send: Post) {
  post = send;
  if (garage.getState().owner === owner) return;
  generation++;
  garage.setState(garage.getInitialState(), true);
  restoreGarage();
  if (owner) {
    garage.setState({ owner });
    void syncGarage();
  }
}
export async function syncGarage(
  input: Record<string, unknown> = { op: "view" },
) {
  const { owner, busy } = garage.getState(),
    token = generation;
  if (!owner || busy) return;
  garage.setState({ busy: true, error: "" });
  try {
    const wallet = await post("garage", { ...input, username: owner });
    if (token !== generation) return;
    const current = garage.getState();
    const keep = input.op === "buy" || (!!input.race && current.open);
    if (keep && current.wallet && current.wallet.revision !== wallet.revision) {
      garage.setState({
        error: "Updated on another device. Refresh before saving.",
      });
      return;
    }
    const first = wallet.revision === 0;
    garage.setState({
      wallet,
      ...(keep || first
        ? {}
        : { selected: wallet.selected, paints: wallet.paints }),
    });
    return wallet;
  } catch (err) {
    if (token === generation)
      garage.setState({
        error: err instanceof Error ? err.message : "Garage offline.",
      });
  } finally {
    if (token === generation) garage.setState({ busy: false });
  }
}
export async function equip(selected: Model) {
  const { owner, wallet, paints } = garage.getState();
  if (!owner) {
    saveGarage(selected);
    return true;
  }
  if (!wallet) return false;
  return !!(await syncGarage({
    op: "equip",
    selected,
    paints,
    revision: wallet.revision,
  }));
}
export function buy(item: Item) {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = 64 | (b[6] & 15);
  b[8] = 128 | (b[8] & 63);
  const request = Array.from(
    b,
    (v, i) =>
      ([4, 6, 8, 10].includes(i) ? "-" : "") + v.toString(16).padStart(2, "0"),
  ).join("");
  return syncGarage({
    op: "buy",
    item: item.id,
    revision: item.revision,
    request,
  });
}
