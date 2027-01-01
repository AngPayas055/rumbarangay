import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { pool } from "./database";
import { models, type Model, type Paint } from "../game/roster";

const color = z.string().regex(/^[a-f0-9]{6}$/i),
  key = z.string().regex(/^[a-z]{1,20}$/);
const slots = ["skin", "avatar", "wheels"] as const;
const finish = z.strictObject({
  body: color,
  accent: color,
  spoiler: color,
  skin: key.optional(),
  avatar: key.optional(),
  wheels: key.optional(),
});
const revision = z.number().int().nonnegative().max(2147483647);
const command = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("name"),
    displayName: z
      .string()
      .trim()
      .min(2)
      .max(20)
      .regex(/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u),
  }),
  z.strictObject({ op: z.literal("view"), race: z.uuid().optional() }),
  z.strictObject({
    op: z.literal("equip"),
    revision,
    selected: z.enum(models),
    paints: z.partialRecord(z.enum(models), finish),
  }),
  z.strictObject({
    op: z.literal("buy"),
    revision,
    item: key,
    request: z.uuid(),
  }),
  z.strictObject({ op: z.literal("manage") }),
  z.strictObject({
    op: z.literal("rules"),
    revision,
    xp: revision.max(1000),
    gold: revision.max(250),
  }),
  z.strictObject({
    op: z.literal("catalog"),
    revision,
    item: key,
    price: revision.max(100000),
    minimum: revision.min(1).max(100),
    available: z.boolean(),
  }),
]);
export type Rates = { xp: number; gold: number; revision: number };
export async function rates(): Promise<Rates> {
  return (
    await pool.query("SELECT xp,gold,revision FROM reward_rules WHERE id=1")
  ).rows[0];
}
export async function award(c: PoolClient, id: string, r: Rates) {
  const ids: string[] = (
    await c.query(
      `SELECT p.id FROM race_results f JOIN players p ON f.player_id=p.id JOIN races a ON f.race_id=a.id
 WHERE a.id=$1 AND p.verified AND f.status='finished' AND f.time_ms BETWEEN 30000 AND least(1800000,a.duration_ms+2000)
 ORDER BY p.id`,
      [id],
    )
  ).rows.map((x) => x.id);
  if (ids.length < 2 || (!r.xp && !r.gold)) return;
  const cohort = createHash("sha256").update(ids.join(",")).digest("hex");
  await c.query(
    "SELECT player_id FROM player_progress WHERE player_id=ANY($1::uuid[]) ORDER BY player_id FOR UPDATE",
    [ids],
  );
  if (
    (
      await c.query(
        "SELECT 1 FROM economy_events WHERE cohort=$1 AND player_id=$2 AND created>clock_timestamp()-interval '1 hour' LIMIT 1 OFFSET 4",
        [cohort, ids[0]],
      )
    ).rowCount
  )
    return;
  const paid = await c.query(
    `WITH changed AS (UPDATE player_progress SET xp=xp+$2,gold=gold+$3 WHERE player_id=ANY($1::uuid[]) RETURNING player_id,xp)
 INSERT INTO economy_events(player_id,race_id,xp,gold,total_xp,revision,cohort)
 SELECT player_id,$4,$2,$3,xp,$5,$6 FROM changed`,
    [ids, r.xp, r.gold, id, r.revision, cohort],
  );
  if (paid.rowCount !== ids.length) throw Error("Progress missing");
}

export async function resolveKart(
  id: string,
  kart: { model: Model; paint: Paint },
) {
  const row = (
    await pool.query(
      `SELECT g.paints->$2::text AS paint, ARRAY(SELECT item FROM player_items WHERE player_id=$1) AS owned FROM player_garage g WHERE player_id=$1`,
      [id, kart.model],
    )
  ).rows[0];
  const paint = finish.safeParse(row?.paint);
  const result: z.infer<typeof finish> = {
    body: kart.paint.body,
    accent: kart.paint.accent,
    spoiler: kart.paint.spoiler,
  };
  if (paint.success)
    for (const slot of slots)
      if (row.owned.includes(paint.data[slot])) result[slot] = paint.data[slot];
  return { model: kart.model, paint: result };
}

