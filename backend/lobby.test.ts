import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { Client, Room } from "colyseus.js";
import { codePattern, type Lobby } from "../shared/lobby";
import { roster } from "../game/roster";
const guest = {
  nickname: " <Ana> ",
  kart: { model: "Agila", paint: roster.Agila.paint },
};
async function until(check: () => boolean) {
  for (let n = 0; n < 150; n++) {
    if (check()) return;
    await delay(25);
  }
  assert.fail("Timed out waiting for lobby");
}
test("private room lifecycle and authority", { timeout: 20000 }, async (t) => {
  const server = spawn(process.execPath, ["dist/backend/server.js"], {
    env: { ...process.env, PORT: "2598", GRACE_SECONDS: "1" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => {
    server.kill();
  });
  await once(server.stdout, "data");
  const url = "http://127.0.0.1:2598";
  assert.equal((await fetch(url + "/health")).status, 200);
  assert.equal(
    (
      await fetch(url + "/matchmake/create/private", {
        method: "POST",
        headers: { Origin: "https://untrusted.example" },
      })
    ).status,
    403,
  );
  const client = new Client("ws://127.0.0.1:2598");
  await assert.rejects(
    client.create("private", { ...guest, nickname: "<>" }),
    /Invalid guest/,
  );
  const rooms: Room[] = [];
  const states = new Map<string, Lobby>();
  const notices: string[] = [];
  function track(room: Room) {
    rooms.push(room);
    room.onMessage("lobby", (s: Lobby) => states.set(room.sessionId, s));
    room.onMessage("notice", (s: string) => notices.push(s));
    room.send("command", { type: "sync" });
    return room;
  }
  const a = track(await client.create("private", guest));
  const code = a.roomId;
  assert.match(code, codePattern);
  const state = () => states.get(a.sessionId)!;
  await until(() => !!state());
  assert.equal(state().players[0].nickname, "Ana");
  a.send("command", { type: "ready", ready: true });
  a.send("command", { type: "prepare" });
  await until(() => notices.length === 1);
  assert.equal(state().preparing, false);
  let b = track(await client.joinById(code, guest));
  await until(() => state().players.length === 2);
  b.send("command", { type: "circuit", circuit: "highland" });
  b.send("command", { type: "ready", id: a.sessionId, ready: false });
  b.send("command", { type: "kart", kart: { model: "invalid" } });
  b.send("command", { type: "results", time: 1 });
  await until(() => notices.length === 5);
  assert.equal(state().circuit, "juanico");
  assert.equal(state().players[0].ready, true);
  a.send("command", { type: "circuit", circuit: "marilaque" });
  await until(() => state().circuit === "marilaque");
  assert.ok(state().players.every((p) => !p.ready));
  b.send("command", { type: "ready", ready: true });
  b.send("command", {
    type: "kart",
    kart: { model: "Alon", paint: roster.Alon.paint },
  });
  await until(() => state().players[1].kart.model === "Alon");
  assert.equal(state().players[1].ready, false);
  for (const r of rooms) r.send("command", { type: "ready", ready: true });
  await until(() => state().players.every((p) => p.ready));
  b.send("command", { type: "prepare" });
  await until(() => notices.length === 6);
  a.send("command", { type: "prepare" });
  await until(() => states.get(b.sessionId)?.preparing === true);
  await assert.rejects(client.joinById(code, guest), /full or preparing/);
  const token = b.reconnectionToken;
  b.connection.close();
  await until(() => !state().players[1].online);
  b = track(await client.reconnect(token));
  await until(() => state().players[1].online);
  assert.equal(state().preparing, false);
  assert.equal(state().players[1].id, b.sessionId);
  assert.equal(state().players[1].ready, false);
  for (let n = 2; n < 8; n++) track(await client.joinById(code, guest));
  await until(() => state().players.length === 8);
  await assert.rejects(client.joinById(code, guest), /full or preparing/);
  a.connection.close();
  await until(() => states.get(b.sessionId)?.host === b.sessionId);
  assert.equal(states.get(b.sessionId)?.players.length, 7);
  for (let i = 0; i < 25; i++) b.send("command", { type: "sync" });
  await until(() => notices.some((s) => s.includes("Slow down")));
  await Promise.all(rooms.slice(2).map((r) => r.leave()));
  // Colyseus schedules disposal one second after a failed reconnection.
  await delay(1300);
  await assert.rejects(client.joinById(code, guest), /Room unavailable/);
});
