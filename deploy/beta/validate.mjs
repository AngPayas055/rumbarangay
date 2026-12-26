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
const gate = process.env.BETA_TEST_PASSWORD;
assert(gate && gate.length === 48);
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
assert(versions.includes("003_controls.sql"));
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
    "/_next/static/test.js",
    "/rooms",
    "/health",
    "/version",
    "/account/me",
    "/matchmake/create/private",
  ])
    assert.equal(await probe(path, password), 401, path);
  assert.equal(await probe("/test/room", password, true), 401);
}
assert.equal(await probe("/beta/inbox", null), 303);
console.log(
  "Missing and invalid sessions denied on UI, assets, SSE, API and WebSocket upgrades",
);

const browser = await chromium.launch({
  args: [
    "--enable-unsafe-swiftshader",
    "--host-resolver-rules=MAP " + host + " " + ip,
    "--ignore-certificate-errors-spki-list=" + pin,
  ],
});
try {
  async function open(name, password, remember) {
    const p = await browser.newPage({ viewport: { width: 1200, height: 750 } });
    p.setDefaultTimeout(20000);
    await p.goto(origin);
    const enter = async (pw) => {
      await p.getByLabel("Tester name").fill(name);
      await p.getByLabel("Tester password").fill(pw);
      if (remember) await p.getByRole("checkbox").check();
      await p.getByRole("button", { name: "Enter beta" }).click();
    };
    if (remember) {
      await enter("wrong");
      await expect(p.getByRole("alert")).toBeVisible();
    }
    await enter(password);
    await expect(
      p.getByRole("heading", { name: "RUMBARANGAY BETA", exact: true }),
    ).toBeVisible({ timeout: 20000 });
    const cookie = (await p.context().cookies()).find(
      (c) => c.name === "__Host-rum_beta",
    );
    assert(cookie?.httpOnly && cookie.secure && cookie.sameSite === "Lax");
    assert(
      remember
        ? cookie.expires > Date.now() / 1000 + 6 * 86400
        : cookie.expires === -1,
    );
    return p;
  }
  const a = await open("qa", gate, true);
  const b = await open("other", process.env.SECOND_TEST_PASSWORD, false);
  const saved = await a.context().storageState();
  const reopened = await browser.newPage({ storageState: saved });
  await reopened.goto(origin + "/beta/inbox");
  await expect(
    reopened.getByRole("heading", { name: "My beta emails" }),
  ).toBeVisible();
  await reopened.close();
  console.log(
    "Tester login, persistent and session-only cookies, restored access passed",
  );
  async function post(action, data = {}, expected = 200) {
    const result = await a.evaluate(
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
  async function ownLink(purpose) {
    const other = await b.context().newPage();
    await other.goto(origin + "/beta/inbox");
    await expect(
      other.getByRole("heading", { name: "My beta emails" }),
    ).toBeVisible();
    assert(!(await other.content()).includes("/#" + purpose + "="));
    assert.equal(
      await other.evaluate(
        async () => (await fetch("/beta/inbox?email=beta@example.test")).status,
      ),
      403,
    );
    await other.close();
    const own = await a.context().newPage();
    await own.goto(origin + "/beta/inbox");
    const href = await own
      .locator('a[href^="/#' + purpose + '="]')
      .getAttribute("href");
    await own.close();
    return href.split("=")[1];
  }
  await post("verify", { token: await ownLink("verify") });
  await a.locator(".accountEntry").click();
  await a.locator('input[name="login"]').fill(username);
  await a.locator('input[name="password"]').fill("wrong");
  await a.locator(".accountSubmit").click();
  await expect(a.getByRole("alert")).toContainText(
    "Incorrect username, email or password",
  );
  await expect(a.getByRole("alert")).toBeInViewport();
  await expect(a.getByRole("link", { name: /My beta emails/ })).toBeVisible();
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
  const next = randomBytes(18).toString("hex");
  await post("reset", {
    token: await ownLink("reset"),
    password: next,
    confirmation: next,
  });
  await post("login", { login: username, password: next });
  await post("logout");
  console.log("Isolated tester inboxes and reset link passed");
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
  await click(a, "Public");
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
  console.log(
    "BETA badge, tester session, discovery and two-driver WSS passed",
  );
  await a.goto(origin + "/beta/inbox");
  await a.getByRole("button", { name: "Sign out of beta" }).click();
  await a.waitForURL(origin + "/beta/login");
  const old = saved.cookies.find((c) => c.name === "__Host-rum_beta").value;
  assert.equal(await probe("/health", old), 401);
  assert.equal(await probe("/test/room", old, true), 401);
  console.log("Revoked sessions rejected on API and WSS");
} finally {
  await browser.close();
}
