export const models = ["Agila", "Kidlat", "Bagwis", "Buhawi", "Alon"] as const;
export type Model = (typeof models)[number];
export type Paint = { body: string; accent: string; spoiler: string };
export const labels = {
  speed: "Top speed",
  accel: "Acceleration",
  brake: "Braking",
  steer: "Steering",
  drift: "Drift control",
  nitro: "Nitro efficiency",
  weight: "Weight",
};
type Stats = Record<keyof typeof labels, number>;
function design(
  role: string,
  description: string,
  body: string,
  accent: string,
  spoiler: string,
  stats: Stats,
) {
  return { role, description, paint: { body, accent, spoiler }, stats };
}
// Multipliers relative to the original chassis. Weight affects displacement during contact.
export const roster = {
  Agila: design(
    "Balanced",
    "Predictable through bends and easy to learn. A steady first ride.",
    "fa3626",
    "ffb914",
    "ffb914",
    { speed: 1, accel: 1, brake: 1, steer: 1, drift: 1, nitro: 1, weight: 1 },
  ),
  Kidlat: design(
    "Speed specialist",
    "Stretch your lead on the bridge. Brake early and protect your momentum.",
    "ffcb15",
    "202950",
    "f85128",
    {
      speed: 1.045,
      accel: 0.84,
      brake: 0.91,
      steer: 0.96,
      drift: 0.94,
      nitro: 0.88,
      weight: 1.08,
    },
  ),
  Bagwis: design(
    "Handling specialist",
    "Quick turn-in and strong brakes for tight, technical lines.",
    "00c7aa",
    "f1ffea",
    "073969",
    {
      speed: 0.98,
      accel: 0.96,
      brake: 1.12,
      steer: 1.15,
      drift: 0.96,
      nitro: 0.98,
      weight: 0.89,
    },
  ),
  Buhawi: design(
    "Acceleration specialist",
    "Launch hard and get back up to speed quickly after contact.",
    "ec4d87",
    "ffe5ba",
    "7937eb",
    {
      speed: 0.975,
      accel: 1.2,
      brake: 0.97,
      steer: 0.95,
      drift: 0.93,
      nitro: 1.06,
      weight: 1.14,
    },
  ),
  Alon: design(
    "Drift specialist",
    "Hold long slides and countersteer smoothly out of corners.",
    "3673ff",
    "5bfff8",
    "ebfaff",
    {
      speed: 0.995,
      accel: 0.96,
      brake: 0.96,
      steer: 1.03,
      drift: 1.18,
      nitro: 1.04,
      weight: 0.96,
    },
  ),
};
