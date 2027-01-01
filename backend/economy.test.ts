import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "colyseus.js";
import type { Lobby } from "../shared/lobby";
import { randomBytes, createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { economy, rates, resolveKart } from "./economy";
import { persist } from "./history";
import { pool } from "./database";

test(
  "garage, rewards, ownership, replay and staff controls",
  { skip: process.env.ACCOUNT_TESTS !== "1" },
  async (t) => {
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const races: string[] = [];
    t.after(async () => {
      await pool.query("DELETE FROM staff_events WHERE actor=$1", [ids[2]]);
      await pool.query("DELETE FROM players WHERE id=ANY($1)", [ids]);
      await pool.query("DELETE FROM races WHERE id=ANY($1)", [races]);
      await pool.end();
    });
    for (const id of ids)
      await pool.query(
        "INSERT INTO players(id,username,email,password_hash,verified) VALUES($1,$2,$3,'disabled',true)",
        [id, id.slice(0, 8), id + "@example.invalid"],
      );
    const [a, b, d] = ids;
    for (const displayName of ["<script>", " ", "x".repeat(21)])
      assert.ok("error" in (await economy(a, { op: "name", displayName })));
    await economy(a, { op: "name", displayName: "Manila Pilot" });
    assert.equal(
      ((await economy(a, { op: "view" })) as { displayName: string })
        .displayName,
      "Manila Pilot",
    );
    assert.equal(
      ((await economy(b, { op: "view" })) as { displayName: string })
        .displayName,
      null,
    );
    const server = spawn(process.execPath, ["dist/backend/server.js"], {
      env: {
        ...process.env,
        PORT: "2597",
        BIND_ADDRESS: "127.0.0.1",
        FRONTEND_ORIGINS: "http://127.0.0.1:3000",
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    t.after(() => {
      server.kill();
    });
    await once(server.stdout, "data");
    const raw = randomBytes(32).toString("base64url");
    await pool.query(
      "INSERT INTO sessions(digest,player_id,expires_at) VALUES($1,$2,now()+interval '1 minute')",
      [createHash("sha256").update(raw).digest("hex"), a],
    );
    const headers = {
      Origin: "http://127.0.0.1:3000",
      Cookie: "rum_local=" + raw,
      "Content-Type": "application/json",
    };
    const endpoint = "http://127.0.0.1:2597";
    const api = (username: string, input: object) =>
      fetch(endpoint + "/account/garage", {
        method: "POST",
        headers,
        body: JSON.stringify({ username, ...input }),
      });
    assert.equal((await api(b.slice(0, 8), { op: "view" })).status, 403);
    const rules = await rates();
    const race = () => {
      const id = randomUUID();
      races.push(id);
      return {
        race: {
          id,
          circuit: "juanico" as const,
          startedAt: new Date().toISOString(),
          durationMs: 90000,
          competitors: 3,
        },
        reward: rules,
        rows: ids.map((playerId, i) => ({
          playerId,
          raceId: id,
          ...(i === 2
            ? { status: "timeout" as const }
            : {
                status: "finished" as const,
                timeMs: 80000 + i,
                position: i + 1,
              }),
        })),
      };
    };
    const view = async (id = a) =>
      (
        await pool.query(
          "SELECT xp,gold FROM player_progress WHERE player_id=$1",
          [id],
        )
      ).rows[0];
    const paint = { body: "ff0000", accent: "ffffff", spoiler: "aaaaaa" };
    const equip = {
      op: "equip",
      selected: "Agila",
      revision: 0,
      paints: { Agila: { ...paint, wheels: "sun" } },
    };
    const buy = { op: "buy", item: "sun", revision: 0, request: randomUUID() };
    for (const invalid of [
      buy,
      equip,
      { op: "manage" },
      { ...buy, price: 0 },
      { ...equip, selected: "forged" },
    ])
      assert.ok("error" in (await economy(a, invalid)));
    const old = race();
    await persist({ ...old, reward: undefined });
    await persist(old);
    const short = race();
    Object.assign(short.rows[0], { timeMs: 1 });
    await persist(short);
    assert.equal((await view()).gold, 0);
    const first = race();
    await Promise.all([persist(first), persist(first)]);
    assert.deepEqual(await view(), { xp: rules.xp, gold: rules.gold });
    assert.equal((await view(d)).gold, 0);
    assert.ok("error" in (await economy(a, { ...buy, item: "mango" })));
    await Promise.all([economy(a, buy), economy(a, buy)]);
    assert.equal((await view()).gold, rules.gold - 25);
    const response = await api(a.slice(0, 8), equip);
    assert.equal(response.status, 200);
    const earned = await (
      await api(a.slice(0, 8), { op: "view", race: first.race.id })
    ).json();
    assert.equal(earned.result.gold, rules.gold);
    const kart = { model: "Agila", paint };
    const host = new Client(endpoint, { headers });
    const spectator = new Client(endpoint);
    const room = await host.create("private", { account: true, kart });
    room.onMessage("*", () => {});
    try {
      await assert.rejects(
        spectator.joinById(room.roomId, {
          nickname: "Fake",
          kart: { ...kart, paint: equip.paints.Agila },
        }),
      );
      const peer = await spectator.joinById(room.roomId, {
        nickname: "Guest",
        kart,
      });
      try {
        let lobby: Lobby | undefined;
        peer.onMessage("lobby", (s: Lobby) => {
          lobby = s;
        });
        peer.onMessage("*", () => {});
        peer.send("command", { type: "sync" });
        for (let i = 0; i < 100 && !lobby; i++) await delay(25);
        assert.deepEqual(lobby?.players[0].kart.paint, equip.paints.Agila);
        assert.deepEqual(lobby?.players[1].kart.paint, paint);
        room.send("command", {
          type: "kart",
          kart: { ...kart, model: "Alon" },
        });
        for (let i = 0; i < 100 && lobby?.players[0].kart.model !== "Alon"; i++)
          await delay(25);
        assert.equal(lobby?.players[0].kart.model, "Alon");
        assert.deepEqual(lobby?.players[0].kart.paint, paint);
      } finally {
        await peer.leave();
      }
    } finally {
      await room.leave();
    }
    assert.ok("error" in (await economy(a, equip)));
    assert.ok("error" in (await economy(b, equip)));
    for (const id of [a, b])
      assert.deepEqual(
        (await resolveKart(id, { model: "Agila", paint })).paint,
        id === a ? equip.paints.Agila : paint,
      );
    await Promise.all(Array.from({ length: 6 }, () => persist(race())));
    assert.equal((await view()).xp, 5 * rules.xp);
    assert.ok(
      !(
        "error" in
        (await economy(a, { ...buy, item: "mango", request: randomUUID() }))
      ),
    );
    await pool.query("INSERT INTO staff_roles VALUES($1,'admin')", [d]);
    assert.ok(
      "error" in (await economy(d, { op: "rules", ...rules, gold: -1 })),
    );
    assert.ok("rules" in (await economy(d, { op: "manage" })));
    assert.ok("rules" in (await economy(d, { op: "rules", ...rules })));
    assert.ok("error" in (await economy(d, { op: "rules", ...rules })));
    assert.equal(
      (await pool.query("SELECT action FROM staff_events WHERE actor=$1", [d]))
        .rows[0].action,
      "economy.rules",
    );
  },
);
