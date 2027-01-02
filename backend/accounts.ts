import { economy } from "./economy";
import { administer, role, notices } from "./admin";
import { social, watch } from "./social";
import { valid } from "../shared/controls";
import { randomBytes, createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { hash, verify, argon2id } from "argon2";
import { and, eq, gt, lt, inArray, sql } from "drizzle-orm";
import { createTransport } from "nodemailer";
import { z } from "zod";
import { db, enabled, players, sessions, tokens } from "./database";
import { profile } from "./history";

const secure = process.env.NODE_ENV === "production";
const cookie = secure ? "__Host-rum_session" : "rum_local";
const ttl = 14 * 86400;
const secret = () => randomBytes(32).toString("base64url");
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const derive = (password: string) =>
  hash(password, {
    type: argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
const address = z.string().trim().max(254).email().toLowerCase();
const password = z.string().min(12).max(128);
const token = z.string().regex(/^[\w-]{43}$/);
const credentials = { password, confirmation: password };
const registration = z
  .object({
    username: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_]{3,20}$/),
    email: address,
    ...credentials,
  })
  .strict();
const login = z
  .object({
    login: z.string().trim().min(1).max(254).toLowerCase(),
    password: z.string().min(1).max(128),
  })
  .strict();

export type Identity = { playerId: string; digest: string; username: string };
function sessionKey(req: IncomingMessage) {
  const value = req.headers.cookie
    ?.split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
  return token.safeParse(value).success ? digest(value!) : undefined;
}
function setCookie(res: ServerResponse, value: string) {
  res.setHeader(
    "Set-Cookie",
    cookie +
      "=" +
      value +
      "; HttpOnly; Path=/; SameSite=Strict; Max-Age=" +
      (value ? ttl : 0) +
      (secure ? "; Secure" : ""),
  );
}
async function current(req: IncomingMessage) {
  const key = sessionKey(req);
  if (!enabled || !key) return;
  const [row] = await db
    .select({
      id: players.id,
      username: players.username,
      createdAt: players.createdAt,
      digest: sessions.digest,
    })
    .from(sessions)
    .innerJoin(players, eq(players.id, sessions.playerId))
    .where(
      and(
        eq(sessions.digest, key),
        gt(sessions.expiresAt, sql`now()`),
        eq(players.verified, true),
      ),
    );
  return row;
}
export async function identify(
  req: IncomingMessage,
): Promise<Identity | undefined> {
  const player = await current(req);
  if (player)
    return {
      playerId: player.id,
      digest: player.digest,
      username: player.username,
    };
}
export async function validSeats(seats: Identity[]) {
  const rows = await db
    .select()
    .from(sessions)
    .where(
      and(
        inArray(
          sessions.digest,
          seats.map((s) => s.digest),
        ),
        gt(sessions.expiresAt, sql`now()`),
      ),
    );
  return seats.every((s) =>
    rows.some((r) => r.digest === s.digest && r.playerId === s.playerId),
  );
}

const limits = new Map<string, number>();
setInterval(() => limits.clear(), 60000).unref();
function allowed(key: string, max: number) {
  const n = (limits.get(key) ?? 0) + 1;
  limits.set(key, n);
  return n <= max;
}
let busy = 0;
async function sendLink(
  player: { id: string; email: string },
  purpose: "verify" | "reset",
  origin: string,
) {
  const key = secret();
  const values = {
    digest: digest(key),
    expiresAt: new Date(
      Date.now() + (purpose === "verify" ? 86400 : 1800) * 1000,
    ),
  };
  await db
    .insert(tokens)
    .values({ ...values, playerId: player.id, purpose })
    .onConflictDoUpdate({
      target: [tokens.playerId, tokens.purpose],
      set: values,
    });
  // Beta rooms remain on internal networks and never receive SES credentials.
  if (
    origin === "https://beta.rumbarangay.com" &&
    process.env.SMTP_URL === "smtp://beta-mail:1025"
  ) {
    const result = await fetch("http://beta-gate:8081/send", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: player.email, purpose, key }),
    });
    if (result.status !== 204) throw Error("Mail unavailable");
    return;
  }
  if (!process.env.SMTP_URL) throw Error("Mail unavailable");
  const subject =
    purpose === "verify"
      ? "Verify your Rumbarangay account"
      : "Reset your Rumbarangay password";
  await createTransport(process.env.SMTP_URL).sendMail({
    from: process.env.MAIL_FROM || "Rumbarangay <noreply@rumbarangay.test>",
    to: player.email,
    subject,
    text:
      subject +
      "\n\n" +
      origin +
      "/#" +
      purpose +
      "=" +
      key +
      "\n\nIf you did not request this, ignore this message.",
  });
}

