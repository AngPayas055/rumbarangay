export const cfg = {
  dt: 1 / 120,
  road: 10,
  wall: 14,
  radius: 1,
  max: 46,
  reverse: 10,
  accel: 14,
  brake: 28,
  drag: 3,
  grass: 14,
  grassDrag: 23,
  steerRate: 6,
  yaw: 2.2,
  highYaw: 1.22,
  grip: 7,
  slideGrip: 0.46,
  counter: 0.85,
  gripRate: 14,
  slideYaw: 1.64,
  minSlide: 14,
  minAngle: 0.14,
  ideal: 0.48,
  over: 0.8,
  loss: 35,
  // [lower speed in km/h, percentage points per second]
  passiveRates: [
    [30, 0.5],
    [60, 1],
    [100, 1.5],
    [140, 2],
  ] as const,
  rampKmh: 2,
  // [minimum drift quality, percentage points per second]
  driftRates: [
    [0, 2],
    [0.3, 5],
    [0.55, 8],
    [0.8, 12],
  ] as const,
  chainQualityBonus: 0.15,
  warmup: 0.46,
  chainWindow: 0.74,
  boostMax: 220 / 3.6, // m/s
  boostMultiplier: 1.5,
  boostSeconds: 3,
  fuelCapacity: 100,
  minFuel: 6,
  recovery: 2,
  bounce: 0.52,
};
export const clamp = (n: number, l = 0, h = 1) => Math.max(l, Math.min(h, n));
export const approach = (n: number, t: number, d: number) =>
  n + clamp(t - n, -d, d);
