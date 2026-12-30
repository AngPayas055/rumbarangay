import { pool } from "./database";
import { z } from "zod";
import { rooms, presence, onlineIds, budget } from "./social";
const query = z
  .object({
    op: z.enum(["dashboard", "suspend", "ban", "restore", "close"]),
    name: z
      .string()
      .regex(/^[A-Za-z0-9_]{3,20}$/)
      .optional(),
    report: z.string().uuid().optional(),
  })
  .strict();
export async function role(id: string) {
  return (
    (await pool.query("SELECT role FROM staff_roles WHERE player_id=$1", [id]))
      .rows[0]?.role ?? null
  );
}
export async function administer(id: string, raw: unknown) {
  const parsed = query.safeParse(raw),
    deny = { error: "Access denied." };
  if (!parsed.success || !budget(id, "admin", 30)) return deny;
  const { op, name, report } = parsed.data;
  const c = await pool.connect();
  let committed = false;
  try {
    await c.query("BEGIN");
    const staff = (
      await c.query("SELECT role FROM staff_roles WHERE player_id=$1", [id])
    ).rows[0]?.role;
    if (!staff || ((op === "ban" || op === "restore") && staff !== "admin"))
      return deny;
    if (op === "dashboard") {
      const players = await c.query(
        "SELECT id,username,verified,CASE WHEN r.player_id IS NULL OR expires<=now() THEN 'Active' WHEN expires IS NULL THEN 'Banned' ELSE 'Suspended' END status FROM players LEFT JOIN restrictions r ON player_id=id WHERE ($1::text IS NULL OR starts_with(lower(username),lower($1))) ORDER BY username LIMIT 40",
        [name ?? null],
      );
      const online = await c.query(
        "SELECT username FROM players WHERE id=ANY($1::uuid[]) ORDER BY username LIMIT 100",
        [onlineIds()],
      );
      const reports = await c.query(
        "SELECT r.id,username,reason,created FROM player_reports r JOIN players p ON p.id=r.target WHERE NOT closed ORDER BY created DESC LIMIT 50",
      );
      const audit = await c.query(
        "SELECT a.username actor,t.username target,action,created FROM staff_events e LEFT JOIN players a ON a.id=e.actor LEFT JOIN players t ON t.id=e.target ORDER BY e.id DESC LIMIT 50",
      );
      const stats = await c.query(
        "SELECT (SELECT count(*) FROM players) players,(SELECT count(*) FROM races) races,(SELECT count(*) FROM race_results WHERE status='finished') finishes,(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()) connections",
      );
      return {
        staff,
        players: players.rows.map((p) => ({
          name: p.username,
          status: p.status,
          verified: p.verified,
          presence: presence(p.id),
        })),
        online: online.rows.map((p) => p.username),
        rooms: [...rooms.values()].map((r) => ({
          track: r.track,
          count: r.count,
          racing: r.racing,
          public: r.public,
        })),
        reports: reports.rows,
        audit: audit.rows,
        health: {
          ...stats.rows[0],
          uptime: Math.floor(process.uptime()),
          memoryMB: Math.round(process.memoryUsage().rss / 1048576),
        },
      };
    }
    let target: string;
    if (op === "close") {
      const r = await c.query(
        "UPDATE player_reports SET closed=true WHERE id=$1 AND NOT closed RETURNING target",
        [report],
      );
      if (!r.rowCount) return deny;
      target = r.rows[0].target;
    } else {
      const r = await c.query(
        "SELECT id FROM players WHERE lower(username)=lower($1) AND id<>$2 AND NOT EXISTS(SELECT FROM staff_roles WHERE player_id=players.id) FOR UPDATE",
        [name, id],
      );
      if (!r.rowCount) return deny;
      target = r.rows[0].id;
      if (op === "restore")
        await c.query("DELETE FROM restrictions WHERE player_id=$1", [target]);
      else {
        const result = await c.query(
          "INSERT INTO restrictions VALUES($1,CASE WHEN $2='ban' THEN NULL ELSE now()+interval '24 hours' END) ON CONFLICT(player_id) DO UPDATE SET expires=excluded.expires WHERE restrictions.expires IS NOT NULL",
          [target, op],
        );
        if (!result.rowCount) return deny;
        await c.query("DELETE FROM sessions WHERE player_id=$1", [target]);
      }
    }
    await c.query(
      "INSERT INTO staff_events(actor,target,action) VALUES($1,$2,$3)",
      [id, target, op],
    );
    await c.query("COMMIT");
    committed = true;
    return { ok: true };
  } finally {
    try {
      if (!committed) await c.query("ROLLBACK");
    } finally {
      c.release();
    }
  }
}
