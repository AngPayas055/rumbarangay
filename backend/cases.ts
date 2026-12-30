import type { PoolClient } from "pg";
export async function cases(
  c: PoolClient,
  filter: {
    report?: string;
    page?: number;
    term?: string;
    status?: string;
    category?: string;
  },
) {
  return (
    await c.query(
      `SELECT r.id,p.username,b.username reporter,r.reason,r.created,r.updated,r.status,r.description,m.username assigned,
 g.circuit,g.started_at,r.race_id,rr.position,rr.status outcome,
 CASE WHEN r.id=$5 THEN dm.body END evidence,
 CASE WHEN r.id=$5 THEN (SELECT json_agg(x) FROM (SELECT a.username,e.created,e.action,e.detail FROM staff_events e LEFT JOIN players a ON a.id=e.actor WHERE e.report_id=r.id OR (e.target=r.target AND e.action IN ('warn','ban','suspend','restore')) ORDER BY e.id DESC LIMIT 50)x) END history
 FROM player_reports r JOIN players p ON p.id=r.target JOIN players b ON b.id=r.reporter
 LEFT JOIN players m ON m.id=r.assigned LEFT JOIN races g ON g.id=r.race_id LEFT JOIN race_results rr ON rr.race_id=r.race_id AND rr.player_id=r.target
 LEFT JOIN direct_messages dm ON dm.id=r.message_id AND dm.recipient=r.reporter AND dm.sender=r.target
 WHERE ($1::text IS NULL OR r.status=$1) AND ($2::text IS NULL OR reason=$2)
 AND strpos(lower(concat_ws(' ',r.id,p.username,b.username,m.username,r.description)),lower($3))>0
 ORDER BY r.created DESC,r.id LIMIT 11 OFFSET $4`,
      [
        filter.status ?? null,
        filter.category ?? null,
        filter.term ?? "",
        (filter.page ?? 0) * 10,
        filter.report ?? null,
      ],
    )
  ).rows;
}
export async function updateCase(
  c: PoolClient,
  id: string,
  d: { op: string; report?: string; name?: string; detail?: string },
) {
  const r = (
    await c.query(
      "SELECT target,reporter FROM player_reports WHERE id=$1 AND NOT closed FOR UPDATE",
      [d.report],
    )
  ).rows[0];
  if (!r || r.target === id || !d.detail) return false;
  const status =
    d.op === "resolve"
      ? "Resolved"
      : d.op === "dismiss"
        ? "Dismissed"
        : "Investigating";
  if (d.op === "assign") {
    const person = (
      await c.query(
        "SELECT player_id FROM staff_roles JOIN players ON id=player_id WHERE username=$1 AND id<>$2",
        [d.name, r.target],
      )
    ).rows[0];
    if (!person) return false;
    await c.query("UPDATE player_reports SET assigned=$1 WHERE id=$2", [
      person.player_id,
      d.report,
    ]);
  }
  await c.query(
    "UPDATE player_reports SET status=$1,updated=now(),closed=$2 WHERE id=$3",
    [status, status !== "Investigating", d.report],
  );
  await c.query(
    "INSERT INTO staff_events(actor,target,action,report_id,detail) VALUES($1,$2,$3,$4,$5)",
    [
      id,
      r.target,
      d.op === "assign" ? "assign @" + d.name : d.op,
      d.report,
      d.detail,
    ],
  );
  return true;
}
