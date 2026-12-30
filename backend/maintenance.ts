import type { PoolClient } from "pg";
import { statfs } from "node:fs/promises";
import { enabled, pool } from "./database";
import { queueClear } from "./history";

export const running = new Set<string>();
export type WindowRow = {
  starts: Date;
  estimate: Date;
  publish_at: Date;
  drain: number;
  message: string;
};
export function phase(
  w: WindowRow | undefined,
  now: number,
  active: number,
  clear: boolean,
) {
  if (!w) return "Open";
  if (now < w.starts.getTime() - w.drain * 60000) return "Scheduled";
  if (now < w.starts.getTime() || active || !clear) return "Draining";
  return "Maintenance";
}
export async function readWindow(db: Pick<PoolClient, "query"> = pool) {
  const w = (await db.query<WindowRow>("select * from maintenance_window"))
    .rows[0];
  return {
    begun: !!w && Date.now() >= +w.starts,
    window: w ?? null,
    phase: phase(w, Date.now(), running.size, !w || queueClear()),
    active: running.size,
  };
}
export async function admit(countdown = 0) {
  if (!enabled) return true;
  try {
    const { window: w } = await readWindow();
    return !w || Date.now() + countdown < w.starts.getTime() - w.drain * 60000;
  } catch {
    return false;
  }
}
export type Schedule = {
  op: string;
  body?: string;
  publishAt?: string;
  starts?: string;
  end?: string;
  drain?: number;
};
export async function schedule(c: PoolClient, d: Schedule) {
  const { window: w } = await readWindow(c);
  const now = Date.now(),
    begun = w && now >= +w.starts;
  if (d.op === "cancel" || d.op === "reopen") {
    if (!w || Boolean(begun) !== (d.op === "reopen")) return false;
    if (begun) {
      const disk = await statfs(process.cwd());
      if (!disk.bavail || running.size || !queueClear()) return false;
      await c.query("SELECT 1 FROM race_results LIMIT 1");
    }
    await c.query("DELETE FROM maintenance_window");
    return true;
  }
  const end = Date.parse(d.end ?? "");
  if (!(end > now)) return false;
  if (d.op === "extend") {
    if (!w || end <= +w.estimate) return false;
    await c.query("UPDATE maintenance_window SET estimate=$1", [new Date(end)]);
    return true;
  }
  if (begun || !d.body) return false;
  const emergency = d.op === "emergency",
    start = emergency ? now : Date.parse(d.starts ?? ""),
    publish = emergency ? now : Date.parse(d.publishAt ?? "");
  if (!(start >= now && end > start && publish <= start)) return false;
  await c.query(
    `INSERT INTO maintenance_window(message,publish_at,starts,estimate,drain) VALUES($1,$2,$3,$4,$5) ON CONFLICT(singleton) DO UPDATE SET message=excluded.message,publish_at=excluded.publish_at,starts=excluded.starts,estimate=excluded.estimate,drain=excluded.drain`,
    [
      d.body,
      new Date(publish),
      new Date(start),
      new Date(end),
      emergency ? 0 : (d.drain ?? 30),
    ],
  );
  return true;
}
