import { readFile, statfs } from "node:fs/promises";
import { enabled, pool } from "./database";
import { onlineIds, rooms } from "./social";
import build from "./build-info.json";
const gib = (n: number) => Math.round(n / 10737418.24) / 100;
async function host() {
  const [mem, cpu] = await Promise.all([
    readFile("/proc/meminfo", "utf8"),
    readFile("/proc/stat", "utf8"),
  ]);
  const total = Number(mem.match(/MemTotal:\s+(\d+)/)?.[1]),
    free = Number(mem.match(/MemAvailable:\s+(\d+)/)?.[1]);
  const ticks = cpu.split("\n")[0].trim().split(/\s+/).slice(1, 9).map(Number);
  if (!total || !free || ticks.length < 8)
    throw Error("Host counters unavailable");
  return {
    total: ticks.reduce((a, b) => a + b),
    idle: ticks[3] + ticks[4],
    ram: gib((total - free) * 1024),
    available: gib(free * 1024),
    percent: Math.round((100 * (total - free)) / total),
  };
}
let previous: Awaited<ReturnType<typeof host>> | undefined;
const points: {
  at: number;
  cpu: number | null;
  ram: number | null;
  disk: number | null;
}[] = [];
let latest = {},
  busy = false;
async function sample() {
  if (busy) return;
  busy = true;
  try {
    const h = await host().catch(() => undefined),
      d = await statfs(process.cwd()).catch(() => undefined);
    const cpu =
      h && previous && h.total > previous.total
        ? Math.round(
            100 * (1 - (h.idle - previous.idle) / (h.total - previous.total)),
          )
        : null;
    previous = h;
    const disk = d?.blocks
      ? Math.round((100 * (d.blocks - d.bfree)) / d.blocks)
      : null;
    points.push({ at: Date.now(), cpu, ram: h?.percent ?? null, disk });
    if (points.length > 120) points.shift();
    latest = {
      cpu,
      ram: h?.ram,
      available: h?.available,
      used: d && gib((d.blocks - d.bfree) * d.bsize),
      space: d && gib(d.bavail * d.bsize),
    };
    const ids = onlineIds(),
      guests = [...rooms.values()].reduce(
        (a, r) => a + (r.live?.().guests ?? 0),
        0,
      );
    const day = "(now() at time zone 'Asia/Manila')::date";
    await pool.query(
      "INSERT INTO driver_activity SELECT " +
        day +
        ",unnest($1::uuid[]) ON CONFLICT DO NOTHING",
      [ids],
    );
    await pool.query(
      "INSERT INTO daily_traffic VALUES(" +
        day +
        ",$1,$2,$3) ON CONFLICT(day) DO UPDATE SET peak=greatest(daily_traffic.peak,excluded.peak),guest_peak=greatest(daily_traffic.guest_peak,excluded.guest_peak),member_peak=greatest(daily_traffic.member_peak,excluded.member_peak)",
      [ids.length + guests, guests, ids.length],
    );
  } catch {
    console.error("Traffic sample unavailable");
  } finally {
    busy = false;
  }
}
export function startSamples() {
  if (enabled) {
    void sample();
    setInterval(sample, 30000).unref();
  }
}
export function telemetry() {
  return { build: build.environment, commit: build.commit, points, latest };
}
export const analytics = `WITH localday AS (SELECT (now() at time zone 'Asia/Manila')::date today),
 activity AS (SELECT count(distinct player_id) filter(where day=today) daily,count(distinct player_id) filter(where day>=today-6) weekly,count(distinct player_id) monthly FROM driver_activity,localday WHERE day>=today-29),
 traffic AS (SELECT min(day)::text since,max(peak) peak,max(guest_peak) guests,max(member_peak) members FROM daily_traffic),
 results AS (SELECT count(*) entries, count(*) filter(where status='finished') finished,(SELECT round(avg(duration_ms)/1000) FROM races) average FROM race_results)
 SELECT * FROM activity,traffic,results`;
