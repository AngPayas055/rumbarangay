import assert from "node:assert/strict";
import { NetworkDrive } from "./game/network";
import { practice } from "./game/registry";
import { roster } from "./game/roster";
import {
  gridCar,
  idle,
  simulate,
  type Frame,
  type Control,
} from "./shared/drive";
import type { Lobby } from "./shared/lobby";

// Synthetic ordered WebSocket delivery at 60 FPS. Vary both directions
// independently, including frames that arrive in a burst.
const players = ["local", "peer"].map((id) => ({
  id,
  nickname: id,
  ready: true,
  online: true,
  kart: { model: "Agila" as const, paint: roster.Agila.paint },
}));
const lobby: Lobby = {
  code: "AAAAAA",
  players,
  host: "local",
  circuit: "juanico",
  run: 1,
  loaded: 2,
  driving: true,
  preparing: true,
  grace: 15,
  hz: 30,
};
const cars = players.map((p, i) => gridCar(p, i, practice));
const inputs: { at: number; m: Control }[] = [],
  frames: { at: number; f: Frame }[] = [];
let frame = 0,
  largest = 0,
  localLargest = 0;
const game = new NetworkDrive(lobby, "local", practice, (channel, data) => {
  if (channel === "input")
    inputs.push({
      at: Math.max(inputs[inputs.length - 1]?.at ?? 0, frame + 2 + (frame % 5)),
      m: data as Control,
    });
});
const gas = { ...idle, gas: true };
game.receive(structuredClone({ cars, run: 1, tick: 0, countdown: 3000 }));
game.advance(0.1, gas, true);
assert.equal(game.local.speed, 0);
assert.equal(inputs.length, 0);
game.receive(structuredClone({ cars, run: 1, tick: 0, countdown: 0 }));
for (frame = 1; frame <= 180; frame++) {
  while (inputs.length && inputs[0].at <= frame) {
    const { m } = inputs.shift()!;
    cars[0].input = m.input;
    cars[0].ack = m.seq;
  }
  if (frame % 2 === 0) {
    simulate(cars[0].kart, cars[0].input, practice, 30);
    simulate(cars[1].kart, gas, practice, 30);
    frames.push({
      at: Math.max(
        frames[frames.length - 1]?.at ?? 0,
        frame + 2 + ((frame * 3) % 5),
      ),
      f: structuredClone({ cars, run: 1, tick: frame / 2 }),
    });
  }
  while (frames.length && frames[0].at <= frame)
    game.receive(frames.shift()!.f);
  const prior = game.others.get("peer")!.kart.z,
    local = game.local.z;
  game.advance(1 / 60, gas, false);
  if (frame === 1) assert.ok(game.local.speed > 0 && cars[0].kart.speed === 0);
  const delta = game.others.get("peer")!.kart.z - prior;
  assert.ok(delta >= 0);
  largest = Math.max(largest, delta);
  localLargest = Math.max(localLargest, Math.abs(game.local.z - local));
}
assert.ok(largest < 1 && localLargest < 1);
assert.ok(game.local.speed > 35 && game.others.get("peer")!.kart.speed > 35);
console.log(
  "Jitter test max local/remote displacement per 60Hz frame (m)",
  localLargest.toFixed(3),
  largest.toFixed(3),
);
game.interrupt();
const stopped = game.local.z;
game.advance(1 / 60, gas, false);
assert.equal(game.local.z, stopped);
game.connected = true;
game.receive({ cars, run: 1, tick: 93 });
game.advance(0, idle, false);
assert.equal(game.local.z, cars[0].kart.z);

const extra = { ...players[1], id: "third", nickname: "third" };
const live: Lobby = {
  ...lobby,
  players: [...players, extra],
  race: {
    circuit: "juanico",
    results: [{ id: "local", nickname: "local", position: 1, timeMs: 300000 }],
  },
};
game.update(live);
game.interrupt();
game.connected = true;
const remaining = [cars[1], gridCar(extra, 2, practice)];
game.receive({ cars: remaining, run: 1, tick: 9000 });
const before = inputs.length;
game.advance(0.1, gas, true);
assert.equal(game.target?.player.id, "peer");
game.cycle(1);
assert.equal(game.target?.player.id, "third");
game.cycle(-1);
assert.equal(game.target?.player.id, "peer");
game.update({
  ...live,
  players: live.players.map((p) => ({ ...p, online: p.id !== "peer" })),
});
assert.equal(game.target?.player.id, "third");
game.update(live);
game.receive({ cars: remaining, run: 1, tick: 9003 });
game.advance(0.1, gas, true);
game.update({
  ...live,
  race: {
    ...live.race!,
    results: [
      ...live.race!.results,
      { id: "third", nickname: "third", position: 2, timeMs: 300100 },
    ],
  },
});
assert.equal(game.target?.player.id, "peer");
assert.equal(inputs.length, before);
console.log(
  "Frozen grid, spectator reconnect, cycling, automatic handoff and no spectator inputs passed",
);
