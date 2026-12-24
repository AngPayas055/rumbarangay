import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { Client, Room } from "colyseus.js";
import { idle, type Frame } from "../shared/drive";
import type { Lobby, Circuit } from "../shared/lobby";
import { models, roster } from "../game/roster";
import { step } from "../game/physics";
import { ground } from "../game/surface";
import { Driving } from "./driving";

const guest = (n: number) => {
  const model = models[n % models.length];
  return {
    nickname: "Driver " + n,
    kart: { model, paint: { ...roster[model].paint, body: "abcde" + n } },
  };
};
async function waitFor(check: () => boolean) {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await delay(20);
  }
  assert.fail("Timed out waiting for simulation");
}
const cases: [number, Circuit][] = [
  [2, "juanico"],
  [4, "marilaque"],
  [8, "highland"],
];
test(
  "independent connections, load barrier and input authority",
  { timeout: 35000 },
  async (t) => {
    const proc = spawn(process.execPath, ["dist/backend/server.js"], {
      env: { ...process.env, PORT: "2599", TICK_HZ: "30" },
      stdio: ["ignore", "pipe", "inherit"],
    });
    t.after(() => {
      proc.kill();
    });
    await once(proc.stdout, "data");
    for (const [count, circuit] of cases) {
      const rooms: Room[] = [],
        frames: Frame[] = [],
        states: Lobby[] = [];
      const ticks: number[] = [];
      for (let n = 0; n < count; n++) {
        const client = new Client("ws://127.0.0.1:2599");
        const room =
          n === 0
            ? await client.create("private", guest(n))
            : await client.joinById(rooms[0].roomId, guest(n));
        rooms.push(room);
        room.onMessage("frame", (f: Frame) => {
          frames[n] = f;
          if (n === 0) ticks.push(f.tick);
        });
        room.onMessage("lobby", (s: Lobby) => (states[n] = s));
        room.send("command", { type: "sync" });
      }
      const host = rooms[0];
      host.send("command", { type: "circuit", circuit });
      await waitFor(() =>
        rooms.every(
          (_, i) =>
            states[i]?.circuit === circuit &&
            states[i].players.length === count,
        ),
      );
      for (const room of rooms)
        room.send("command", { type: "ready", ready: true });
      await waitFor(() => states[0].players.every((p) => p.ready));
      host.send("command", { type: "prepare" });
      await waitFor(() => states.every((s) => s.preparing));
      const run = states[0].run;
      for (const room of rooms.slice(1))
        room.send("command", { type: "loaded", run });
      await delay(120);
      assert.equal(frames.length, 0);
      host.send("command", { type: "loaded", run });
      await waitFor(() =>
        rooms.every((_, i) => frames[i]?.cars.length === count),
      );
      assert.equal(
        new Set(frames[0].cars.map((c) => [c.kart.x, c.kart.z].join())).size,
        count,
      );
      for (const [i, p] of states[0].players.entries())
        assert.deepEqual(p.kart, guest(i).kart);
      host.send("input", {
        run,
        seq: 9000,
        reset: false,
        input: idle,
        x: 99999,
        id: rooms[1].sessionId,
      });
      const start = performance.now(),
        first = frames[0].tick;
      for (let seq = 1; seq <= 45; seq++) {
        rooms.forEach((room, i) =>
          room.send("input", {
            run,
            seq,
            reset: false,
            input: {
              ...idle,
              gas: i % 2 === 0,
              brake: i % 2 !== 0,
              turn: i * 0.01,
            },
          }),
        );
        await delay(25 + ((seq * 13) % 17));
      }
      await waitFor(() =>
        frames.every((f) => f.cars.every((c) => c.ack === 45)),
      );
      const rate =
        ((frames[0].tick - first) * 1000) / (performance.now() - start);
      console.log(
        circuit,
        count,
        "clients",
        rate.toFixed(1),
        "Hz",
        ticks.length,
        "frames",
      );
      assert.ok(rate > 24 && rate < 36);
      for (const frame of frames)
        frame.cars.forEach((c, i) => {
          assert.equal(c.id, rooms[i].sessionId);
          assert.equal(c.kart.model, guest(i).kart.model);
          assert.equal(Math.sign(c.kart.speed), i % 2 === 0 ? 1 : -1);
        });
      await delay(400);
      assert.ok(frames[0].cars.every((c) => !c.input.gas && !c.input.brake));
      await Promise.all(rooms.map((r) => r.leave()));
    }
  },
);
test("eight kart tick cost, physics parity and elevation", () => {
  for (const [, circuit] of cases) {
    const players = Array.from({ length: 8 }, (_, i) => ({
      ...guest(i),
      id: String(i),
      online: true,
      ready: true,
    }));
    const game = new Driving({
      players,
      circuit,
      code: "ABCDEF",
      host: "0",
      run: 1,
      driving: true,
      preparing: true,
      hz: 30,
      grace: 15,
      loaded: 8,
    });
    const local = { ...game.frame.cars[0].kart };
    const costs: number[] = [];
    for (let seq = 1; seq <= 1200; seq++) {
      const input = {
        ...idle,
        gas: true,
        turn: Math.sin(seq / 20) * 0.16,
        drift: seq % 150 < 20,
        nitro: seq % 250 < 60,
      };
      for (const p of players)
        game.accept(p.id, { seq, run: 1, reset: false, input });
      const time = performance.now();
      game.tick();
      costs.push(performance.now() - time);
      local.impact = 0;
      for (let i = 0; i < 4; i++) step(local, input, game.track);
      assert.deepEqual(game.frame.cars[0].kart, local);
    }
    costs.sort((a, b) => a - b);
    let maxRise = 0,
      previous = ground(game.track.points[0], game.track).y;
    const pts = game.track.points;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length];
      const count = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z));
      for (let j = 1; j <= count; j++) {
        const y = ground(
          {
            x: a.x + ((b.x - a.x) * j) / count,
            z: a.z + ((b.z - a.z) * j) / count,
          },
          game.track,
        ).y;
        maxRise = Math.max(maxRise, Math.abs(y - previous));
        previous = y;
      }
    }
    console.log(
      circuit,
      "8 kart physics p95 ms",
      costs[1140].toFixed(3),
      "max rise per <=1m",
      maxRise.toFixed(3),
    );
    assert.ok(maxRise < 0.2);
  }
});
