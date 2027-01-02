import { checkAdmin } from "./admin-check.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { request } from "node:https";
import { isIPv4 } from "node:net";
import { chromium, expect } from "@playwright/test";

const [, , ip, pin] = process.argv;
assert(isIPv4(ip) && pin && process.env.GITHUB_ACTIONS === "true");
const host = "beta.rumbarangay.com",
  origin = "https://" + host;
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8", timeout: 15000 }).trim();
const project = "rumbarangay-beta";
const service = (name) => project + "-beta-" + name + "-1";
const net = (name) => project + "_" + name;
for (const [name, cpu, mb, networks] of [
  ["gate", 0.05, 128, ["ingress", "mail"]],
  ["web", 0.15, 256, ["ingress"]],
  ["rooms", 0.4, 384, ["data", "ingress", "mail"]],
  ["mail", 0.05, 128, ["mail"]],
  ["db", 0.15, 384, ["data"]],
]) {
  const id = service(name);
  const inspect = (field) =>
    JSON.parse(docker("inspect", "-f", "{{json ." + field + "}}", id));
  assert.equal(inspect("HostConfig.NanoCpus"), cpu * 1e9);
  assert.equal(inspect("HostConfig.Memory"), mb * 1048576);
  assert.equal(inspect("HostConfig.MemorySwap"), mb * 1048576);
  assert.equal(docker("port", id), "");
  assert.deepEqual(
    Object.keys(inspect("NetworkSettings.Networks")).sort(),
    networks.map(net),
  );
  if (name === "db" || name === "rooms")
    assert(
      inspect("Mounts").some(
        (m) => m.Name === net(name === "db" ? "pg17" : "outbox"),
      ),
    );
}
for (const name of ["ingress", "data", "mail"])
  assert.equal(
    docker("network", "inspect", "-f", "{{.Internal}}", net(name)),
    "true",
  );
const versions = docker(
  "exec",
  service("db"),
  "psql",
  "-U",
  "postgres",
  "-d",
  "rum_beta",
  "-Atc",
  "select name from schema_versions order by name",
);
assert(versions.includes("007_dashboard.sql"));
assert(versions.includes("008_operations.sql"));
assert(versions.includes("009_garage.sql"));
assert(versions.includes("010_progression.sql"));
console.log(
  "Migrations, private networks, volumes, ports and cgroup limits passed",
);

