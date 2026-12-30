import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { Client, Room } from "colyseus.js";
import type { Lobby } from "../shared/lobby";
import { roster } from "../game/roster";
import { pool } from "./database";
test(
  "a drain blocks a prepared start but retains active racers and their recovery seats",
  { skip: process.env.ACCOUNT_TESTS !== "1", timeout: 20000 },
  async (t) => {
    const server = spawn(process.execPath, ["dist/backend/server.js"], {
      env: { ...process.env, PORT: "2596", BIND_ADDRESS: "127.0.0.1" },
      stdio: ["ignore", "pipe", "inherit"],
    });
    t.after(async () => {
      server.kill();
      await pool.query(
        "DELETE FROM maintenance_window WHERE message='drain-test'",
      );
      await pool.end();
    });
    await once(server.stdout, "data");
    const client = new Client("ws://127.0.0.1:2596");
    const guest = {
      nickname: "Guest",
      kart: { model: "Agila", paint: roster.Agila.paint },
    };
    let state: Lobby | undefined;
    const listen = (room: Room) => {
      room.onMessage("*", () => {});
      return room;
    };
    const a = listen(await client.create("private", guest));
    a.onMessage("lobby", (s: Lobby) => {
      state = s;
    });
    let b = listen(await client.joinById(a.roomId, guest));
    async function wait(check: (s: Lobby) => boolean) {
      for (let i = 0; i < 150; i++) {
        if (state && check(state)) return;
        await delay(25);
      }
      assert.fail("room state timeout");
    }
    const close = () =>
      pool.query(
        "INSERT INTO maintenance_window(message,publish_at,starts,estimate) VALUES('drain-test',now(),now()+interval '10 minutes',now()+interval '40 minutes')",
      );
    for (const run of [1, 2]) {
      for (const room of [a, b])
        room.send("command", { type: "ready", ready: true });
      await wait(
        (s) => s.players.length === 2 && s.players.every((p) => p.ready),
      );
      a.send("command", { type: "prepare" });
      await wait((s) => s.preparing && s.run === run);
      if (run === 1) await close();
      for (const room of [a, b]) room.send("command", { type: "loaded", run });
      if (run === 1) {
        await wait((s) => !s.preparing && !s.driving);
        await pool.query(
          "DELETE FROM maintenance_window WHERE message='drain-test'",
        );
      }
    }
    await wait((s) => s.driving);
    await close();
    await assert.rejects(client.create("private", guest), /Maintenance/);
    const token = b.reconnectionToken;
    b.connection.close();
    await wait((s) => !s.players[1].online);
    b = listen(await client.reconnect(token));
    await wait(
      (s) => s.driving && s.players[1].online && s.race?.results.length === 0,
    );
    await b.leave();
    await a.leave();
  },
);
