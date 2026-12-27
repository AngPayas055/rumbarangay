// Beta-only. Runs as an unprivileged process in the existing rooms image.
const { createServer } = require("node:http");
const { randomBytes, createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const argon = require("argon2");
const origin = "https://beta.rumbarangay.com";
const cookie = "__Host-rum_beta";
const attributes = "; Secure; HttpOnly; SameSite=Lax; Path=/";
const sessions = new Map();
const attempts = new Map();
let checking = false;

async function provision() {
  const rows = JSON.parse(readFileSync(0, "utf8"));
  const users = [];
  for (const { name, email, password } of rows) {
    if (
      !/^[a-z0-9_-]{1,32}$/.test(name) ||
      !/^[^@\s]+@[^@\s]+$/.test(email) ||
      typeof password !== "string" ||
      password.length < 16 ||
      password.length > 128 ||
      users.some((u) => u.name === name || u.email === email.toLowerCase())
    )
      throw Error();
    users.push({
      name,
      email: email.toLowerCase(),
      hash: await argon.hash(password, {
        type: argon.argon2id,
        memoryCost: 32768,
        timeCost: 3,
        parallelism: 1,
      }),
    });
  }
  if (!users.length) throw Error();
  process.stdout.write(JSON.stringify(users));
}
const page = (body) => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>RUMBARANGAY · Beta</title><style>
body{background:#041126;color:white;font:16px system-ui;margin:0}
main{max-width:400px;margin:5vh auto;background:#102b4b;padding:24px;border-radius:16px}
strong,a{color:#60ffe2}label,a{display:block;margin:16px 0}
input:not([type=checkbox]),button{font:inherit;width:100%;box-sizing:border-box;padding:12px;border-radius:9px;border:0;margin-top:6px}
button{background:#ffdc36;color:#071b35;font-weight:bold;cursor:pointer}
[role=alert]{color:#ffb8ba}</style><main><strong>RUMBARANGAY / BETA</strong>${body}</main></html>`;
const login = (error = "") =>
  page(`<h1>Tester sign in</h1>
<p>Use your beta access credentials here. Player sign-in is inside the game.</p>
<form method="post" action="/beta/login">
<label>Tester name<input name="name" required maxlength="32" autocomplete="username"></label>
<label>Tester password<input name="password" type="password" required maxlength="128" autocomplete="current-password"></label>
<label><input type="checkbox" name="remember"> Remember this device for 7 days</label>
${error ? '<p role="alert">' + error + "</p>" : ""}<button>Enter beta</button></form>`);

async function mail(path) {
  const response = await fetch("http://beta-mail:8025/api/v1/" + path, {
    redirect: "error",
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw Error();
  return response.json();
}
async function inbox(user) {
  const { messages } = await mail("messages?limit=50");
  const own = (m) =>
    m.To?.length === 1 &&
    m.To[0].Address.toLowerCase() === user.email &&
    !m.Cc?.length &&
    !m.Bcc?.length &&
    m.From.Address === "noreply@beta.invalid";
  const links = [];
  for (const purpose of ["verify", "reset"]) {
    const subject =
      purpose === "verify"
        ? "Verify your Rumbarangay account"
        : "Reset your Rumbarangay password";
    const latest = messages
      .filter((m) => own(m) && m.Subject === subject)
      .sort((a, b) => Date.parse(b.Created) - Date.parse(a.Created))[0];
    if (
      !latest ||
      !(
        Date.parse(latest.Created) >
        Date.now() - (purpose === "verify" ? 86400000 : 1800000)
      )
    )
      continue;
    const full = await mail("message/" + encodeURIComponent(latest.ID));
    if (!own(full) || full.Subject !== subject) continue;
    const prefix = origin + "/#" + purpose + "=";
    const token = full.Text.split(prefix)[1]?.split(/\s/)[0];
    if (token && /^[A-Za-z0-9_-]{43}$/.test(token))
      links.push(
        '<a href="/#' + purpose + "=" + token + '">' + subject + "</a>",
      );
  }
  return page(`<h1>My beta emails</h1>
  <p>Only messages for your assigned address appear here. Links work once. Request a new one if already used.</p>
  ${links.join("") || "<p>No recent verification or reset messages.</p>"}
  <a href="/beta/inbox">Refresh inbox</a><a href="/">Back to game</a>
  <form method="post" action="/beta/logout"><button>Sign out of beta</button></form>`);
}
const digest = (s) => createHash("sha256").update(s).digest("hex");
function serve(users) {
  setInterval(() => {
    for (const [key, s] of sessions)
      if (s.until <= Date.now()) sessions.delete(key);
    for (const [key, s] of attempts)
      if (s.until <= Date.now()) attempts.delete(key);
  }, 60000).unref();
  createServer(async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
    );
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    const send = (status, body = "") => {
      res.writeHead(status);
      res.end(body);
    };
    const redirect = (location) => {
      res.setHeader("Location", location);
      send(303);
    };
    const key = digest(
      req.headers.cookie?.match(
        /(?:^|;\s*)__Host-rum_beta=([\w-]{43})(?:;|$)/,
      )?.[1] || "",
    );
    const session = sessions.get(key);
    const active = session && session.until > Date.now();
    try {
      if (req.url === "/check") return send(active ? 204 : 401);
      if (req.method === "GET" && req.url === "/beta/login")
        return send(200, login());
      if (req.method === "GET" && req.url === "/beta/inbox") {
        if (!active) return redirect("/beta/login");
        return send(200, await inbox(session.user));
      }
      if (req.method !== "POST" || req.headers.origin !== origin)
        return send(403);
      const clearPlayer = "__Host-rum_session=" + attributes + "; Max-Age=0";
      if (req.url === "/beta/logout") {
        sessions.delete(key);
        res.setHeader("Set-Cookie", [
          cookie + "=" + attributes + "; Max-Age=0",
          clearPlayer,
        ]);
        return redirect("/beta/login");
      }
      if (req.url !== "/beta/login") return send(404);
      const ip = req.headers["x-real-ip"];
      const rate = attempts.get(ip) || { count: 0, until: Date.now() + 60000 };
      if (++rate.count > 10)
        return send(429, login("Too many attempts. Try again in a minute."));
      attempts.set(ip, rate);
      let body = "";
      for await (const part of req) {
        body += part;
        if (body.length > 2048) return send(413);
      }
      const form = new URLSearchParams(body);
      const user = users.find((u) => u.name === form.get("name"));
      if (checking) return send(503, login("Please try again shortly."));
      checking = true;
      let valid;
      try {
        valid = await argon.verify(
          (user || users[0]).hash,
          form.get("password") || "",
        );
      } finally {
        checking = false;
      }
      if (!user || !valid)
        return send(401, login("Incorrect tester name or password."));
      const remember = form.has("remember");
      const seconds = remember ? 604800 : 43200;
      const token = randomBytes(32).toString("base64url");
      sessions.delete(key);
      sessions.set(digest(token), { user, until: Date.now() + seconds * 1000 });
      res.setHeader("Set-Cookie", [
        cookie +
          "=" +
          token +
          attributes +
          (remember ? "; Max-Age=" + seconds : ""),
        clearPlayer,
      ]);
      redirect("/");
    } catch {
      send(503, page("<p>Beta service unavailable. Please try again.</p>"));
    }
  }).listen(8080);
}
if (process.argv[2] === "provision")
  provision().catch(() => {
    console.error("Invalid tester configuration");
    process.exitCode = 1;
  });
else serve(JSON.parse(readFileSync("/testers.json", "utf8")));
