// Operator-owned beta adapter. The shared reverse proxy can reach only /check.
// No cookie processing, tester files, inbox or general-purpose SMTP endpoint.
const http = require("node:http");
const dns = require("node:dns").promises;
const fs = require("node:fs");
const mail = require("nodemailer");
const origin = "https://beta.rumbarangay.com";
const sent = [];
async function send(req, res) {
  function end(code) {
    res.writeHead(code).end();
  }
  try {
    if (
      req.method !== "POST" ||
      req.url !== "/send" ||
      req.headers["content-type"] !== "application/json" ||
      !(await dns.resolve4("beta-rooms")).includes(req.socket.remoteAddress)
    )
      return end(403);
    let body = "";
    for await (const part of req) {
      body += part;
      if (body.length > 512) return end(413);
    }
    const { email, purpose, key } = JSON.parse(body);
    if (
      typeof email !== "string" ||
      email.length > 254 ||
      !/^[a-z0-9_.+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) ||
      typeof key !== "string" ||
      !/^[\w-]{43}$/.test(key) ||
      (purpose !== "verify" && purpose !== "reset")
    )
      return end(400);
    const now = Date.now();
    while (sent.length && sent[0].time <= now - 3600000) sent.shift();
    const address = email.toLowerCase();
    if (
      sent.length >= 100 ||
      sent.filter((m) => m.time > now - 1000).length >= 4 ||
      sent.filter((m) => m.address === address && m.time > now - 600000)
        .length >= 5
    )
      return end(429);
    sent.push({ time: now, address });
    const subject =
      "[BETA] " +
      (purpose === "verify"
        ? "Verify your Rumbarangay account"
        : "Reset your Rumbarangay password");
    await transport.sendMail({
      from: "RUMBARANGAY BETA <noreply@rumbarangay.com>",
      to: { name: "", address: email },
      subject,
      text:
        subject +
        "\n\n" +
        origin +
        "/#" +
        purpose +
        "=" +
        key +
        "\n\nThis link is for beta only. If you did not request it, ignore this email.",
    });
    end(204);
  } catch {
    end(503);
  }
}
let transport;
async function start() {
  const test = process.env.BETA_TEST_MAIL === "1";
  const url = test
    ? "smtp://beta-mail:1025"
    : fs.readFileSync("/run/beta-smtp", "utf8").trim();
  if (
    !test &&
    !/^smtps:\/\/[^@/\s]+@email-smtp\.ap-southeast-1\.amazonaws\.com:465$/.test(
      url,
    )
  )
    throw Error();
  transport = mail.createTransport(url, {
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  await transport.verify();
  if (process.argv[2] === "verify") return;
  http.createServer({ requestTimeout: 10000 }, send).listen(8081, "0.0.0.0");
  http
    .createServer((req, res) => {
      if (req.url === "/beta/login" && req.method === "GET")
        return res
          .writeHead(303, { Location: "/", "Cache-Control": "no-store" })
          .end();
      res
        .writeHead(req.url === "/check" ? 204 : 404, {
          "Cache-Control": "no-store",
        })
        .end();
    })
    .listen(8080, "0.0.0.0");
}
start().catch(() => {
  console.error("Beta mail startup failed");
  process.exit(1);
});
