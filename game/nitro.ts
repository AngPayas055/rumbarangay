import type { Kart } from "./state";
import { cfg as c, clamp } from "./config";
export function nitro(k: Kart, held: boolean, chain: boolean) {
  k.boost = held && k.speed > 0 && (k.boost ? k.fuel > 0 : k.fuel >= c.minFuel);
  if (k.boost) k.fuel = Math.max(0, k.fuel - c.drain * c.dt);
  else if (k.time > c.warmup)
    k.fuel = Math.min(
      100,
      k.fuel +
        (chain ? c.bonus : 0) +
        c.dt *
          c.charge *
          k.quality *
          clamp((k.speed - c.minSlide) / 20) *
          clamp(k.time),
    );
}
