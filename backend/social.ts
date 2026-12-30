import { message } from "./messages";
import { pool } from "./database";
import { z } from "zod";

import type { ServerResponse } from "node:http";
type RoomView = {
  live?: () => {
    guests: number;
    latencies: string[];
    hz: number | null;
    state: string;
    drivers: string[];
    finished: number;
  };
  code: string;
  track: string;
  full: boolean;
  racing: boolean;
  count: number;
  members: string[];
  public: boolean;
};
export const rooms = new Map<string, RoomView>();
export function onlineIds() {
  return Array.from(
    new Set([...seen.keys(), ...[...rooms.values()].flatMap((r) => r.members)]),
  );
}
const seen = new Map<string, number>();
const invites = new Map<
  string,
  { room: RoomView; from: string; until: number }
>();
const listeners = new Map<string, Set<() => void>>();
export function notify(...ids: string[]) {
  for (const id of ids) for (const wake of listeners.get(id) ?? []) wake();
}
export function watch(id: string, res: ServerResponse) {
  const group = listeners.get(id) ?? new Set();
  if (group.size >= 4) {
    res.statusCode = 429;
    res.end("{}");
    return;
  }
  listeners.set(id, group);
  const wake = () => {
    clearTimeout(timer);
    group.delete(wake);
    if (!group.size) listeners.delete(id);
    if (!res.destroyed) res.end("{}");
  };
  const timer = setTimeout(wake, 8500);
  group.add(wake);
  res.once("close", wake);
}
const limits = new Map<string, number>();
export function budget(id: string, key: string, max: number) {
  const k = id + key,
    n = (limits.get(k) ?? 0) + 1;
  limits.set(k, n);
  return n <= max;
}
setInterval(() => limits.clear(), 60000).unref();
setInterval(() => {
  for (const [id, at] of seen) if (at < Date.now() - 25000) seen.delete(id);
  for (const [id, i] of invites) if (i.until < Date.now()) invites.delete(id);
}, 5000).unref();
export function roomOf(id: string) {
  return [...rooms.values()].find((r) => r.members.includes(id));
}
export function updateRoom(view: RoomView) {
  const old = rooms.get(view.code);
  if (old && JSON.stringify(view) === JSON.stringify(old)) return;
  if (view.count) rooms.set(view.code, view);
  else rooms.delete(view.code);
  for (const [key, i] of invites)
    if (
      i.room.code === view.code &&
      (view.racing || !view.members.includes(i.from))
    )
      invites.delete(key);
}
export function presence(id: string) {
  const r = roomOf(id);
  return r
    ? r.racing
      ? "Racing"
      : "Lobby"
    : seen.has(id)
      ? "Online"
      : "Offline";
}
const name = z.string().regex(/^[A-Za-z0-9_]{3,20}$/);
const input = z
  .object({
    op: z.enum([
      "list",
      "search",
      "request",
      "accept",
      "reject",
      "remove",
      "invite",
      "join",
      "block",
      "unblock",
      "report",
      "send",
      "chat",
    ]),
    name: name.optional(),
    body: z.string().optional(),
    message: z.string().optional(),
    before: z.string().optional(),
    description: z.string().optional(),
    race: z.boolean().optional(),
    reason: z.string().optional(),
  })
  .strict();
