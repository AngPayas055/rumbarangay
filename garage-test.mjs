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
        : { width: 1050, height: 630 },
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => d.accept());
    p.setDefaultTimeout(15000);
    const click = async (name) => {
      const b = p.getByRole("button", {
        name,
        exact: typeof name === "string",
      });
      if (mobile) await b.tap();
      else await b.click();
    };
    const shot = (name) =>
      p.screenshot({
        path: process.env.TEMP + "/garage-" + name + mobile + ".jpg",
      });
    await p.addInitScript(() => {
      window.voices = 0;
      const native = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.loop && this.buffer.duration < 30) {
          window.voices++;
          this.addEventListener("ended", () => window.voices--, { once: true });
        }
        return native.apply(this, args);
      };
    });
    await p.goto(process.env.GAME_URL || "http://localhost:3000");
    if (mobile) await click("Continue without fullscreen");
    await click("Garage");
    await expect(p.locator(".garage h1")).toHaveText("Agila");
    const table = p.locator(".turntable");
    const before = await table.screenshot();
    await p.waitForTimeout(360);
    expect(before.equals(await table.screenshot())).toBe(false);
    if (mobile) {
      const c = await p.context().newCDPSession(p);
      for (const [type, x] of [
        ["touchStart", 100],
        ...Array.from({ length: 12 }, (_, i) => ["touchMove", 100 + 12 * i]),
        ["touchEnd", 0],
      ]) {
        await p.waitForTimeout(28);
        await c.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: x ? [{ x, y: 130, id: 1 }] : [],
        });
      }
      await c.detach();
      await p.waitForTimeout(350);
    } else {
      await p.mouse.move(100, 200);
      await p.mouse.down();
      await p.mouse.move(250, 200, { steps: 8 });
      await p.mouse.up();
    }
    for (const model of ["Kidlat", "Bagwis", "Buhawi", "Agila", "Alon"]) {
      await click(model);
      await expect(p.locator(".garage h1")).toHaveText(model);
      await p.waitForTimeout(160);
      await shot(model);
    }
    await click(/Engine preview/);
    await p.waitForFunction(() => window.voices === 2);
    const paint = { body: "#b724ef", accent: "#21de41", spoiler: "#ff1682" };
    for (const [key, color] of Object.entries(paint))
      await p.getByLabel(key, { exact: true }).fill(color);
    await shot("colors");
    await p.waitForFunction(() => window.voices === 0);
    await click("Select Kart");
    await p.reload();
    await expect(p.locator(".openGarage")).toContainText("Alon");
    await click("Garage");
    for (const [key, color] of Object.entries(paint))
      await expect(p.getByLabel(key, { exact: true })).toHaveValue(color);
    await click("Kidlat");
    await click("Return to Main Menu");
    await expect(p.locator(".openGarage")).toContainText("Alon");
    await click("San Juanico Rush");
    for (const mode of ["Practice", "Quick Race", "Time Trial"]) {
      await click(mode);
      await expect(p.locator(".minimap")).toBeVisible();
      if (mode === "Quick Race")
        await expect(p.locator("[data-racer]")).toHaveCount(7);
      await p.waitForTimeout(850);
      await shot(mode);
      // Verify the player spoiler is actually painted in the rendered frame.
      const frame = await p.locator("canvas").first().screenshot();
      const pixels = await p.evaluate(async (png) => {
        const image = new Image();
        image.src = "data:image/png;base64," + png;
        await image.decode();
        const canvas = document.createElement("canvas");
        const w = (canvas.width = image.width),
          h = (canvas.height = image.height);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0);
        const data = ctx.getImageData(
          w * 0.25,
          h * 0.5,
          w * 0.5,
          h * 0.45,
        ).data;
        let count = 0;
        for (let i = 0; i < data.length; i += 4)
          if (
            data[i] > 175 &&
            data[i + 1] < 70 &&
            data[i + 2] > 70 &&
            data[i + 2] < 180
          )
            count++;
        return count;
      }, frame.toString("base64"));
      expect(pixels).toBeGreaterThan(100);
      await click("Pause");
      await click("Main Menu");
    }
    expect(errors).toEqual([]);
    console.log(mobile ? "Touch" : "Desktop", "Garage passed");
    await p.close();
  }
} finally {
  await browser.close();
}
