// Run with a local Next frontend and freshly built backend. The child process
// accelerates real physics using AI inputs. No test commands enter the protocol.
import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const url = process.env.GAME_URL || "http://127.0.0.1:3000";
if (new URL(url).hostname !== "127.0.0.1") throw Error("Loopback only");
if (process.argv[2] === "local-server") {
  const require = createRequire(import.meta.url);
  const { Driving } = require("./backend/dist/backend/driving.js");
  const { Driver, navigation } = require("./backend/dist/game/driver.js");
  const tick = Driving.prototype.tick;
  Driving.prototype.tick = function () {
    this.path ??= navigation(this.track);
    this.pilots ??= new Map(
      this.frame.cars.map((car, i) => [
        car.id,
        { pilot: new Driver(i, "Hard", 15), delay: i * 1800 },
      ]),
    );
    for (let i = 0; i < 30 && !this.complete; i++) {
      for (const car of this.frame.cars) {
        const { pilot, delay } = this.pilots.get(car.id);
        if (this.frame.tick < delay) continue;
        this.accept(car.id, {
          run: this.frame.run,
          seq: car.ack + 1,
          reset: false,
          input: pilot.drive(car.kart, this.path, []),
        });
      }
      tick.call(this);
    }
    return this.frame;
  };
  require("./backend/dist/backend/server.js");
} else {
  const server = spawn(
    process.execPath,
    [fileURLToPath(import.meta.url), "local-server"],
    {
      cwd: "backend",
      env: {
        ...process.env,
        FRONTEND_ORIGINS: url,
        BIND_ADDRESS: "127.0.0.1",
        PORT: process.env.TEST_RACE_PORT || "2567",
        ACCOUNTS_ENABLED: "0",
        GRACE_SECONDS: "1",
        TICK_HZ: "30",
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  let browser;
  try {
    await Promise.race([
      once(server.stdout, "data"),
      once(server, "exit").then(() => {
        throw Error("Local backend failed to start");
      }),
    ]);
    browser = await chromium.launch({
      channel: process.env.TEST_BROWSER || "msedge",
      args: ["--enable-unsafe-swiftshader"],
    });
    const click = (page, name) =>
      page.getByRole("button", { name, exact: true }).click();
    async function driver(name) {
      const page = await browser.newPage({
        viewport: { width: 960, height: 540 },
      });
      page.setDefaultTimeout(20000);
      page.on("pageerror", (error) => console.error(error));
      await page.goto(url);
      await click(page, "Multiplayer");
      await page.getByLabel("Nickname").fill(name);
      return page;
    }
    const a = await driver("Ana"),
      b = await driver("Ben");
    await click(a, "Create Room");
    const code = await a.locator(".online b").innerText();
    await b.getByLabel("Room code").fill(code);
    await click(b, "Join Room");
    await click(a, "Ready");
    await click(b, "Ready");
    await click(a, "Prepare race");
    await expect(a.getByText("Finished", { exact: true })).toBeVisible({
      timeout: 40000,
    });
    await expect(a.locator(".feed")).toContainText("Ben");
    await click(a, "Enter fullscreen");
    await click(a, "Minimize");
    await expect(a.locator(".onlineResults")).toBeHidden();
    await click(a, "Show standings");
    for (const page of [a, b]) {
      await expect(page.getByText("Race results", { exact: true })).toBeVisible(
        { timeout: 15000 },
      );
      const rows = page.locator(".onlineResults tbody tr");
      await expect(rows).toHaveCount(2);
      for (const [i, name] of ["Ana", "Ben"].entries()) {
        await expect(rows.nth(i).locator("td").first()).toHaveText(
          String(i + 1),
        );
        await expect(rows.nth(i)).toContainText(name);
        await expect(rows.nth(i).locator("td").last()).toHaveText(
          /^\d+:\d\d\.\d{3}$/,
        );
      }
    }
    await click(a, "Exit fullscreen");
    await click(a, "Ready for rematch");
    await click(b, "Back to lobby");
    await expect(b.locator(".online b")).toHaveText(code);
    await click(b, "Ready");
    await click(a, "Prepare race");
    await expect(a.locator(".netStatus")).toContainText("ms", {
      timeout: 30000,
    });
    await b.close();
    await expect(a.getByText("Race results", { exact: true })).toBeVisible({
      timeout: 30000,
    });
    const last = a.locator(".onlineResults tbody tr").last();
    await expect(last).toContainText("DNF");
    await expect(last).toContainText("Ben");
    await expect(last).toContainText("Disconnected");
    await click(a, "Back to lobby");
    await expect(a.locator(".driverRow")).toHaveCount(1);
    await expect(
      a.getByRole("button", { name: "Prepare race" }),
    ).toBeDisabled();
    console.log(
      "Two finishers, results, same-room rematch and disconnect DNF passed",
    );
  } finally {
    server.kill();
    await browser?.close();
  }
}
