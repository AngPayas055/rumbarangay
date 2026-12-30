// Local production build, synthetic API responses, no real accounts or email.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const origin = process.env.GAME_URL || "http://127.0.0.1:3157";
assert.equal(new URL(origin).hostname, "127.0.0.1");
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const [width, height] of [
    [1280, 720],
    [844, 390],
    [568, 320],
  ]) {
    const mobile = width < 1000;
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: mobile,
      isMobile: mobile,
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(8000);
    await page.addInitScript(() =>
      sessionStorage.setItem("rumbarangay.fullscreen.seen", "1"),
    );
    const friend = "LongDriverName123456";
    const profile = {
      username: "TestPilot",
      best: {},
      recent: [],
      joined: new Date().toISOString(),
    };
    let signed = false;
    const messages = [
      { id: "1", mine: false, body: "hello", sent: new Date().toISOString() },
    ];
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost")
        return route.abort();
      if (!url.pathname.startsWith("/account/")) return route.continue();
      const reply = (json, status = 200) =>
        route.fulfill({
          status,
          json,
          headers: {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
            "Access-Control-Allow-Headers": "content-type",
            "Access-Control-Allow-Methods": "POST,OPTIONS",
          },
        });
      if (req.method() === "OPTIONS") return reply({});
      const data = req.postDataJSON();
      if (url.pathname === "/account/me")
        return reply({ enabled: true, profile: signed ? profile : null });
      if (url.pathname === "/account/login" && data.password === "wrong")
        return reply({ error: "Invalid login or password." }, 401);
      if (url.pathname === "/account/login")
        return reply({ error: "This account is banned." }, 403);
      if (url.pathname === "/account/watch") {
        await new Promise((r) => setTimeout(r, 1200));
        return reply({});
      }
      if (data.op === "list")
        return reply({
          friends: [
            { name: friend, status: "Online", friend: true, unread: 1 },
          ],
          blocked: [],
        });
      if (data.op === "chat") return reply({ messages });
      if (data.op === "send")
        messages.push({
          id: "2",
          body: data.body,
          mine: true,
          sent: new Date().toISOString(),
        });
      return reply({ ok: true });
    });
    const outside = () =>
      mobile
        ? page.touchscreen.tap(3, height / 2)
        : page.mouse.click(3, height / 2);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.goto(origin);
    await page.locator(".accountEntry").click();
    await page.locator('input[name="login"]').fill("TestPilot");
    await page.locator('input[name="password"]').fill("wrong");
    await page.locator(".accountSubmit").click();
    await page
      .getByText("Incorrect username, email or password. Please try again.")
      .waitFor();
    await page.locator('input[name="password"]').fill("synthetic-password");
    await page.locator(".accountSubmit").click();
    await page.getByText("This account is banned.").waitFor();
    await outside();
    await page.locator("dialog[open]").waitFor({ state: "hidden" });
    await page.evaluate(() => {
      location.hash = "reset=" + "a".repeat(43);
    });
    await page.locator("dialog[open]").waitFor();
    await outside();
    assert(await page.locator("dialog[open]").isVisible());
    await page.getByLabel("Close account").click();
    signed = true;
    await page.reload();
    await page.locator(".crewToggle").click();
    const panel = page.locator(".crew");
    await button("Chat 1").waitFor();
    const box = await panel.boundingBox();
    assert(box.width >= Math.min(width - 36, 700) && box.height <= height);
    assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await button("Chat 1").click();
    await page.getByText("hello").waitFor();
    const field = page.getByLabel("Message", { exact: true });
    await field.fill("Ready?");
    await outside();
    assert.equal(await field.inputValue(), "Ready?");
    await button("Send").click();
    await page.getByText("Ready?").waitFor();
    assert(
      await panel.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.scrollHeight <= el.clientHeight + 1,
      ),
    );
    await button("Close chat").click();
    await outside();
    await panel.waitFor({ state: "hidden" });
    await button("Multiplayer").click();
    await page.getByLabel("Room code").waitFor();
    await outside();
    await button("Multiplayer").waitFor();
    await button("Settings").click();
    await button("Done").waitFor();
    await outside();
    await button("Done").waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
    console.log(
      "PASS login, friends, chat, outside dismissal and settings",
      width,
      height,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
