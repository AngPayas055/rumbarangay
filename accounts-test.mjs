// Run only against the disposable accounts stack.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "colyseus.js";
import { chromium, expect } from "@playwright/test";

const origin = process.env.GAME_URL || "http://127.0.0.1:3000";
const api = process.env.ACCOUNT_API || "http://127.0.0.1:2567";
if ([api, origin].some((u) => new URL(u).hostname !== "127.0.0.1"))
  throw Error("Loopback only");
const username = "Racer_" + randomBytes(4).toString("hex");
const email = username.toLowerCase() + "@example.test";
const password = randomBytes(16).toString("hex");
const registration = { username, email, password, confirmation: password };
async function post(action, body = {}, cookie = "", status = 200) {
  const res = await fetch(api + "/account/" + action, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", cookie },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, status, action + " returned " + res.status);
  assert.match(res.headers.get("cache-control"), /no-store/);
  const result = await res.json();
  const header = res.headers.get("set-cookie");
  if (header) assert.match(header, /HttpOnly.*SameSite=Strict/);
  return { ...result, cookie: header?.split(";")[0] };
}

async function getLink(action) {
  for (let i = 0; i < 50; i++) {
    let text = "";
    if (process.env.TEST_INBOX) {
      try {
        text = readFileSync(process.env.TEST_INBOX, "utf8")
          .split("To: " + email)
          .at(-1)
          .replace(/=\r?\n/g, "")
          .replaceAll("=3D", "=");
      } catch {}
      if (!text.includes(action + "=")) text = "";
    } else {
      const mail = "http://127.0.0.1:8025/api/v1/";
      const list = await (await fetch(mail + "messages")).json();
      const item = list.messages.find(
        (m) =>
          m.To[0].Address === email &&
          m.Subject.toLowerCase().startsWith(action),
      );
      if (item)
        text = (await (await fetch(mail + "message/" + item.ID)).json()).Text;
    }
    const value = text.match(
      new RegExp("#" + action + "=([a-zA-Z0-9_-]{43})"),
    )?.[1];
    if (value) return value;
    await delay(200);
  }
  throw Error("No local " + action + " email");
}

await post(
  "register",
  { ...registration, confirmation: "wrong-confirmation" },
  "",
  400,
);
await post("register", registration, "", 201);
await post(
  "register",
  {
    ...registration,
    username: username.toUpperCase(),
    email: "another" + email,
  },
  "",
  409,
);
await post(
  "register",
  { ...registration, username: "Other" + username, email: email.toUpperCase() },
  "",
  409,
);
await post("login", { login: username, password }, "", 403);
const verification = await getLink("verify");
await post("verify", { token: verification });
await post("verify", { token: verification }, "", 400);
await post("login", { login: username, password: "wrong" }, "", 401);
const first = await post("login", { login: username, password });
const second = await post("login", { login: email, password });
assert.ok(first.cookie && second.cookie && first.cookie !== second.cookie);
assert.equal((await post("me", {}, first.cookie)).profile.username, username);
await post("logout", {}, first.cookie);
assert.equal((await post("me", {}, first.cookie)).profile, null);
assert.equal((await post("me", {}, second.cookie)).profile.total, 0);
await post("forgot", { email });
const reset = await getLink("reset");
const next = randomBytes(16).toString("hex");
await post("reset", { token: reset, password: next, confirmation: next });
await post(
  "reset",
  { token: reset, password: next, confirmation: next },
  "",
  400,
);
assert.equal((await post("me", {}, second.cookie)).profile, null);
await post("login", { login: username, password }, "", 401);
const { cookie } = await post("login", { login: email, password: next });
await post("results", { position: 1 }, cookie, 404);
console.log(
  "Registration, uniqueness, verification, independent sessions, logout and recovery passed",
);

const ws = api.replace("http", "ws");
const client = new Client(ws, { headers: { Origin: origin, Cookie: cookie } });
const guest = new Client(ws);
const kart = {
  model: "Agila",
  paint: { body: "111111", accent: "222222", spoiler: "333333" },
};
await assert.rejects(guest.create("private", { account: true, kart }));
await assert.rejects(
  client.create("private", { account: true, playerId: "forged", kart }),
);
for (let i = 1; i <= 2; i++) {
  let host = await client.create("private", { account: true, kart });
  let state;
  host.onMessage("lobby", (s) => (state = s));
  host.onMessage("frame", () => {});
  const other = await guest.joinById(host.roomId, {
    nickname: "@" + username,
    kart,
  });
  other.onMessage("lobby", () => {});
  other.onMessage("frame", () => {});
  async function until(check) {
    for (let n = 0; n < 150; n++) {
      if (check()) return;
      await delay(30);
    }
    throw Error("Lobby timed out");
  }
  await until(() => state?.players.length === 2);
  assert.equal(state.players[0].nickname, "@" + username);
  assert.notEqual(state.players[1].nickname, "@" + username);
  assert.doesNotMatch(JSON.stringify(state), /playerId|digest|password|email/);
  if (i === 1) {
    const token = host.reconnectionToken;
    host.connection.close();
    await delay(300);
    await assert.rejects(guest.reconnect(token));
    host = await client.reconnect(token);
    host.onMessage("lobby", (s) => (state = s));
    host.onMessage("frame", () => {});
    host.send("command", { type: "sync" });
    await until(() => state.players.every((p) => p.online));
  }
  for (const room of [host, other])
    room.send("command", { type: "ready", ready: true });
  await until(() => state.players.every((p) => p.ready));
  host.send("command", { type: "prepare" });
  await until(() => state.preparing);
  for (const room of [host, other])
    room.send("command", { type: "loaded", run: state.run });
  await until(() => state.driving);
  await other.leave();
  await host.leave();
  await expect
    .poll(async () => (await post("me", {}, cookie)).profile.total)
    .toBe(i);
}
const p = (await post("me", {}, cookie)).profile;
assert.equal(p.dnf, 2);
assert.equal(p.completed, 0);
assert.equal(new Set(p.recent.map((r) => r.raceId)).size, 2);
assert.ok(
  p.recent.every((r) => r.competitors === 2 && r.status === "disconnected"),
);
assert.doesNotMatch(JSON.stringify(p), /playerId|digest|email|password/);
console.log(
  "Seat authentication, guest isolation, authoritative DNF history and distinct race IDs passed",
);

const browser = await chromium.launch({
  channel: process.env.TEST_BROWSER || "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await page.goto(origin);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Sign in");
  await page.getByLabel("Username or email").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(next);
  await page.locator("dialog .accountSubmit").click();
  await expect(page.locator(".driverIdentity h1")).toHaveText(username);
  await expect(page.locator(".driverStats")).toContainText("DNF2");
  await page.reload();
  await click("@" + username);
  await expect(page.locator(".accountPanel time")).toHaveCount(2);
  await page.setViewportSize({ width: 667, height: 375 });
  assert.equal(
    await page
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
    true,
  );
  await click("Close account");
  await click("Multiplayer");
  await click("Create Room");
  await expect(page.locator(".driverRow")).toContainText("@" + username);
  await click("Leave Room / Main Menu");
  await click("@" + username);
  await click("Sign out");
  await expect(page.locator("dialog .accountSubmit")).toHaveText("Sign in");
  console.log("Browser login, refresh, profile, signed room and logout passed");
} finally {
  await browser.close();
}

const denied = await fetch(api + "/account/me", {
  method: "POST",
  headers: {
    Origin: "https://untrusted.invalid",
    Cookie: cookie,
    "Content-Type": "application/json",
  },
  body: "{}",
});
assert.equal(denied.status, 403);
let throttled = false;
for (let i = 0; i < 22; i++) {
  const response = await fetch(api + "/account/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: "{}",
  });
  if (response.status === 429) {
    throttled = true;
    break;
  }
}
assert.ok(throttled);
console.log("Origin enforcement and rate limiting passed");
