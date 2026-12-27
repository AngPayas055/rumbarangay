import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const mobile of [false, true]) {
    const p = await browser.newPage({
      hasTouch: mobile,
      viewport: mobile
        ? { width: 667, height: 375 }
        : { width: 1100, height: 650 },
    });
    p.on("dialog", (d) => d.accept());
    p.on("pageerror", console.error);
    await p.goto(process.env.GAME_URL || "http://localhost:3049");
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    if (mobile) await click("Continue without fullscreen");
    await click("Settings");
    await p.getByLabel("Auto-accelerate").uncheck();
    await click("Done");
    await click("Time Trial");
    await expect(p.locator(".lights")).toHaveText("3");
    await expect(p.locator(".minimap circle")).toHaveCount(15);
    if (!mobile) await p.keyboard.down("w");
    await expect(p.locator(".lights")).toHaveText("2");
    await expect(p.locator("section b")).toHaveText("0");
    await expect(p.locator(".timing time").first()).toHaveText("00:00.000");
    await expect(p.locator(".lights")).toHaveText("1");
    await expect(p.locator(".lights")).toHaveText("GO!");
    if (!mobile) {
      await expect(p.locator("section b")).toHaveText(/[1-9]/);
      await expect(p.locator(".timing")).toContainText("GATE 2/15", {
        timeout: 8000,
      });
      await p.keyboard.up("w");
      await p.keyboard.press("r");
      await expect(p.locator(".warning")).toContainText("Recovered");
      await expect(p.locator(".timing")).toContainText("GATE 2/15");
      await expect(p.locator("section b")).toHaveText("0");
      await p.keyboard.down("s");
      await expect(p.locator(".warning")).toHaveText("WRONG WAY");
      await p.keyboard.up("s");
    } else {
      await click("Enter fullscreen");
      await expect(p.locator(".pad")).toHaveCount(6);
      await click("Exit fullscreen");
      await p.setViewportSize({ width: 375, height: 667 });
      await expect(p.locator(".rotate")).toBeVisible();
      await p.setViewportSize({ width: 667, height: 375 });
    }
    await click("Pause");
    await click("Restart Race");
    await expect(p.locator(".lights")).toHaveText("3");
    await click("Pause");
    await click("Main Menu");
    await click("Practice");
    await expect(p.locator(".timing")).toHaveCount(0);
    await expect(p.locator(".minimap circle")).toHaveCount(0);
    console.log(mobile ? "mobile" : "desktop", "passed");
    await p.close();
  }
} finally {
  await browser.close();
}
