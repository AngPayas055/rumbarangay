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
    await p.goto(process.env.GAME_URL || "http://localhost:3000");
    if (mobile) await click("Continue without fullscreen");
    await click("San Juanico Rush");
    const shot = async (tag) =>
      p.screenshot({
        path: process.env.TEMP + "/quick-" + tag + mobile + ".jpg",
      });

    await expect(p.getByRole("button", { name: "Normal" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await shot("menu");
    await click("Quick Race");
    await expect(p.locator("[data-racer]")).toHaveCount(7, { timeout: 15000 });
    await expect(p.locator(".timing")).toContainText("POS 7/8");
    await shot("grid");
    await expect(p.locator(".lights")).toHaveText("GO!");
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
    const fps = await p.evaluate(async () => {
      const start = performance.now();
      let n = 0;
      while (performance.now() - start < 4800) {
        await new Promise(requestAnimationFrame);
        n++;
      }
      return (n * 1000) / (performance.now() - start);
    });
    console.log(
      mobile ? "touch" : "desktop",
      fps,
      await p.locator(".timing").innerText(),
    );
    await shot("race");
    await expect(p.locator("section b")).not.toHaveText("0");
    if (mobile)
      await c.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    else await p.keyboard.up("w");
    await click("Pause");
    await click("Restart Race");
    await expect(p.locator("[data-racer]")).toHaveCount(7);
    await expect(p.locator(".lights")).toHaveText("3");
    await click("Pause");
    await click("Main Menu");
    await click("Practice");
    await expect(p.locator(".minimap")).toBeVisible();
    await expect(p.locator("[data-racer]")).toHaveCount(0);
    await p.close();
  }
} finally {
  await browser.close();
}
