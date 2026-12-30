import { cases, updateCase } from "./cases";
import { telemetry, analytics } from "./telemetry";
import { readWindow, schedule } from "./maintenance";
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
  "SELECT kind,body,expires FROM race_notices WHERE publish_at<=now() AND expires>now() ORDER BY kind DESC";
export async function notices() {
  const list = (await pool.query(noticeQuery)).rows;
  const { window: w, phase } = await readWindow();
  if (w && (Date.now() >= +w.publish_at || phase !== "Scheduled"))
    list.unshift({
      kind: phase,
      body: w.message,
      starts: w.starts,
      estimate: w.estimate,
      drain: w.drain,
    });
  return list;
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
      "assign",
      "note",
      "investigate",
      "resolve",
      "dismiss",
      "warn",
      "schedule",
      "extend",
      "cancel",
      "emergency",
      "reopen",
      "grant",
      "remove",
      "publish",
      "withdraw",
    ]),
    kind: z.literal("announcement").optional(),
    detail: z.string().trim().min(3).max(500).optional(),
    page: z.number().int().min(0).max(10000).optional(),
    term: z.string().trim().max(80).optional(),
    category: z.enum(["Spam", "Cheating", "Abuse", "Harassment"]).optional(),
    status: z
      .enum(["Pending", "Investigating", "Resolved", "Dismissed"])
      .optional(),
    publishAt: z.string().datetime().optional(),
    starts: z.string().datetime().optional(),
    end: z.string().datetime().optional(),
    drain: z.number().int().min(0).max(1440).optional(),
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
      (![
        "dashboard",
        "warn",
        "suspend",
        "assign",
        "note",
        "investigate",
        "resolve",
        "dismiss",
      ].includes(op) &&
        staff !== "admin")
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
      const reports = await cases(c, parsed.data);
      const audit = await c.query(
        "SELECT a.username actor,t.username target,action,created,detail,report_id FROM staff_events e LEFT JOIN players a ON a.id=e.actor LEFT JOIN players t ON t.id=e.target ORDER BY e.id DESC LIMIT 50",
      );
      const roster = await c.query(
        "SELECT username,role FROM players JOIN staff_roles ON player_id=id ORDER BY role,username",
      );
      const history =
        await c.query(`WITH days AS (SELECT (now() at time zone 'Asia/Manila')::date-i AS day FROM generate_series(0,13) i)
SELECT to_char(day,'MM/DD') AS "day",(SELECT count(*) FROM players WHERE (created_at at time zone 'Asia/Manila')::date=day) registrations,count(DISTINCT race_id)::int races FROM days
LEFT JOIN races ON (started_at at time zone 'Asia/Manila')::date=day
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
        notices: (
          await c.query("SELECT * FROM race_notices WHERE expires>now()")
        ).rows,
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
        reports: reports.slice(0, 10),
        more: reports.length > 10,
        maintenance: await readWindow(c),
        metrics: telemetry(),
        analytics: (await c.query(analytics)).rows[0],
        tracks: (
          await c.query(
            "SELECT circuit,count(*) races FROM races GROUP BY circuit ORDER BY races DESC",
          )
        ).rows,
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
    const d = parsed.data;
    let detail = d.detail;
    if (["assign", "note", "investigate", "resolve", "dismiss"].includes(op)) {
      if (!(await updateCase(c, id, d))) return deny;
      await c.query("COMMIT");
      committed = true;
      return { ok: true };
    }
    if (["schedule", "cancel", "extend", "reopen", "emergency"].includes(op)) {
      if (!(await schedule(c, d))) return deny;
      target = null;
      action = "maintenance " + op;
      detail = JSON.stringify(d);
    } else if (op === "publish" || op === "withdraw") {
      detail = JSON.stringify(d);
      if (!kind) return deny;
      if (op === "publish") {
        if (!body || !d.end) return deny;
        const begin = d.publishAt ? Date.parse(d.publishAt) : Date.now();
        if (Date.parse(d.end) <= Math.max(Date.now(), begin)) return deny;
        await c.query(
          "INSERT INTO race_notices(kind,body,publish_at,expires) VALUES($1,$2,$3,$4) ON CONFLICT(kind) DO UPDATE SET body=excluded.body,publish_at=excluded.publish_at,expires=excluded.expires",
          [kind, body, new Date(begin), d.end],
        );
      } else if (
        !(await c.query("DELETE FROM race_notices WHERE kind=$1", [kind]))
          .rowCount
      )
        return deny;
      target = null;
      action += " " + kind;
    } else {
      if (!detail) return deny;
      const r = await c.query(
        "SELECT id FROM players WHERE lower(username)=lower($1) AND id<>$2 AND NOT EXISTS(SELECT FROM staff_roles WHERE player_id=players.id) FOR UPDATE",
        [name, id],
      );
      if (!r.rowCount) return deny;
      target = r.rows[0].id;
      if (
        report &&
        !(
          await c.query(
            "SELECT 1 FROM player_reports WHERE id=$1 AND target=$2 AND NOT closed",
            [report, target],
          )
        ).rowCount
      )
        return deny;
      if (op === "restore")
        await c.query("DELETE FROM restrictions WHERE player_id=$1", [target]);
      else if (op !== "warn") {
        const result = await c.query(
          "INSERT INTO restrictions VALUES($1,CASE WHEN $2='ban' THEN NULL ELSE now()+interval '24 hours' END) ON CONFLICT(player_id) DO UPDATE SET expires=excluded.expires WHERE restrictions.expires IS NOT NULL",
          [target, op],
        );
        if (!result.rowCount) return deny;
        await c.query("DELETE FROM sessions WHERE player_id=$1", [target]);
      }
    }
    await c.query(
      "INSERT INTO staff_events(actor,target,action,detail,report_id) VALUES($1,$2,$3,$4,$5)",
      [id, target, action, detail, report],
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
