import { chromium, expect } from "@playwright/test";
import { Client } from "colyseus.js";
const gameURL = process.env.GAME_URL || "http://localhost:3000";
const lobbyURL = process.env.LOBBY_URL || "ws://localhost:2567";
const browser = await chromium.launch({
  channel: process.env.TEST_BROWSER || "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
async function driver(name, mobile = false) {
  const p = await browser.newPage({
    ignoreHTTPSErrors: process.env.LOCAL_TEST_TLS === "1",
    hasTouch: mobile,
    viewport: mobile
      ? { width: 667, height: 375 }
      : { width: 1000, height: 650 },
  });
  p.setDefaultTimeout(18000);
  p.on("pageerror", (e) => console.log(e.message));
  await p.addInitScript((endpoint) => {
    const WS = window.WebSocket;
    window.WebSocket = class extends WS {
      send(data) {
        if (!window.delayMs || this !== window.lobbySocket)
          return super.send(data);
        data = new Uint8Array(data);
        const at = Math.max(
          performance.now() + window.delayMs + Math.random() * 35,
          this.lastSend || 0,
        );
        this.lastSend = at;
        setTimeout(() => {
          if (this.readyState === 1) super.send(data);
        }, at - performance.now());
      }
      constructor(...args) {
        super(...args);
        if (new URL(args[0]).origin === endpoint) window.lobbySocket = this;
      }
    };
  }, new URL(lobbyURL).origin);
  await p.goto(gameURL);
  if (mobile) await click(p, "Continue without fullscreen");
  const metadata = await p.request.get(new URL("/version", gameURL).href);
  const { version, build, sha } = await metadata.json();
  await expect(p.getByText(`v${version} #${build} ${sha}`, { exact: true })).toBeVisible();
  await click(p, "Multiplayer");
  await p.getByLabel("Nickname").fill(name);
  return p;
}
try {
  const a = await driver("Ana", true),
    b = await driver("Ben");
  await click(a, "Create Room");
  await expect(a.locator(".online b")).toBeVisible();
  const code = await a.locator(".online b").innerText();
  await a.context().grantPermissions(["clipboard-write", "clipboard-read"]);
  await click(a, "Copy code");
  await expect(a.locator(".online [role=alert]")).toContainText("Code copied");
  await b.getByLabel("Room code").fill("111111");
  await click(b, "Join Room");
  await expect(b.locator(".online [role=alert]")).toContainText(
    "six-character",
  );
  await b.getByLabel("Room code").fill(code);
  await click(b, "Join Room");
  await expect(a.locator(".driverRow")).toHaveCount(2);
  if (lobbyURL.startsWith("wss:")) {
    for (const page of [a, b]) {
      expect(
        await page.evaluate(() => {
          const socket = window.lobbySocket;
          return (
            socket?.readyState === WebSocket.OPEN &&
            socket.url.startsWith("wss:")
          );
        }),
      ).toBe(true);
    }
    console.log("Two drivers connected to the same room over WSS");
  }
  await expect(b.locator(".online select")).toBeDisabled();
  await click(b, "Ready");
  await expect(a.locator(".driverRow").last()).toContainText("Ready");
  await a.locator(".online select").selectOption("highland");
  await expect(b.locator(".online select")).toHaveValue("highland");
  await expect(b.locator(".driverRow").last()).toContainText("Waiting");
  await click(b, "Garage");
  await click(b, "Kidlat");
  await b.getByLabel("body", { exact: true }).fill("#abcdef");
  await click(b, "Select Kart");
  await expect(a.locator(".driverRow").last()).toContainText("Kidlat");
  await expect(a.locator('.driverRow i[title="body #abcdef"]')).toHaveCount(1);
  await click(a, "Ready");
  await click(b, "Ready");
  for (const [page, width, height] of [
    [a, 667, 375],
    [b, 1836, 853],
    [b, 1893, 897],
    [b, 1469, 682],
  ]) {
    await page.setViewportSize({ width, height });
    const panel = await page.locator(".online").boundingBox();
    expect(Math.abs(panel.x + panel.width / 2 - width / 2)).toBeLessThan(10);
    const [status, title, codeBar, controls] = await page
      .locator(".online > :is(.lobbyBar, h1, fieldset)")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect().toJSON()),
      );
    expect(status.bottom).toBeLessThanOrEqual(title.top);
    expect(title.bottom).toBeLessThanOrEqual(codeBar.top);
    expect(codeBar.bottom).toBeLessThanOrEqual(controls.top);
  }
  await b.evaluate(() => window.lobbySocket.close());

  await expect(b.getByRole("status")).toHaveText("Connected", {
    timeout: 10000,
  });
  await expect(a.locator(".driverRow").last()).toContainText("Waiting");
  await click(a, "Leave Room / Main Menu");
  await expect(b.locator(".driverRow")).toHaveCount(1);
  await expect(b.locator(".driverRow")).toContainText("Host");
  const extras = [];
  try {
    for (let n = 1; n <= 7; n++) {
      const client = new Client(lobbyURL);
      const room = await client.joinById(code, {
        nickname: "Driver " + n,
        kart: {
          model: "Agila",
          paint: { body: "112233", accent: "000000", spoiler: "ffffff" },
        },
      });
      room.onMessage("lobby", () => {});
      extras.push(room);
    }
    await expect(b.locator(".driverRow")).toHaveCount(8);
    await click(a, "Multiplayer");
    await a.getByLabel("Nickname").fill("Ninth");
    await a.getByLabel("Room code").fill(code);
    await click(a, "Join Room");
    await expect(a.locator(".online [role=alert]")).toContainText(
      "Room is full",
    );
    await click(a, "Return to Main Menu");
  } finally {
    await Promise.all(extras.map((room) => room.leave()));
  }
  await click(a, "Multiplayer");
  await a.getByLabel("Nickname").fill("Ana");
  await a.getByLabel("Room code").fill(code);
  await click(a, "Join Room");
  await expect(b.locator(".driverRow")).toHaveCount(2);
  await b.locator(".online select").selectOption(process.env.MAP || "highland");
  await click(a, "Ready");
  await click(b, "Ready");
  await click(b, "Prepare race");
  for (const p of [a, b]) {
    await expect(p.locator(".netStatus")).toContainText("ms", {
      timeout: 30000,
    });
    await expect(p.locator("[data-peer]")).toHaveCount(1);
  }
  await expect(a.locator("[data-peer]")).toHaveAttribute("fill", "#abcdef");
  const marker = (page) =>
    page.locator("[data-peer]").locator("../..").getAttribute("transform");
  await b.evaluate(() => (window.delayMs = 70));
  const pos = await marker(a);
  await b.keyboard.down("w");
  await expect.poll(() => marker(a)).not.toEqual(pos);
  await b.waitForTimeout(1300);
  await b.keyboard.up("w");
  const posB = await marker(b);
  await a.keyboard.down("w");
  await expect.poll(() => marker(b)).not.toEqual(posB);
  await a.keyboard.up("w");
  await b.evaluate(() => window.lobbySocket.close());
  await expect(b.locator(".netStatus")).toContainText("Reconnecting");
  await expect(a.locator("[data-peer]")).toHaveCount(0);

  await expect(b.locator(".netStatus")).toContainText("ms", { timeout: 10000 });
  await expect(a.locator("[data-peer]")).toHaveCount(1);
  const before = await marker(a);
  await b.keyboard.down("w");
  await expect.poll(() => marker(a)).not.toEqual(before);
  await b.keyboard.up("w");
  await click(b, "Pause");
  await click(b, "Main Menu");
  await expect(a.locator("[data-peer]")).toHaveCount(0);
  await click(a, "Pause");
  await click(a, "Main Menu");
  await a.route("**/matchmake/**", (route) => route.abort());
  await click(a, "Multiplayer");
  await a.getByLabel("Nickname").fill("Offline");
  await click(a, "Create Room");
  await expect(a.locator(".online [role=alert]")).toContainText(
    "Server unavailable",
  );
  await click(a, "Return to Main Menu");
  await click(a, "Practice");
  await expect(
    a.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible({ timeout: 20000 });
  console.log(
    "Two-session lobby, reconnect, migration and offline practice passed",
  );
} finally {
  await browser.close();
}