function probe(path, password, ws = false) {
  return new Promise((resolve, reject) => {
    const headers = { host, origin };
    if (password) headers.cookie = "__Host-rum_beta=" + password;
    if (ws)
      Object.assign(headers, {
        connection: "Upgrade",
        upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": randomBytes(16).toString("base64"),
      });
    const req = request(
      {
        hostname: ip,
        servername: host,
        path,
        headers,
        method:
          path.startsWith("/account/") || path.startsWith("/matchmake/")
            ? "POST"
            : "GET",
        signal: AbortSignal.timeout(10000),
      },
      (res) => {
        res.destroy();
        resolve(res.statusCode);
      },
    );
    req.on("upgrade", (_, socket) => {
      socket.destroy();
      resolve(101);
    });
    req.on("error", reject);
    req.end();
  });
}
for (const password of [null, "wrong"]) {
  for (const path of [
    "/",
    "/health",
    "/version",
    "/manifest.webmanifest",
    "/sw.js",
  ])
    assert.equal(await probe(path, password), 200, path);
  assert.equal(await probe("/beta/inbox", password), 404);
  assert.equal(await probe("/beta/login", password), 303);
}
const browser = await chromium.launch({
  args: [
    "--enable-unsafe-swiftshader",
    "--host-resolver-rules=MAP " + host + " " + ip,
    "--ignore-certificate-errors-spki-list=" + pin,
  ],
});
try {
  async function open() {
    const context = await browser.newContext({
      viewport: { width: 1200, height: 750 },
    });
    const p = await context.newPage();
    p.setDefaultTimeout(20000);
    await p.goto(origin);
    await expect(
      p.getByRole("heading", { name: "RUMBARANGAY BETA", exact: true }),
    ).toBeVisible({ timeout: 20000 });
    assert(
      !(await p.context().cookies()).some((c) => c.name === "__Host-rum_beta"),
    );
    return p;
  }
  const a = await open();
  await expect(a.locator("link[rel=manifest]")).toHaveAttribute(
    "crossorigin",
    "use-credentials",
  );
  const session = await a.context().newCDPSession(a);
  const manifest = await session.send("Page.getAppManifest");
  assert.deepEqual(manifest.errors, []);
  const app = JSON.parse(manifest.data);
  assert.equal(app.name, "Rumbarangay Beta");
  assert.equal(app.display, "standalone");
  await session.detach();
  await expect(a.getByRole("button", { name: /Install App/ })).toBeVisible({
    timeout: 20000,
  });
  const b = await open();
  async function post(action, data = {}, expected = 200, page = a) {
    const result = await page.evaluate(
      async ([action, body]) => {
        const r = await fetch("/account/" + action, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        return [r.status, await r.json()];
      },
      [action, data],
    );
    assert.equal(result[0], expected, action);
    return result[1];
  }
  const username = "BetaQA",
    email = "beta@example.test",
    password = randomBytes(18).toString("hex");
  assert.notEqual(
    (
      await post(
        "register",
        { username, email, password, confirmation: password },
        201,
      )
    ).verificationEmailSent,
    false,
  );
  await post("login", { login: username, password }, 403);
  const second = {
    username: "OtherQA",
    email: "other@example.test",
    password: randomBytes(18).toString("hex"),
  };
  await post("register", { ...second, confirmation: second.password }, 201, b);
  async function bothLinks(purpose) {
    const subject =
      "[BETA] " +
      (purpose === "verify"
        ? "Verify your Rumbarangay account"
        : "Reset your Rumbarangay password");
    const tokens = JSON.parse(
      docker(
        "exec",
        service("rooms"),
        "node",
        "-e",
        `
      const get = path => fetch("http://beta-mail:8025/api/v1/"+path).then(r=>r.json());
      (async()=>{
        for(let i=0;i<20;i++){
          const list=(await get("messages")).messages.filter(m=>m.Subject===process.argv[1]);
          if(list.length===2){
            const result=[];
            for(const email of process.argv.slice(3)){
              const m=list.find(m=>m.To.length===1 && m.To[0].Address===email);
              if(!m)process.exit(1);
              const full=await get("message/"+m.ID);
              result.push(full.Text.split(process.argv[2])[1]?.slice(0,43));
            }
            console.log(JSON.stringify(result));return;
          }
          await new Promise(r=>setTimeout(r,400));
        }
        process.exit(1);
      })().catch(()=>process.exit(1))
    `,
        subject,
        origin + "/#" + purpose + "=",
        email,
        second.email,
      ),
    );
    assert(
      tokens.every((t) => typeof t === "string" && /^[\w-]{43}$/.test(t)) &&
        tokens[0] !== tokens[1],
    );
    return tokens;
  }
  const verification = await bothLinks("verify");
  await post("verify", { token: verification[0] });
  await post("verify", { token: verification[0] }, 400);
  const otherLogin = { login: second.username, password: second.password };
  await post("login", otherLogin, 403, b);
  await post("verify", { token: verification[1] }, 200, b);
  await post("login", otherLogin, 200, b);
  console.log("Two independent verification inboxes and single use passed");
  await a.locator(".accountEntry").click();
  await a.locator('input[name="login"]').fill(username);
  await a.locator('input[name="password"]').fill("wrong");
  await a.locator(".accountSubmit").click();
  const loginAlert = a
    .getByRole("dialog", { name: "Player account" })
    .getByRole("alert");
  await expect(loginAlert).toContainText(
    "Incorrect username, email or password",
  );
  await expect(loginAlert).toBeInViewport();
  await expect(a.getByRole("link", { name: /My beta emails/ })).toHaveCount(0);
  await a.locator(".dismissAccount").click();
  console.log("In-game login error visible");
  await post("login", { login: username, password });
  assert.equal((await post("me")).profile.username, username);
  await post("logout");
  assert.equal((await post("me")).profile, null);
  console.log(
    "Mailpit registration, verification, login, session and logout passed",
  );
  await post("forgot", { email });
  await post("forgot", { email: second.email }, 200, b);
  const resets = await bothLinks("reset");
  const next = randomBytes(18).toString("hex");
  await post("reset", {
    token: resets[0],
    password: next,
    confirmation: next,
  });
  await post("login", { login: username, password: next });
  assert.equal((await post("me")).profile.username, username);
  assert.equal(
    (await post("me", {}, 200, b)).profile.username,
    second.username,
  );
  const otherNext = randomBytes(18).toString("hex");
  const reset = {
    token: resets[1],
    password: otherNext,
    confirmation: otherNext,
  };
  await post("reset", reset, 200, b);
  await post("reset", reset, 400, b);
  assert.equal((await post("me", {}, 200, b)).profile, null);
  assert.equal((await post("me")).profile.username, username);
  await post("login", { login: second.username, password: otherNext }, 200, b);
  const social = (page, op, name, extra = {}) =>
    post("social", { op, name, ...extra }, 200, page);
  await post("admin", { op: "dashboard" }, 403);
  const starter = await post("garage", { username, op: "view" });
  assert.equal(starter.gold, 0);
  assert.equal(starter.selected, "Agila");
  await post("garage", { username, op: "name", displayName: "<script>" }, 409);
  await post("garage", { username, op: "name", displayName: "Other" }, 403, b);
  await post("garage", { username, op: "name", displayName: "Manila Pilot" });
  assert.equal(
    (await post("garage", { username, op: "view" })).displayName,
    "Manila Pilot",
  );
  assert.equal((await post("me")).profile.username, username);
  await post("garage", { username, op: "view" }, 403, b);
  await post("garage", { username, op: "manage" }, 409);
  await post(
    "garage",
    {
      username,
      op: "equip",
      revision: 0,
      selected: "Agila",
      paints: {
        Agila: {
          body: "ffffff",
          accent: "112233",
          spoiler: "dd1122",
          wheels: "sun",
        },
      },
    },
    409,
  );
  const staffSQL = (sql) =>
    docker(
      "exec",
      service("db"),
      "psql",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "postgres",
      "-d",
      "rum_beta",
      "-c",
      sql,
    );
  const adminPage = await a.context().newPage();
  staffSQL(
    "INSERT INTO staff_roles SELECT id,'admin' FROM players WHERE username='BetaQA'",
  );
  try {
    const shop = await post("garage", { username, op: "manage" });
    assert.equal(shop.rules.xp, 100);
    assert.equal(shop.rules.gold, 25);
    await checkAdmin(adminPage, origin, second.username);
    const maintenance = {
      op: "emergency",
      body: "Disposable beta rehearsal",
      end: new Date(Date.now() + 600000).toISOString(),
    };
    await post("admin", maintenance, 403, b);
    assert.ok((await post("admin", maintenance)).ok);
    assert.equal(
      (await post("notices", {}, 200, b)).notices[0].kind,
      "Maintenance",
    );
    await post("admin", { op: "reopen" }, 403, b);
    assert.ok((await post("admin", { op: "reopen" })).ok);
    assert.equal((await post("notices")).notices.length, 0);
    console.log(
      "PASS isolated emergency maintenance, player notice, staff-only reopening",
    );
  } finally {
    staffSQL(
      "DELETE FROM staff_roles WHERE player_id=(SELECT id FROM players WHERE username='BetaQA')",
    );
    await adminPage.close();
  }
  await post("admin", { op: "dashboard" }, 403);
  assert.ok((await social(a, "request", second.username)).ok);
  assert.ok((await social(b, "accept", username)).ok);
  assert.ok(
    (await social(a, "send", second.username, { body: "Beta test" })).ok,
  );
  assert.equal((await social(b, "list")).friends[0].unread, 1);
  const conversation = await social(b, "chat", username);
  assert.equal(conversation.messages.length, 1);
  assert.ok(
    (
      await social(b, "report", username, {
        message: conversation.messages[0].id,
        reason: "Spam",
      })
    ).ok,
  );
  assert.ok((await social(b, "block", username)).ok);
  assert.ok((await social(a, "chat", second.username)).error);
  assert.ok((await social(a, "request", second.username)).error);
  console.log(
    "Private messages, reports, unread state, block and staff denial passed",
  );
  await post("logout", {}, 200, b);
  await post("logout");
  console.log("Recipient isolation and beta reset links passed");
  // Direct API logout does not update the already mounted game menu.
  await Promise.all([a.reload(), b.reload()]);
  const click = (page, name) =>
    page.getByRole("button", { name, exact: true }).click();
  for (const [page, name] of [
    [a, "Ana"],
    [b, "Ben"],
  ]) {
    await page.evaluate(() => {
      const Original = window.WebSocket;
      window.WebSocket = class extends Original {
        constructor(...args) {
          super(...args);
          window.betaSocket = this;
        }
      };
    });
    await click(page, "Multiplayer");
    await page.getByLabel("Nickname").fill(name);
  }
  await expect(
    a.getByRole("button", { name: "Public", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await click(a, "Create Room");
  await click(b, "Join Ana's room");
  for (const p of [a, b]) {
    await expect(p.locator(".driverRow")).toHaveCount(2, { timeout: 15000 });
    assert(
      await p.evaluate(
        () =>
          window.betaSocket?.readyState === 1 &&
          window.betaSocket.url.startsWith("wss://beta.rumbarangay.com/"),
      ),
    );
  }
  console.log("BETA badge, guest access, discovery and two-driver WSS passed");
} finally {
  await browser.close();
}
