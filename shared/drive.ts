import { spawn, type Kart, type Input } from "../game/state";
import { step } from "../game/physics";
import type { Track } from "../game/registry";
import type { Player } from "./lobby";
export const idle: Input = {
  gas: false,
  brake: false,
  turn: 0,
  drift: false,
  nitro: false,
};
export type Control = {
  run: number;
  seq: number;
  input: Input;
  reset: boolean;
};
export type Vehicle = {
  id: string;
  kart: Kart;
  progress?: number;
  position?: number;
  ack: number;
  input: Input;
  revision: number;
};
export type Frame = {
  run: number;
  tick: number;
  countdown?: number;
  cars: Vehicle[];
};
export function gridCar(p: Player, index: number, course: Track): Vehicle {
  const { x, z, yaw } = course.grid,
    side = index % 2 ? 3 : -3,
    back = Math.floor(index / 2) * 8;
  return {
    id: p.id,
    kart: {
      ...spawn(p.kart.model),
      x: x + side * Math.cos(yaw) - back * Math.sin(yaw),
      z: z - side * Math.sin(yaw) - back * Math.cos(yaw),
      yaw,
      path: yaw,
    },
    ack: 0,
    input: idle,
    revision: 0,
  };
}
export function simulate(k: Kart, input: Input, course: Track, hz: number) {
  let recovered = false;
  for (let i = 0; i < 120 / hz; i++)
    if (step(k, input, course)) recovered = true;
  return recovered;
}
