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
export type Options = typeof volumes &
  typeof toggles & {
    difficulty: "Easy" | "Normal" | "Hard";
    quality: (typeof levels)[number];
    autoGas: boolean;
    showFPS: boolean;
    showMap: boolean;
  };
export const general: Options = {
  ...volumes,
  ...toggles,
  quality: "Auto",
  difficulty: "Normal",
  autoGas: true,
  showFPS: false,
  showMap: true,
};

function validGeneral(p: Options) {
  if (
    !p ||
    typeof p !== "object" ||
    Object.keys(p).length !== Object.keys(general).length
  )
    return false;
  return (
    levels.includes(p.quality) &&
    ["Easy", "Normal", "Hard"].includes(p.difficulty) &&
    Object.keys(volumes).every((k) => {
      const n = p[k as keyof typeof volumes];
      return Number.isFinite(n) && n >= 0 && n <= 100;
    }) &&
    [...Object.keys(toggles), "autoGas", "showMap", "showFPS"].every(
      (k) => typeof p[k as keyof Options] === "boolean",
    )
  );
}
export const bindings = {
  KeyW: "Gas",
  KeyS: "Brake",
  KeyA: "Left",
  KeyD: "Right",
  Space: "Drift",
  ShiftLeft: "Nitro",
  KeyR: "Reset kart",
  KeyC: "Camera",
  KeyF: "Debug",
};
export const actions = Object.keys(bindings) as (keyof typeof bindings)[];
export const defaults = {
  general,
  tilt: false,
  mirror: false,
  vibrate: false,
  sensitivity: 100,
  dead: 4,
  size: 100,
  opacity: 95,
  steering: 100,
  lift: 0,
  actionLift: 0,
  slots: [2, 3, 4, 5],
  sizes: [100, 100, 100, 100],
  keys: actions.map((key) =>
    key === "Space" ? "Numpad0" : key === "ShiftLeft" ? "Numpad3" : String(key),
  ),
};
export type Settings = typeof defaults;
export const ranges = {
  sensitivity: [50, 200],
  dead: [0, 15],
  size: [80, 130],
  opacity: [30, 100],
  steering: [80, 125],
  lift: [0, 20],
  actionLift: [0, 12],
};
export function validKey(code: string) {
  return /^(Key[A-Z]|Digit[0-9]|Space|Arrow(Left|Right|Up|Down)|Shift(Left|Right)|Control(Left|Right)|Numpad[0-9]|Enter|Backspace|Comma|Period|Slash|Semicolon|Quote|Minus|Equal|BracketLeft|BracketRight)$/.test(
    code,
  );
}
export function valid(x: unknown): x is Settings {
  if (
    !x ||
    typeof x !== "object" ||
    Object.keys(x).length !== Object.keys(defaults).length
  )
    return false;
  const p = x as Settings;
  return (
    validGeneral(p.general) &&
    [p.tilt, p.mirror, p.vibrate].every((b) => typeof b === "boolean") &&
    Object.entries(ranges).every(([key, [min, max]]) => {
      const v = p[key as keyof typeof ranges];
      return Number.isInteger(v) && v >= min && v <= max;
    }) &&
    Array.isArray(p.slots) &&
    p.slots.length === 4 &&
    [2, 3, 4, 5].every((n) => p.slots.includes(n)) &&
    Array.isArray(p.sizes) &&
    p.sizes.length === 4 &&
    p.sizes.every((n) => Number.isInteger(n) && n >= 75 && n <= 100) &&
    Array.isArray(p.keys) &&
    p.keys.length === actions.length &&
    new Set(p.keys).size === actions.length &&
    p.keys.every((k) => typeof k === "string" && validKey(k))
  );
}
