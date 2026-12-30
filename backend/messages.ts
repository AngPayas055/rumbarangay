import { pool } from "./database";
import { z } from "zod";
const action = z
  .object({
    op: z.enum(["block", "unblock", "report", "send", "chat"]),
    name: z.string(),
    body: z.string().trim().min(1).max(500).optional(),
    description: z.string().trim().max(500).optional(),
    race: z.boolean().optional(),
    reason: z.enum(["Spam", "Harassment", "Cheating", "Abuse"]).optional(),
    message: z
      .string()
      .regex(/^[1-9][0-9]{0,17}$/)
      .optional(),
    before: z
      .string()
      .regex(/^[1-9][0-9]{0,17}$/)
      .optional(),
  })
  .strict();
export async function message(pair: string[], raw: unknown) {
  const parsed = action.safeParse(raw);
  const denied = { error: "This conversation is unavailable." };
  if (!parsed.success) return denied;
  const { op, body, reason, message, before } = parsed.data;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      [...pair].sort().join(":"),
    ]);
    const run = async () => {
      if (op === "block") {
        await client.query(
          "INSERT INTO blocked_players VALUES($1,$2) ON CONFLICT DO NOTHING",
          pair,
        );
        await client.query(
          "DELETE FROM friendships WHERE $1 IN(sender,recipient) AND $2 IN(sender,recipient)",
          pair,
        );
        return { ok: true };
      }
      if (op === "unblock") {
        await client.query(
          "DELETE FROM blocked_players WHERE actor=$1 AND target=$2",
          pair,
        );
        return { ok: true };
      }
      if (op === "report") {
        if (!reason) return denied;
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtextextended($1,8))",
          [pair[0]],
        );
        if (
          (
            await client.query(
              "SELECT count(*)>=10 limited FROM player_reports WHERE reporter=$1 AND created>now()-interval '1 hour'",
              [pair[0]],
            )
          ).rows[0].limited
        )
          return denied;
        const race = parsed.data.race
          ? (
              await client.query(
                "SELECT r.id FROM races r JOIN race_results a ON a.race_id=r.id JOIN race_results b ON b.race_id=r.id WHERE a.player_id=$1 AND b.player_id=$2 ORDER BY started_at DESC LIMIT 1",
                pair,
              )
            ).rows[0]?.id
          : null;
        if (parsed.data.race && !race)
          return { error: "No shared race found." };
        if (
          (
            await client.query(
              "SELECT 1 FROM player_reports WHERE reporter=$1 AND target=$2 AND message_id IS NOT DISTINCT FROM $3::bigint AND race_id IS NOT DISTINCT FROM $4::uuid AND (NOT closed OR created>now()-interval '1 day') LIMIT 1",
              [...pair, message ?? null, race],
            )
          ).rowCount
        )
          return { error: "Already reported." };
        const r = await client.query(
          "INSERT INTO player_reports(reporter,target,message_id,reason,description,race_id) SELECT $1,$2,$3,$4,$5,$6 WHERE $3::bigint IS NULL OR EXISTS(SELECT FROM direct_messages WHERE id=$3 AND recipient=$1 AND sender=$2) ON CONFLICT DO NOTHING",
          [
            ...pair,
            message ?? null,
            reason,
            parsed.data.description ?? "",
            race,
          ],
        );
        return r.rowCount ? { ok: true } : denied;
      }
      if (
        !(
          await client.query(
            "SELECT FROM friendships WHERE accepted AND $1 IN(sender,recipient) AND $2 IN(sender,recipient) AND NOT EXISTS(SELECT FROM blocked_players WHERE $1 IN(actor,target) AND $2 IN(actor,target)) FOR SHARE",
            pair,
          )
        ).rowCount
      )
        return denied;
      if (op === "send") {
        if (!body || body.includes("\0")) return denied;
        const n = await client.query(
          "INSERT INTO direct_messages(sender,recipient,body) SELECT $1,$2,$3 WHERE NOT EXISTS(SELECT FROM direct_messages WHERE sender=$1 AND recipient=$2 AND sent>now()-interval '1 second') AND NOT EXISTS(SELECT FROM direct_messages WHERE sender=$1 AND recipient=$2 AND body=$3 AND sent>now()-interval '30 seconds')",
          [...pair, body],
        );
        return n.rowCount
          ? { ok: true }
          : { error: "Please slow down or change your message." };
      }
      const { rows } = await client.query(
        "SELECT id,sender=$1 mine,body,sent FROM direct_messages WHERE least(sender,recipient)=least($1::uuid,$2::uuid) AND greatest(sender,recipient)=greatest($1::uuid,$2::uuid) AND ($3::bigint IS NULL OR id<$3) ORDER BY id DESC LIMIT 40",
        [...pair, before ?? null],
      );
      if (rows.length)
        await client.query(
          "UPDATE direct_messages SET seen=true WHERE recipient=$1 AND sender=$2 AND NOT seen AND id=ANY($3::bigint[])",
          [...pair, rows.map((m) => m.id)],
        );
      return { messages: rows.reverse() };
    };
    const response = await run();
    await client.query("COMMIT");
    return response;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
