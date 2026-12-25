import build from "./build-info.json";
import { createServer } from "node:http";
import { isIP } from "node:net";
import { Server, matchMaker } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { z } from "zod";
import { codePattern } from "../shared/lobby";
import { PrivateRoom, guest } from "./lobby";
import { loadEnvFile } from "node:process";
import { existsSync } from "node:fs";

if (existsSync(".env")) loadEnvFile();
const port = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .parse(process.env.PORT ?? 2567);
const hz = z.coerce
  .number()
  .refine((n) => [20, 24, 30, 40, 60].includes(n))
  .parse(process.env.TICK_HZ ?? 30);
const grace = z.coerce
  .number()
  .int()
  .min(1)
  .max(120)
  .parse(process.env.GRACE_SECONDS ?? 15);
const production = process.env.NODE_ENV === "production";
const origins = z
  .string()
  .min(1)
  .parse(
    process.env.FRONTEND_ORIGINS ??
      (production ? undefined : "http://localhost:3000,http://127.0.0.1:3000"),
  )
  .split(",")
  .map((s) => {
    const url = new URL(s.trim());
    if (
      !["http:", "https:"].includes(url.protocol) ||
      (production && url.protocol !== "https:") ||
      url.origin !== s.trim()
    )
      throw Error("Expected an exact frontend origin without a path");
    return url.origin;
  });
const http = createServer();
const transport = new WebSocketTransport({
  server: http,
  maxPayload: 2048,
  verifyClient: ({ origin }: { origin: string }) =>
    !origin || origins.includes(origin),
  pingInterval: 2000,
  pingMaxRetries: 2,
});
const server = new Server({ transport, greet: false });
server.define("private", PrivateRoom);
const attempts = new Map<string, number>();
setInterval(() => attempts.clear(), 60000).unref();

// Expose only private creation, explicit seat requests and token-based returns.
http.removeAllListeners("request");
http.on("request", async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  const reply = (value: unknown) => res.end(JSON.stringify(value));
  const fail = (error: string) => reply({ error, code: 400 });
  const origin = req.headers.origin;
  if (origin && !origins.includes(origin)) {
    res.writeHead(403);
    return fail("Forbidden");
  }
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Vary", "Origin");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, Accept",
  );
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS, GET");
  if (req.method === "OPTIONS") return res.end();
  if (req.method === "GET" && req.url?.split("?")[0] === "/version") {
    res.setHeader("Cache-Control", "no-store");
    return reply(build);
  }
  if (req.method === "GET" && req.url === "/health") return reply({ ok: true });
  const route = req.url
    ?.split("?")[0]
    .match(/^\/matchmake\/(create|joinById|reconnect)\/([A-Za-z0-9]+)$/);
  if (req.method !== "POST" || !route) {
    res.writeHead(404);
    return fail("Unknown route");
  }
  // Only enable on a private network where Nginx overwrites X-Real-IP.
  const forwarded = req.headers["x-real-ip"];
  const ip =
    process.env.TRUST_PROXY === "1" &&
    typeof forwarded === "string" &&
    isIP(forwarded)
      ? forwarded
      : (req.socket.remoteAddress ?? "");
  const count = (attempts.get(ip) ?? 0) + 1;
  attempts.set(ip, count);
  if (count > 120) return fail("Slow down");
  const [, method, id] = route;
  try {
    let body = "";
    req.setEncoding("utf8");
    for await (const part of req) {
      body += part;
      if (body.length > 2048) return fail("Invalid request");
    }
    const data: unknown = JSON.parse(body);
    if (method !== "create" && !codePattern.test(id))
      return fail("Invalid code");
    if (method === "reconnect") {
      const token = z
        .object({ reconnectionToken: z.string().max(128) })
        .strict()
        .parse(data);
      return reply(await matchMaker.reconnect(id, token));
    }
    const result = guest.safeParse(data);
    if (!result.success) return fail("Invalid guest");
    const options = { player: result.data, grace, hz };
    if (method === "create" && id === "private")
      return reply(await matchMaker.create("private", options));
    if (method === "joinById")
      return reply(await matchMaker.joinById(id, options));
    return fail("Invalid request");
  } catch (e) {
    return fail(
      e instanceof Error && e.message.includes("is locked")
        ? "Room full or preparing"
        : "Room unavailable",
    );
  }
});
void server
  .listen(port, process.env.BIND_ADDRESS)
  .then(() => console.log("Lobby listening on", port));
