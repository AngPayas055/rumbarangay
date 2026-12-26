import { roster } from "./roster";
import type { Kart } from "./state";
import { cfg as c, clamp } from "./config";
export function nitro(k: Kart, held: boolean) {
  k.boost =
    held && k.speed > 0 && (k.boost ? k.fuel > 1e-9 : k.fuel >= c.minFuel);
  if (k.boost)
    k.fuel = Math.max(
      0,
      k.fuel -
        (c.fuelCapacity * c.dt) /
          (c.boostSeconds * roster[k.model].stats.nitro),
    );
}

// Use signed ground travel after collision resolution, never throttle or wheel RPM.
export function regenerate(k: Kart, forwardMeters: number) {
  if (k.boost || k.stuck > 0 || k.speed <= 0 || forwardMeters <= 0) return;
  const kmh = (forwardMeters * 3.6) / c.dt;
  let rate = 0;
  if (k.slide && k.time > c.warmup && k.quality > 0 && k.speed >= c.minSlide) {
    const quality = k.quality + (k.chain > 0 ? c.chainQualityBonus : 0);
    for (const [threshold, reward] of c.driftRates) {
      if (quality < threshold) break;
      rate = reward;
    }
  } else {
    for (const [threshold, reward] of c.passiveRates) {
      if (kmh <= threshold) break;
      rate += (reward - rate) * clamp((kmh - threshold) / c.rampKmh);
    }
  }
  k.fuel = clamp(k.fuel + rate * c.dt, 0, c.fuelCapacity);
}
