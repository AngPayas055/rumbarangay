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
        : { width: 960, height: 540 },
    });
    p.setDefaultTimeout(12000);
    p.on("dialog", (d) => d.accept());
    p.on("pageerror", console.error);
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 300));
    });
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    await p.goto(process.env.GAME_URL || "http://localhost:3053");
    if (mobile) await click("Continue without fullscreen");
    await click("San Juanico Rush");
    const shot = async (tag) =>
      p.screenshot({
        path: process.env.TEMP + "/rush-" + tag + mobile + ".jpg",
      });
    await shot("menu");
    await click(mobile ? "Time Trial" : "Practice");
    await p.waitForTimeout(1700);
    await shot("start");
    await expect(p.locator(".minimap")).toBeVisible();
    if (mobile) {
      await expect(p.locator(".minimap circle")).toHaveCount(1);
      await expect(p.locator(".timing")).toContainText("LAP 1/1");
      await expect(p.locator(".lights")).toHaveText("GO!");
      await click("Enter fullscreen");
      await click("Exit fullscreen");
    }
    const c = await p.context().newCDPSession(p);
    if (mobile) {
      const gas = await p.locator(".p3").boundingBox();
      await c.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [
          { x: gas.x + gas.width / 2, y: gas.y + gas.height / 2, id: 1 },
        ],
      });
    } else await p.keyboard.down("w");
    await expect(p.locator("section b")).toHaveText("166", { timeout: 8000 });
    await p.waitForTimeout(1900);
    await shot("road");
    await expect(p.locator("section b")).toHaveText("166");
    if (mobile)
      await expect(p.locator(".timing")).toContainText(/Progress\s*[1-9]\d*%/i);
    if (mobile)
      await c.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    else await p.keyboard.up("w");
    console.log(mobile, await p.locator("section").innerText());
    await click("Pause");
    await click("Main Menu");
    await click("Practice Circuit");
    await click("Practice");
    await expect(p.locator("header")).toContainText(/practice circuit/i);
    await expect(p.locator(".minimap path").first()).toHaveAttribute(
      "stroke-width",
      "6",
    );
    await p.waitForTimeout(700);
    await expect(p.locator("canvas")).toBeVisible();
    await p.close();
  }
} finally {
  await browser.close();
}
