import { chromium, expect } from "@playwright/test";
const url = process.env.GAME_URL || "http://127.0.0.1:13001";
if (new URL(url).hostname !== "127.0.0.1") throw Error("Loopback only");
const browser = await chromium.launch({
  channel: process.env.TEST_BROWSER || "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 800, height: 400 },
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(url);
  await click("Continue without fullscreen");
  await click("Settings");
  await page.evaluate(() =>
    Object.defineProperty(DeviceOrientationEvent, "requestPermission", {
      configurable: true,
      value: async () => "denied",
    }),
  );
  await click("Enable tilt");
  await expect(page.locator(".settingsControls")).toContainText(
    "Permission denied",
  );
  await page.evaluate(() =>
    Object.defineProperty(DeviceOrientationEvent, "requestPermission", {
      value: async () => "granted",
    }),
  );
  await click("Enable tilt");
  for (const angle of [90, 270]) {
    await page.evaluate((angle) => {
      Object.defineProperty(screen.orientation, "angle", {
        configurable: true,
        value: angle,
      });
      window.dispatchEvent(
        new DeviceOrientationEvent("deviceorientation", { beta: 12 }),
      );
    }, angle);
    const meter = page.locator("meter");
    await expect
      .poll(
        async () =>
          Number(await meter.getAttribute("value")) * (angle === 90 ? 1 : -1),
      )
      .toBeGreaterThan(0.1);
    await click("Calibrate");
    await expect
      .poll(() =>
        page.evaluate(
          (angle) =>
            localStorage.getItem("rum.neutral." + (angle === 90 ? 1 : -1)),
          angle,
        ),
      )
      .toBe(angle === 90 ? "12" : "-12");
  }
  await expect(page.getByLabel("Auto-accelerate")).toBeChecked();
  await page.getByLabel("Auto-accelerate").uncheck();
  await page.getByLabel("Mirrored layout").check();
  await page.getByText("Action layout").click();
  await page.getByLabel("Brake position").selectOption("4");
  await page.getByLabel("Gas size").fill("80");
  await expect(page.getByLabel("Drift position")).toHaveValue("2");
  await page.getByLabel("Button size").fill("128");
  await page.getByText("Keyboard bindings").click();
  await page.getByText("KeyW", { exact: true }).click();
  await page.keyboard.press("ArrowUp");
  await page.getByText("ArrowUp", { exact: true }).click();
  await page.keyboard.press("g");
  await page.getByText("KeyA", { exact: true }).click();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText("ArrowLeft", { exact: true })).toBeVisible();
  await page.reload();
  await click("Settings");
  await expect(page.getByLabel("Auto-accelerate")).not.toBeChecked();
  await expect(page.getByLabel("Button size")).toHaveValue("128");
  await expect(page.getByLabel("Mirrored layout")).toBeChecked();
  await page.getByText("Keyboard bindings").click();
  await expect(page.getByText("KeyG", { exact: true })).toBeVisible();
  await click("Touch");
  await click("Done");
  await click("Practice");
  await expect(page.locator(".pads .p0")).toBeVisible();
  for (const [width, height] of [
    [568, 320],
    [844, 390],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const pads = [...document.querySelectorAll(".pad")].map((e) =>
            e.getBoundingClientRect(),
          );
          return (
            pads.length === 6 &&
            pads[0].left > pads[3].left &&
            pads.every(
              (p, i) =>
                p.width >= 44 &&
                pads
                  .slice(i + 1)
                  .every(
                    (q) =>
                      q.right <= p.left ||
                      p.right <= q.left ||
                      p.top >= q.bottom ||
                      q.top >= p.bottom,
                  ),
            )
          );
        }),
      )
      .toBe(true);
  }
  await page.keyboard.down("g");
  await expect(page.locator("section b")).toHaveText(/[1-9]/);
  await page.keyboard.up("g");
  await click("Pause");
  await click("Controls");
  await page.getByText("Keyboard bindings").click();
  await page.getByText("KeyG", { exact: true }).click();
  await page.keyboard.press("4");
  await expect(page.getByText("Digit4", { exact: true })).toBeVisible();
  await page.getByText("Digit4", { exact: true }).click();
  await page.evaluate(() =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k" })),
  );
  await expect(page.getByText("KeyK", { exact: true })).toBeVisible();
  await click("Reset to defaults");
  await expect(page.getByLabel("Button size")).toHaveValue("100");
  console.log(
    "Permission fallback, both calibration orientations, guest persistence, mirrored sizes, rebinding and reset passed",
  );
} finally {
  await browser.close();
}