class Conflict extends Error {}
function requireRow(
  ok: unknown,
  message = "Garage changed. Refresh and try again.",
) {
  if (!ok) throw new Conflict(message);
}
export async function economy(id: string, data: unknown) {
  const input = command.safeParse(data);
  if (!input.success) return { error: "Invalid garage request." };
  const m = input.data,
    c = await pool.connect();
  try {
    await c.query("BEGIN");
    const result = await execute(c, id, m);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    if (e instanceof Conflict) return { error: e.message };
    throw e;
  } finally {
    c.release();
  }
}
async function execute(c: PoolClient, id: string, m: z.infer<typeof command>) {
  const query = (s: string, args: unknown[] = []) =>
    c.query(s, args).then((x) => x.rows);
  const one = async (s: string, args: unknown[] = []) =>
    (await query(s, args))[0];
  const catalog = "SELECT * FROM catalog_items ORDER BY minimum,price,id";
  if (m.op === "manage" || m.op === "catalog" || m.op === "rules") {
    await query("SELECT pg_advisory_xact_lock(571182)");
    requireRow(
      await one(
        "SELECT 1 FROM staff_roles WHERE player_id=$1 AND role='admin'",
        [id],
      ),
      "Access denied.",
    );
    if (m.op !== "manage") {
      const before =
        m.op === "rules"
          ? await one("SELECT * FROM reward_rules")
          : await one("SELECT * FROM catalog_items WHERE id=$1", [m.item]);
      const after =
        m.op === "rules"
          ? await one(
              "UPDATE reward_rules SET xp=$1,gold=$2,revision=revision+1 WHERE revision=$3 RETURNING *",
              [m.xp, m.gold, m.revision],
            )
          : await one(
              "UPDATE catalog_items SET price=$1,minimum=$2,available=$3,revision=revision+1 WHERE revision=$4 AND id=$5 RETURNING *",
              [m.price, m.minimum, m.available, m.revision, m.item],
            );
      requireRow(after);
      await query(
        "INSERT INTO staff_events(actor,action,detail) VALUES($1,$2,$3)",
        [id, "economy." + m.op, JSON.stringify({ before, after })],
      );
    }
    return {
      rules: await one("SELECT * FROM reward_rules"),
      catalog: await query(catalog),
      totals: await one(
        "SELECT coalesce(sum(gold) FILTER(WHERE race_id IS NOT NULL),0) earned,coalesce(-sum(gold) FILTER(WHERE item IS NOT NULL),0) spent,count(*) events FROM economy_events",
      ),
      recent: await query(
        "SELECT username,item,xp,gold,created FROM economy_events e JOIN players p ON p.id=e.player_id ORDER BY e.id DESC LIMIT 30",
      ),
    };
  }
  const progress = await one(
    "SELECT xp,gold FROM player_progress WHERE player_id=$1 FOR UPDATE",
    [id],
  );
  requireRow(progress);
  if (m.op === "name") {
    // Account preferences share one JSONB document. Only change this key.
    await query(
      "UPDATE players SET controls=jsonb_set(controls,'{displayName}',to_jsonb($2::text)) WHERE id=$1",
      [id, m.displayName],
    );
  }
  if (m.op === "buy") {
    const prior = await one(
      "SELECT item FROM economy_events WHERE player_id=$1 AND request=$2",
      [id, m.request],
    );
    if (prior) requireRow(prior.item === m.item);
    else {
      const item = await one(
        "SELECT * FROM catalog_items WHERE id=$1 AND revision=$2 AND available FOR SHARE",
        [m.item, m.revision],
      );
      requireRow(item);
      requireRow(
        1 + Math.floor(progress.xp / 500) >= item.minimum,
        "Level locked.",
      );
      requireRow(progress.gold >= item.price, "Insufficient gold.");
      requireRow(
        await one(
          "INSERT INTO player_items(player_id,item) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING item",
          [id, m.item],
        ),
        "Already owned.",
      );
      progress.gold -= item.price;
      await query("UPDATE player_progress SET gold=$2 WHERE player_id=$1", [
        id,
        progress.gold,
      ]);
      await query(
        "INSERT INTO economy_events(player_id,item,request,revision,xp,gold,total_xp) VALUES($1,$2,$3,$4,0,$5,$6)",
        [id, m.item, m.request, m.revision, -item.price, progress.xp],
      );
    }
  }
  const items = await query(
    "SELECT id,kind FROM player_items JOIN catalog_items ON item=id WHERE player_id=$1",
    [id],
  );
  if (m.op === "equip") {
    for (const p of Object.values(m.paints))
      if (p)
        for (const slot of slots)
          if (p[slot])
            requireRow(
              items.some((i) => i.id === p[slot] && i.kind === slot),
              "Item unavailable.",
            );
    requireRow(
      await one(
        "UPDATE player_garage SET selected=$2,paints=$3,revision=revision+1 WHERE player_id=$1 AND revision=$4 RETURNING revision",
        [id, m.selected, m.paints, m.revision],
      ),
    );
  }
  const race = m.op === "view" && m.race;
  return {
    ...progress,
    ...(await one(
      "SELECT selected,paints,revision, (SELECT controls->>'displayName' FROM players WHERE id=$1) AS \"displayName\" FROM player_garage WHERE player_id=$1",
      [id],
    )),
    owned: items.map((i) => i.id),
    catalog: await query(catalog),
    history: await query(
      "SELECT id,item,xp,gold,created FROM economy_events WHERE player_id=$1 ORDER BY id DESC LIMIT 50",
      [id],
    ),
    result: race
      ? await one(
          "SELECT e.id,e.gold,e.xp,e.total_xp FROM race_results f LEFT JOIN economy_events e USING(player_id,race_id) WHERE f.player_id=$1 AND f.race_id=$2",
          [id, race],
        )
      : undefined,
  };
}
