import test from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import { hash } from "argon2";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, players, races, pool, sessions } from "./database";
import { persist, profile, startRecording } from "./history";
import { accountRequest, identify, validSeats } from "./accounts";
import type { Lobby } from "../shared/lobby";

test.after(() => pool.end());
test(
  "login discloses active restrictions only after password verification",
  { skip: process.env.ACCOUNT_TESTS !== "1" },
  async (t) => {
    const login = "pilot_" + randomUUID().slice(0, 8);
    const password = randomBytes(16).toString("hex");
    const [player] = await db
      .insert(players)
      .values({
        username: login,
        email: login + "@example.invalid",
        passwordHash: await hash(password),
        verified: true,
      })
      .returning();
    const server = createServer((req, res) => {
      void accountRequest(req, res, "127.0.0.1", () => undefined);
    });
    t.after(async () => {
      server.close();
      await db.delete(players).where(eq(players.id, player.id));
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const addr = server.address();
    assert.ok(addr && typeof addr !== "string");
    const origin = "http://127.0.0.1:" + addr.port;
    async function attempt(pass: string, status: number, error?: RegExp) {
      const res = await fetch(origin + "/account/login", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({ login, password: pass }),
      });
      assert.equal(res.status, status);
      assert.equal(res.headers.has("set-cookie"), status === 200);
      if (error) assert.match((await res.json()).error, error);
    }
    await pool.query("INSERT INTO restrictions(player_id) VALUES($1)", [
      player.id,
    ]);
    await attempt("wrong", 401, /Invalid login or password/);
    await attempt(password, 403, /banned/);
    await pool.query(
      "UPDATE restrictions SET expires=now()+interval '1 hour' WHERE player_id=$1",
      [player.id],
    );
    await attempt(password, 403, /temporarily suspended/);
    assert.equal(
      (await pool.query("SELECT FROM sessions WHERE player_id=$1", [player.id]))
        .rowCount,
      0,
    );
    await pool.query(
      "UPDATE restrictions SET expires=now()-interval '1 hour' WHERE player_id=$1",
      [player.id],
    );
    await attempt(password, 200);
  },
);

test(
  "private statistics, transactions, retry safety and expired sessions",
  { skip: process.env.ACCOUNT_TESTS !== "1" },
  async (t) => {
    const username = "runner_" + randomUUID().slice(0, 8);
    const [player] = await db
      .insert(players)
      .values({
        username,
        email: username + "@example.test",
        passwordHash: "unusable",
        verified: true,
      })
      .returning();
    const ids: string[] = [];
    t.after(async () => {
      for (const id of ids) await db.delete(races).where(eq(races.id, id));
      await db.delete(players).where(eq(players.id, player.id));
    });
    const empty = await profile(player);
    assert.deepEqual(
      [empty.total, empty.victories, empty.losses, empty.dnf, empty.winPercent],
      [0, 0, 0, 0, 0],
    );
    assert.deepEqual(empty.best, {});
    const raw = randomBytes(32).toString("base64url");
    const member = {
      playerId: player.id,
      username,
      digest: createHash("sha256").update(raw).digest("hex"),
    };
    const req = { headers: { cookie: "rum_local=" + raw } } as IncomingMessage;
    await db.insert(sessions).values({
      playerId: member.playerId,
      digest: member.digest,
      expiresAt: new Date(Date.now() + 60000),
    });
    assert.equal((await identify(req))?.playerId, player.id);
    await db
      .update(sessions)
      .set({ expiresAt: new Date(0) })
      .where(eq(sessions.digest, member.digest));
    assert.equal(await identify(req), undefined);
    assert.equal(await validSeats([member]), false);
    assert.equal(startRecording({} as Lobby, new Map()), undefined);
    const sample = (position: number | null, timeMs: number | null) => {
      const id = randomUUID();
      ids.push(id);
      return {
        race: {
          id,
          circuit: "juanico" as const,
          competitors: 4,
          startedAt: new Date().toISOString(),
        },
        rows: [
          {
            raceId: id,
            playerId: player.id,
            position,
            timeMs,
            status: position ? ("finished" as const) : ("timeout" as const),
          },
        ],
      };
    };
    const invalid = sample(1, -2);
    await assert.rejects(persist(invalid));
    assert.equal(
      (await db.select().from(races).where(eq(races.id, invalid.race.id)))
        .length,
      0,
    );
    const winner = sample(1, 319900);
    await Promise.all([persist(winner), persist(winner)]);
    await persist(sample(2, 312123));
    await persist(sample(4, 334456));
    const finishes = await profile(player);
    assert.deepEqual([finishes.losses, finishes.winPercent], [2, 33.3]);
    await persist(sample(null, null));
    const p = await profile(player);
    assert.equal(p.losses, 2);
    assert.equal(p.victories + p.losses + p.dnf, p.total);
    assert.deepEqual(
      [p.total, p.completed, p.victories, p.podiums, p.dnf, p.winPercent],
      [4, 3, 1, 2, 1, 25],
    );
    assert.deepEqual(p.best, { juanico: 312123 });
    assert.equal(p.recent.length, 4);
    assert.equal(JSON.stringify(p).includes(player.id), false);
    assert.equal(JSON.stringify(p).includes(player.email), false);
  },
);
