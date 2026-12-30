import { statfs } from "node:fs/promises";
let last = process.cpuUsage(),
  start = performance.now(),
  cpu: number | null = null;
async function monitor() {
  const now = performance.now(),
    elapsed = now - start;
  if (elapsed >= 1000) {
    const value = process.cpuUsage();
    cpu = Math.round(
      (value.user - last.user + value.system - last.system) / (elapsed * 10),
    );
    last = value;
    start = now;
  }
  const disk = await statfs(process.cwd()).catch(() => null);
  return {
    cpu,
    disk: disk?.blocks
      ? Math.round(100 * (1 - disk.bfree / disk.blocks))
      : null,
  };
}
const noticeQuery =
  "SELECT kind,body,expires FROM race_notices WHERE expires>now() ORDER BY kind DESC";
export async function notices() {
  return (await pool.query(noticeQuery)).rows;
}
import { pool } from "./database";
import { z } from "zod";
import { rooms, presence, onlineIds, budget } from "./social";
const query = z
  .object({
    op: z.enum([
      "dashboard",
      "suspend",
      "ban",
      "restore",
      "close",
      "grant",
      "remove",
      "publish",
      "withdraw",
    ]),
    kind: z.enum(["announcement", "maintenance"]).optional(),
    body: z.string().trim().min(1).max(180).optional(),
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
  const { op, name, report, kind, body } = parsed.data;
  const c = await pool.connect();
  let committed = false;
  try {
    await c.query("BEGIN");
    if (op !== "dashboard")
      await c.query("SELECT pg_advisory_xact_lock(571182)");
    const staff = (
      await c.query("SELECT role FROM staff_roles WHERE player_id=$1", [id])
    ).rows[0]?.role;
    if (
      !staff ||
      (!["dashboard", "suspend", "close"].includes(op) && staff !== "admin")
    )
      return deny;
    if (op === "dashboard") {
      const players = await c.query(
        "SELECT id,username,verified,created_at,expires,(SELECT role FROM staff_roles WHERE player_id=id) AS role,CASE WHEN r.player_id IS NULL OR expires<=now() THEN 'Active' WHEN expires IS NULL THEN 'Banned' ELSE 'Suspended' END status FROM players LEFT JOIN restrictions r ON player_id=id WHERE ($1::text IS NULL OR starts_with(lower(username),lower($1))) ORDER BY length(username),username LIMIT 40",
        [name ?? null],
      );
      const online = await c.query(
        "SELECT username,count(*) OVER() AS total FROM players WHERE id=ANY($1::uuid[]) ORDER BY username LIMIT 100",
        [onlineIds()],
      );
      const reports = await c.query(
        "SELECT r.id,p.username,b.username reporter,reason,created FROM player_reports r JOIN players p ON p.id=r.target JOIN players b ON b.id=r.reporter WHERE NOT closed ORDER BY created DESC LIMIT 50",
      );
      const audit = await c.query(
        "SELECT a.username actor,t.username target,action,created FROM staff_events e LEFT JOIN players a ON a.id=e.actor LEFT JOIN players t ON t.id=e.target ORDER BY e.id DESC LIMIT 50",
      );
      const roster = await c.query(
        "SELECT username,role FROM players JOIN staff_roles ON player_id=id ORDER BY role,username",
      );
      const history =
        await c.query(`WITH days AS (SELECT (now() at time zone 'UTC')::date-i AS day FROM generate_series(0,13) i)
SELECT to_char(day,'MM/DD') AS "day",count(DISTINCT race_id)::int races FROM days
LEFT JOIN races ON (started_at at time zone 'UTC')::date=day
LEFT JOIN race_results ON race_id=races.id AND status='finished' GROUP BY day ORDER BY day`);
      const profile = name
        ? (
            await c.query(
              `SELECT count(*)::int starts,count(*) FILTER(WHERE position=1)::int wins,
count(*) FILTER(WHERE status='finished' AND position>1)::int losses,
count(*) FILTER(WHERE status<>'finished')::int dnf FROM race_results JOIN players ON players.id=player_id WHERE lower(username)=lower($1)`,
              [name],
            )
          ).rows[0]
        : null;
      const stats = await c.query(
        "SELECT (SELECT count(DISTINCT race_id) FROM race_results WHERE status='finished') completed,(SELECT count(*) FROM players) players,(SELECT count(*) FROM races) races,(SELECT count(*) FROM race_results WHERE status='finished') finishes,(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()) connections",
      );
      return {
        staff,
        roster: roster.rows,
        history: history.rows,
        profile,
        notices: (await c.query(noticeQuery)).rows,
        players: players.rows.map((p) => ({
          name: p.username,
          role: p.role,
          joined: p.created_at,
          expires: p.expires,
          status: p.status,
          verified: p.verified,
          presence: presence(p.id),
        })),
        online: online.rows.map((p) => p.username),
        rooms: [...rooms.values()].map((r) => ({
          track: r.track,
          live: r.live?.(),
          count: r.count,
          racing: r.racing,
          public: r.public,
        })),
        reports: reports.rows,
        audit: audit.rows,
        health: {
          ...stats.rows[0],
          ...(await monitor()),
          online: Number(online.rows[0]?.total ?? 0),
          uptime: Math.floor(process.uptime()),
          memoryMB: Math.round(process.memoryUsage().rss / 1048576),
        },
      };
    }
    if (op === "grant" || op === "remove") {
      const result = await c.query(
        "SELECT change_moderator($1,id,$3) ok FROM players WHERE lower(username)=lower($2) AND username=$2 FOR UPDATE",
        [id, name, op === "grant"],
      );
      if (!result.rows[0]?.ok) return deny;
      await c.query("COMMIT");
      committed = true;
      return { ok: true };
    }
    let target: string | null;
    let action: string = op;
    if (op === "publish" || op === "withdraw") {
      if (!kind) return deny;
      if (op === "publish") {
        if (!body) return deny;
        await c.query(
          "INSERT INTO race_notices VALUES($1,$2,now()+interval '24 hours') ON CONFLICT(kind) DO UPDATE SET body=excluded.body,expires=excluded.expires",
          [kind, body],
        );
      } else if (
        !(await c.query("DELETE FROM race_notices WHERE kind=$1", [kind]))
          .rowCount
      )
        return deny;
      target = null;
      action += " " + kind;
    } else if (op === "close") {
      const r = await c.query(
        "UPDATE player_reports SET closed=true WHERE id=$1 AND NOT closed RETURNING target",
        [report],
      );
      if (!r.rowCount) return deny;
      target = r.rows[0].target;
      action += " report " + report;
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
      [id, target, action],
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
