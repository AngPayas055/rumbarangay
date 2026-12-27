import test from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, players, races, pool, sessions } from "./database";
import { persist, profile, startRecording } from "./history";
import { identify, validSeats } from "./accounts";
import type { Lobby } from "../shared/lobby";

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
      await pool.end();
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
    await db
      .insert(sessions)
      .values({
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