export async function accountRequest(
  req: IncomingMessage,
  res: ServerResponse,
  ip: string,
  recovery: (
    identity: Identity,
  ) =>
    | { code: string; run: number; token: string; abandon: () => void }
    | undefined,
) {
  res.setHeader("Cache-Control", "private, no-store");
  function reply(status: number, body: unknown) {
    res.statusCode = status;
    res.end(JSON.stringify(body));
  }
  const fail = (code: number, error: string) => reply(code, { error });
  const action = req.url?.slice("/account/".length);
  if (!enabled) return reply(action === "me" ? 200 : 404, { enabled: false });
  const origin = req.headers.origin;
  // The HTTP server already checked this origin against FRONTEND_ORIGINS.
  if (
    !origin ||
    req.method !== "POST" ||
    req.headers["content-type"]?.split(";")[0] !== "application/json"
  )
    return fail(403, "Invalid request.");
  const limited = () => fail(429, "Too many attempts. Try again in a minute.");
  // Polling for a held seat must never exhaust the login/logout budget.
  if (
    !allowed(
      (action === "garage" ||
      action === "watch" ||
      action === "social" ||
      action === "notices" ||
      action === "admin"
        ? action + ":"
        : action === "recovery"
          ? "recovery:"
          : "ip:") + ip,
      60,
    )
  )
    return limited();
  if (busy >= 6) return fail(503, "Account service busy. Try again shortly.");
  busy++;
  try {
    let text = "";
    req.setEncoding("utf8");
    for await (const part of req) {
      text += part;
      if (text.length > 4096) return fail(413, "Request too large.");
    }
    const data: unknown = JSON.parse(text);
    if (action === "notices") {
      const items = await notices(),
        p = await current(req);
      if (p) {
        const { pool } = await import("./database");
        const warning = (
          await pool.query(
            "SELECT detail FROM staff_events WHERE action='warn' AND target=$1 AND created>now()-interval '24 hours' ORDER BY id DESC LIMIT 1",
            [p.id],
          )
        ).rows[0];
        if (warning) items.push({ kind: "Warning", body: warning.detail });
      }
      return reply(200, { notices: items });
    }
    if (action === "garage") {
      const p = await current(req);
      if (
        !p ||
        !data ||
        typeof data !== "object" ||
        !("username" in data) ||
        data.username !== p.username
      )
        return fail(403, "Sign in again.");
      const input: Record<string, unknown> = { ...data };
      delete input.username;
      const result = await economy(p.id, input);
      return "error" in result
        ? fail(409, String(result.error))
        : reply(200, result);
    }
    if (action === "admin") {
      const p = await current(req);
      if (!p) return fail(403, "Access denied.");
      const result = await administer(p.id, data);
      return "error" in result
        ? fail(403, "Access denied.")
        : reply(200, result);
    }
    if (action === "social" || action === "watch") {
      const p = await current(req);
      if (!p) return fail(401, "Sign in again.");
      if (action === "watch") return watch(p.id, res);
      return reply(200, {
        ...(await social(p.id, data)),
        staff: await role(p.id),
      });
    }
    if (action === "recovery") {
      const query = z
        .object({
          code: z.string().length(6).optional(),
          username: z.string().optional(),
          abandonRun: z.number().int().positive().optional(),
        })
        .strict()
        .parse(data);
      const identity = await identify(req);
      const seat = identity && recovery(identity);
      if (!seat) return reply(200, {});
      const { code, run, token } = seat;
      if (query.abandonRun !== undefined) {
        if (
          query.username === identity?.username &&
          query.code === code &&
          query.abandonRun === run
        )
          seat.abandon();
        return reply(200, {});
      }
      return reply(200, query.code === code ? { code, token } : { code, run });
    }
    if (action === "me") {
      const player = await current(req);
      return reply(200, {
        enabled: true,
        profile: player ? await profile(player) : null,
      });
    }
    if (action === "controls") {
      const { username, device, value } = z
        .object({
          username: z.string(),
          device: z.enum(["desktop", "mobile"]),
          value: z.unknown().optional(),
        })
        .strict()
        .parse(data);
      const player = await current(req);
      if (!player || player.username !== username)
        return fail(401, "Sign in again.");
      if (value !== undefined) {
        if (!valid(value)) return fail(400, "Invalid controls.");
        await db
          .update(players)
          .set({
            controls: sql`jsonb_set(${players.controls}, ARRAY[${device}::text], ${JSON.stringify(value)}::jsonb)`,
          })
          .where(eq(players.id, player.id));
        return reply(200, { ok: true });
      }
      const [row] = await db
        .select({ value: sql`${players.controls} -> ${device}::text` })
        .from(players)
        .where(eq(players.id, player.id));
      return reply(200, row);
    }
    if (action === "logout") {
      const key = sessionKey(req);
      if (key) await db.delete(sessions).where(eq(sessions.digest, key));
      setCookie(res, "");
      return reply(200, { ok: true });
    }
    if (!allowed("auth:" + ip, 20)) return limited();
    if (action === "register") {
      const input = registration.parse(data);
      if (input.password !== input.confirmation)
        return fail(400, "Passwords must match.");
      if (!allowed("register:" + ip, 6)) return limited();
      const [player] = await db
        .insert(players)
        .values({
          username: input.username,
          email: input.email,
          passwordHash: await derive(input.password),
        })
        .onConflictDoNothing()
        .returning({ id: players.id, email: players.email });
      if (!player) return fail(409, "Username or email unavailable.");
      // Registration is already committed. Retrying it would hit the unique index.
      try {
        await sendLink(player, "verify", origin);
      } catch {
        console.error("Registration verification email failed");
        return reply(201, { ok: true, verificationEmailSent: false });
      }
      return reply(201, { ok: true });
    }
    if (action === "login") {
      const input = login.parse(data);
      if (!allowed("login:" + digest(input.login), 8)) return limited();
      const [player] = await db
        .select()
        .from(players)
        .where(
          input.login.includes("@")
            ? eq(players.email, input.login)
            : eq(sql`lower(${players.username})`, input.login),
        );
      const matches = player
        ? await verify(player.passwordHash, input.password)
        : await derive(input.password).then(() => false);
      if (!matches) return fail(401, "Invalid login or password.");
      if (!player.verified)
        return fail(403, "Verify your email before signing in.");
      const key = secret();
      const created = await db.transaction(async (tx) => {
        const [unchanged] = await tx
          .select({ id: players.id })
          .from(players)
          .where(
            and(
              eq(players.id, player.id),
              eq(players.passwordHash, player.passwordHash),
            ),
          )
          .for("update");
        if (!unchanged) return false;
        const blocked = await tx.execute(
          sql`SELECT expires IS NULL AS banned FROM restrictions WHERE player_id=${player.id} AND (expires IS NULL OR expires>now())`,
        );
        if (blocked.rows.length)
          return blocked.rows[0].banned ? "banned" : "suspended";
        await tx.delete(sessions).where(lt(sessions.expiresAt, new Date()));
        const old = sessionKey(req);
        if (old) await tx.delete(sessions).where(eq(sessions.digest, old));
        await tx.insert(sessions).values({
          playerId: player.id,
          digest: digest(key),
          expiresAt: new Date(Date.now() + ttl * 1000),
        });
        return true;
      });
      if (created === "banned") return fail(403, "This account is banned.");
      if (created === "suspended")
        return fail(
          403,
          "This account is temporarily suspended. Try again later.",
        );
      if (!created) return fail(401, "Please sign in again.");
      setCookie(res, key);
      return reply(200, { ok: true });
    }
    if (action === "forgot" || action === "resend") {
      const { email } = z.object({ email: address }).strict().parse(data);
      if (!allowed("mail:" + digest(email), 3)) return limited();
      const [player] = await db
        .select()
        .from(players)
        .where(eq(players.email, email));
      if (player && (action === "forgot" || !player.verified))
        void sendLink(
          player,
          action === "forgot" ? "reset" : "verify",
          origin,
        ).catch(() => console.error("Account mail delivery failed"));
      return reply(200, { ok: true });
    }
    if (action === "verify" || action === "reset") {
      const input =
        action === "reset"
          ? z
              .object({ token, ...credentials })
              .strict()
              .parse(data)
          : {
              ...z.object({ token }).strict().parse(data),
              password: undefined,
              confirmation: undefined,
            };
      if (input.password !== input.confirmation)
        return fail(400, "Passwords must match.");
      const key = digest(input.token);
      const where = and(
        eq(tokens.digest, key),
        eq(tokens.purpose, action),
        gt(tokens.expiresAt, sql`now()`),
      );
      const [pending] = await db.select().from(tokens).where(where);
      const invalid = () =>
        fail(400, "Link invalid or expired. Request a new link.");
      if (!pending) return invalid();
      const passwordHash = input.password
        ? await derive(input.password)
        : undefined;
      const changed = await db.transaction(async (tx) => {
        const [used] = await tx.delete(tokens).where(where).returning();
        if (!used) return false;
        await tx
          .update(players)
          .set({ verified: true, passwordHash })
          .where(eq(players.id, used.playerId));
        if (passwordHash) {
          await tx.delete(sessions).where(eq(sessions.playerId, used.playerId));
          await tx.delete(tokens).where(eq(tokens.playerId, used.playerId));
        }
        return true;
      });
      if (!changed) return invalid();
      return reply(200, { ok: true });
    }
    return fail(404, "Unknown action.");
  } catch (e) {
    if (e instanceof SyntaxError || e instanceof z.ZodError)
      return fail(400, "Check the form fields and try again.");
    return fail(503, "Account service unavailable. Try again later.");
  } finally {
    busy--;
  }
}
