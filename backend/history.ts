import { drizzle } from "drizzle-orm/node-postgres";
import { award, type Rates } from "./economy";
import { rules } from "../game/gates";
import { randomUUID } from "node:crypto";
import {
  accessSync,
  constants,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { desc, eq, sql } from "drizzle-orm";
import { db, pool, enabled, races, results } from "./database";
import type { Lobby, RaceResult } from "../shared/lobby";
import type { Profile } from "../shared/profile";

export async function profile(player: {
  id: string;
  username: string;
  createdAt: Date;
}): Promise<Profile> {
  const data = await db.transaction(
    async (tx) => {
      const totals = await tx
        .select({
          circuit: races.circuit,
          total: sql<number>`count(*)::int`,
          completed: sql<number>`count(${results.position})::int`,
          victories: sql<number>`count(*) filter (where ${results.position}=1)::int`,
          podiums: sql<number>`count(*) filter (where ${results.position}<=3)::int`,
          best: sql<number | null>`min(${results.timeMs})`,
        })
        .from(results)
        .innerJoin(races, eq(results.raceId, races.id))
        .where(eq(results.playerId, player.id))
        .groupBy(races.circuit);
      const recent = await tx
        .select({
          raceId: races.id,
          circuit: races.circuit,
          startedAt: races.startedAt,
          competitors: races.competitors,
          status: results.status,
          position: results.position,
          timeMs: results.timeMs,
        })
        .from(results)
        .innerJoin(races, eq(results.raceId, races.id))
        .where(eq(results.playerId, player.id))
        .orderBy(desc(races.startedAt), desc(races.id))
        .limit(10);
      return { totals, recent };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
  const best: Profile["best"] = {};
  let total = 0,
    completed = 0,
    victories = 0,
    podiums = 0;
  for (const row of data.totals) {
    total += row.total;
    completed += row.completed;
    victories += row.victories;
    podiums += row.podiums;
    if (row.best !== null) best[row.circuit] = row.best;
  }
  return {
    username: player.username,
    createdAt: player.createdAt.toISOString(),
    total,
    completed,
    victories,
    losses: completed - victories,
    podiums,
    dnf: total - completed,
    // Every recorded start counts, including a timeout or disconnect.
    winPercent: total ? Math.round((1000 * victories) / total) / 10 : 0,
    best,
    recent: data.recent.map((r) => ({
      ...r,
      startedAt: r.startedAt.toISOString(),
    })),
  };
}

type RecordBatch = {
  reward?: Rates;
  race: Omit<typeof races.$inferInsert, "startedAt"> & { startedAt: string };
  rows: (typeof results.$inferInsert)[];
};

// Freeze membership at the shared start. A departure removes the lobby seat,
// but the disconnected driver's result must still refer to the same account.
export function startRecording(
  lobby: Lobby,
  members: ReadonlyMap<string, { playerId: string }>,
  reward?: Rates,
) {
  if (!members.size) return;
  const ids = new Map(
    [...members].map(([seat, member]) => [seat, member.playerId]),
  );
  const green = performance.now() + rules.countdownMs;
  const race = {
    id: randomUUID(),
    circuit: lobby.circuit,
    competitors: lobby.players.length,
    startedAt: new Date().toISOString(),
  };
  return Object.assign(
    (standings: RaceResult[]) => {
      const rows: RecordBatch["rows"] = [];
      for (const row of standings) {
        const playerId = ids.get(row.id);
        if (!playerId) continue;
        const key = { raceId: race.id, playerId };
        rows.push(
          "position" in row
            ? {
                ...key,
                position: row.position,
                timeMs: row.timeMs,
                status: "finished",
              }
            : {
                ...key,
                status: row.dnf === "Disconnected" ? "disconnected" : "timeout",
              },
        );
      }
      enqueue({
        reward,
        race: {
          ...race,
          durationMs: Math.max(0, Math.round(performance.now() - green)),
        },
        rows,
      });
    },
    { raceId: race.id },
  );
}

export async function persist({ race, rows, reward }: RecordBatch) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const tx = drizzle(c);
    const inserted = await tx
      .insert(races)
      .values({ ...race, startedAt: new Date(race.startedAt) })
      .onConflictDoNothing({ target: races.id })
      .returning({ id: races.id });
    if (inserted.length) {
      await tx.insert(results).values(rows);
      if (reward) await award(c, race.id, reward);
    }
    await c.query("COMMIT");
  } catch (err) {
    await c.query("ROLLBACK");
    throw err;
  } finally {
    c.release();
  }
}

const directory = process.env.RESULT_OUTBOX || ".race-outbox";
let draining = false,
  directWrites = 0;
export function queueClear() {
  if (!enabled) return true;
  try {
    accessSync(directory, constants.W_OK);
    return (
      !draining &&
      !directWrites &&
      readdirSync(directory).every(
        (f) => !f.endsWith(".json") && !f.endsWith(".tmp"),
      )
    );
  } catch {
    return false;
  }
}
export async function drain() {
  if (draining || !enabled) return;
  draining = true;
  try {
    for (const file of readdirSync(directory).filter((f) =>
      f.endsWith(".json"),
    )) {
      const path = join(directory, file);
      const batch: RecordBatch = JSON.parse(readFileSync(path, "utf8"));
      await persist(batch);
      unlinkSync(path);
    }
  } catch {
    console.error("Result queue pending. Check PostgreSQL and outbox storage.");
  } finally {
    draining = false;
  }
}
export function startOutbox() {
  if (!enabled) return;
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  void drain();
  setInterval(drain, 10000).unref();
}
function enqueue(batch: RecordBatch) {
  const path = join(directory, batch.race.id);
  try {
    writeFileSync(path + ".tmp", JSON.stringify(batch), {
      mode: 0o600,
      flush: true,
    });
    renameSync(path + ".tmp", path + ".json");
    void drain();
  } catch {
    console.error(
      "Result spool unavailable, attempting direct write",
      batch.race.id,
    );
    directWrites++;
    void persist(batch)
      .then(() => {
        directWrites--;
      })
      .catch(() => console.error("FAILED to store race", batch.race.id));
  }
}
