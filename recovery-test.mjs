import { chromium, expect, devices } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { Client } from "colyseus.js";
import {
  origin,
  api,
  username,
  password,
  registration,
  post,
  getLink,
} from "./account-fixture.mjs";
await post("register", registration, "", 201);
await post("verify", { token: await getLink("verify") });
const profile = await mkdtemp(join(tmpdir(), "rum-recovery-"));
const launch = (options) =>
  chromium.launchPersistentContext(profile, {
    headless: true,
    ...options,
    channel: process.env.TEST_BROWSER || "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
let peer, browser;
try {
  browser = await launch({ viewport: { width: 1100, height: 680 } });
  const host = browser.pages()[0];
  await host.goto(origin);
  await host.locator(".accountEntry").click();
  await click(host, "Enter fullscreen");
  await expect(host.getByLabel("Exit fullscreen")).toBeVisible();
  await host.locator('input[name="login"]').fill(username);
  await host.locator('input[name="password"]').fill(password);
  await host.locator(".accountSubmit").click();
  await host.locator(".dismissAccount").click();
  await expect(host.locator(".accountEntry")).toContainText(username);
  await click(host, "Settings");
  await expect(host.getByLabel("Exit fullscreen")).toBeVisible();
  await click(host, "Done");
  await click(host, "Multiplayer");
  await expect(host.getByLabel("Exit fullscreen")).toBeVisible();
  await click(host, "Create Room");
  await expect(host.getByLabel("Exit fullscreen")).toBeVisible();
  const code = await host.locator(".online b").innerText();
  peer = await new Client(api.replace("http", "ws")).joinById(code, {
    nickname: "Other",
    kart: {
      model: "Agila",
      paint: { body: "111111", accent: "222222", spoiler: "333333" },
    },
  });
  let lobby, car;
  peer.onMessage("lobby", (s) => {
    lobby = s;
    if (s.preparing && !s.driving && !s.loaded)
      peer.send("command", { type: "loaded", run: s.run });
  });
  peer.onMessage("frame", (f) => {
    car = f.cars.find((c) => c.id !== peer.sessionId);
  });
  peer.send("command", { type: "ready", ready: true });
  await click(host, "Ready");
  await click(host, "Prepare race");
  const driving = async (p) =>
    await expect(p.locator(".netStatus")).toContainText("ms", {
      timeout: 30000,
    });
  await driving(host);
  expect(lobby.grace).toBe(60);
  await click(host, "Exit fullscreen");
  await expect.poll(() => car?.ack, { timeout: 20000 }).toBeGreaterThan(20);
  const seat = car.id;
  async function resume(p) {
    await click(p, "Rejoin Race");
    await driving(p);
    const ack = car.ack;
    await expect
      .poll(() => car.ack, { timeout: 10000 })
      .toBeGreaterThan(ack + 3);
    expect(car.id).toBe(seat);
    expect(lobby.players.length).toBe(2);
  }
  await host.reload();
  await resume(host);
  console.log("Desktop refresh retained seat and resumed input");
  await browser.close();
  await expect
    .poll(() => lobby.players.find((x) => x.id === seat)?.online)
    .toBe(false);
  const position = [car.kart.x, car.kart.z, car.ack];
  browser = await launch({
    ...devices["Pixel 5 landscape"],
    viewport: { width: 740, height: 360 },
    isMobile: true,
    hasTouch: true,
  });
  const phone = browser.pages()[0];
  await phone.goto(origin);
  await click(phone, "Continue without fullscreen");
  await expect(phone.getByText("Rejoin Race", { exact: true })).toBeVisible();
  expect([car.kart.x, car.kart.z, car.ack]).toEqual(position);
  // Exercise the entire beta grace period when requested, including the
  // interval beyond the old 45-second timeout.
  if (process.env.TEST_EXPIRY === "1") {
    await phone.waitForTimeout(46000);
    await expect(phone.getByText("Rejoin Race", { exact: true })).toBeVisible();
    await expect.poll(() => lobby.players.length, { timeout: 18000 }).toBe(1);
    await expect(phone.getByText("Rejoin Race", { exact: true })).toHaveCount(
      0,
    );
    expect(
      lobby.race.results.filter(
        (r) => r.id === seat && r.dnf === "Disconnected",
      ),
    ).toHaveLength(1);
    console.log("Expired seat disappeared with one DNF");
  } else {
    await resume(phone);
    await click(phone, "Enter fullscreen");
    await click(phone, "Exit fullscreen");
    await driving(phone);
    await click(phone, "Pause");
    await click(phone, "Main Menu");
    await click(phone, "Leave Room");
    await expect.poll(() => lobby.players.length).toBe(1);
    await phone.reload();
    await expect(phone.locator(".accountEntry")).toContainText(username);
    await expect(phone.getByText("Rejoin Race", { exact: true })).toHaveCount(
      0,
    );
    console.log(
      "Mobile cold start, frozen position, fullscreen and explicit retirement passed",
    );
  }
} finally {
  await peer?.leave();
  await browser?.close();
  if (dirname(resolve(profile)) !== resolve(tmpdir()))
    throw Error("Unexpected test profile path");
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
