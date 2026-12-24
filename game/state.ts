import type { Model } from "./roster";
export const spawn = (model: Model = "Agila") => ({
  model,
  x: 0,
  z: -56,
  yaw: 0,
  path: 0,
  speed: 0,
  steer: 0,
  grip: 7,
  slide: false,
  time: 0,
  side: 0,
  gap: 0,
  quality: 0,
  chain: 0,
  fuel: 0,
  boost: false,
  stuck: 0,
  entry: 0,
  impact: 0,
});
export type Kart = ReturnType<typeof spawn>;
export type Input = {
  gas: boolean;
  brake: boolean;
  turn: number;
  drift: boolean;
  nitro: boolean;
};