export const unavailable = () => ({
  error: "Action unavailable. Refresh your friends list.",
});
export async function social(id: string, raw: unknown) {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return unavailable();
  const { op, name } = parsed.data;
  // Short visits can fall entirely between periodic concurrency samples.
  const firstVisit = !seen.has(id);
  seen.set(id, Date.now());
  if (firstVisit)
    void pool.query("INSERT INTO driver_activity VALUES ((now() at time zone 'Asia/Manila')::date, $1) ON CONFLICT DO NOTHING", [id])
      .catch(() => console.error("Activity sample unavailable"));
  if (
    op !== "chat" &&
    !budget(id, op === "list" ? "list" : "actions", op === "list" ? 100 : 30)
  )
    return { error: "Please slow down." };
  if (op === "list") {
    const { rows } = await pool.query(
      "SELECT p.username,p.id,(SELECT count(*)::int FROM direct_messages WHERE recipient=$1 AND sender=p.id AND NOT seen) unread,f.accepted,f.sender=$1 outgoing FROM friendships f JOIN players p ON p.id=CASE WHEN sender=$1 THEN recipient ELSE sender END WHERE $1 IN (sender,recipient) ORDER BY p.username",
      [id],
    );
    return {
      blocked: (
        await pool.query(
          "SELECT username FROM players JOIN blocked_players ON target=players.id WHERE actor=$1",
          [id],
        )
      ).rows.map((r) => r.username),
      canInvite: !!roomOf(id) && !roomOf(id)?.racing,
      friends: rows.map((r) => {
        const invite = invites.get(id + r.id);
        return {
          name: r.username,
          status: r.accepted
            ? presence(r.id)
            : r.outgoing
              ? "Sent"
              : "Incoming",
          friend: r.accepted,
          unread: r.unread,
          invited: r.accepted && !!invite && invite.until > Date.now(),
        };
      }),
    };
  }
  if (!name) return unavailable();
  if (op === "search") {
    const { rows } = await pool.query(
      "SELECT username FROM players WHERE verified AND id<>$1 AND NOT EXISTS(SELECT FROM blocked_players WHERE $1 IN(actor,target) AND players.id IN(actor,target)) AND starts_with(lower(username),lower($2)) ORDER BY lower(username) LIMIT 10",
      [id, name],
    );
    return { matches: rows.map((r) => r.username) };
  }
  const {
    rows: [target],
  } = await pool.query(
    "SELECT id FROM players WHERE verified AND id<>$1 AND lower(username)=lower($2)",
    [id, name],
  );
  if (!target) return unavailable();
  const other: string = target.id,
    pair = [id, other];
  if (["block", "unblock", "report", "chat", "send"].includes(op)) {
    if (!budget(id, op, op === "report" ? 5 : op === "send" ? 20 : 90))
      return unavailable();
    const result = await message(pair, raw);
    if ("ok" in result && op !== "report") {
      notify(...pair);
      if (op === "block") {
        invites.delete(id + other);
        invites.delete(other + id);
      }
    }
    return result;
  }
  if (op === "join" || op === "invite") {
    const { rowCount } = await pool.query(
      "SELECT 1 FROM friendships WHERE accepted AND $1 IN(sender,recipient) AND $2 IN(sender,recipient)",
      pair,
    );
    if (!rowCount) return unavailable();
    const from = op === "join" ? other : id,
      room = roomOf(from);
    if (!room || room.racing || room.full) return unavailable();
    if (op === "join") {
      const invite = invites.get(id + other);
      if (
        !invite ||
        invite.until < Date.now() ||
        invite.room.code !== room.code
      )
        return unavailable();
      invites.delete(id + other);
      return { code: room.code };
    }
    if (!budget(id, "invites", 8)) return unavailable();
    invites.set(other + id, { room, from: id, until: Date.now() + 60000 });
  } else {
    const sql =
      op === "request"
        ? "INSERT INTO friendships(sender,recipient) SELECT $1,$2 WHERE NOT EXISTS(SELECT FROM blocked_players WHERE $1 IN(actor,target) AND $2 IN(actor,target)) ON CONFLICT DO NOTHING"
        : op === "accept"
          ? "UPDATE friendships SET accepted=true WHERE sender=$2 AND recipient=$1 AND NOT accepted"
          : op === "reject"
            ? "DELETE FROM friendships WHERE sender=$2 AND recipient=$1 AND NOT accepted"
            : "DELETE FROM friendships WHERE $1 IN(sender,recipient) AND $2 IN(sender,recipient) AND (accepted OR sender=$1)";
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
        [...pair].sort().join(":"),
      ]);
      const r = await c.query(sql, pair);
      await c.query("COMMIT");
      if (!r.rowCount) return unavailable();
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    invites.delete(id + other);
    invites.delete(other + id);
  }
  notify(...pair);
  return { ok: true };
}
