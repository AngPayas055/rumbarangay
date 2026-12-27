// Run only against the disposable accounts stack.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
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

export { origin, api, username, email, password, registration, post, getLink };
