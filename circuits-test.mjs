import { chromium, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const cards = JSON.parse(readFileSync("game/circuit-cards.json", "utf8"));
const browser = await chromium.launch({
  channel: process.env.TEST_BROWSER || "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const mobile of [false, true]) {
    const p = await browser.newPage({
      ignoreHTTPSErrors: process.env.LOCAL_TEST_TLS === "1",
      hasTouch: mobile,
      viewport: mobile
        ? { width: 667, height: 375 }
        : { width: 960, height: 540 },
    });
    p.setDefaultTimeout(18000);
    const errors = [],
      requests = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => d.accept());
    p.on("request", (r) => {
      if (r.url().includes("/geo/")) requests.push(r.url().split("/").pop());
    });
    p.on("console", (m) => {
      if (m.type() === "error") console.error(m.text().slice(0, 230));
    });
    await p.addInitScript(() => {
      localStorage.setItem(
        "rumbarangay.garage",
        JSON.stringify({
          selected: "Alon",
          paints: {
            Alon: { body: "b724ef", accent: "21de41", spoiler: "ff1682" },
          },
        }),
      );
      window.buffers = 0;
      for (const key of ["createBuffer", "deleteBuffer"]) {
        const proto = WebGL2RenderingContext.prototype,
          fn = proto[key];
        proto[key] = function (...args) {
          window.buffers += key === "createBuffer" ? 1 : -1;
          return fn.apply(this, args);
        };
      }
    });
    const click = async (name) => {
      const button = p.getByRole("button", { name, exact: true });
      if (mobile) await button.tap();
      else await button.click();
    };
    const shot = (tag) =>
      p.screenshot({ path: process.env.TEMP + "/" + tag + mobile + ".jpg" });
    await p.goto(process.env.GAME_URL || "http://localhost:3000");
    if (mobile) await click("Continue without fullscreen");
    await expect(p.locator(".courses")).toBeVisible();
    expect(requests).toHaveLength(0);
    for (const t of cards.filter(
      (c) => !process.env.MAP || c.file === process.env.MAP,
    )) {
      await click(t.name);
      await shot("picker-" + t.file);
      for (const mode of process.env.MAP
        ? ["Quick Race"]
        : ["Quick Race", "Practice", "Time Trial"]) {
        const before = requests.length;
        await click(mode);
        await expect(p.locator(".minimap")).toBeVisible();
        await expect(p.locator("[data-racer]")).toHaveCount(
          mode === "Quick Race" ? 7 : 0,
        );
        expect(requests.slice(before)).toEqual([t.file + ".json"]);
        if (mode === "Quick Race") {
          await expect(p.locator(".lights")).toHaveText("GO!", {
            timeout: 20000,
          });
          await p.keyboard.down("w");
          const fps = await p.evaluate(async () => {
            let frames = 0;
            const t = performance.now();
            while (performance.now() - t < 2400) {
              await new Promise(requestAnimationFrame);
              frames++;
            }
            return Math.round((frames * 1000) / (performance.now() - t));
          });
          await p.keyboard.up("w");
          console.log(
            t.file,
            mobile ? "touch" : "desktop",
            fps,
            "FPS",
            await p.evaluate(() => window.buffers),
            "buffers",
          );
        } else await p.waitForTimeout(750);
        await shot(t.file + mode);
        const frame = await p.locator("canvas").first().screenshot();
        const painted = await p.evaluate(async (png) => {
          const im = new Image();
          im.src = "data:image/png;base64," + png;
          await im.decode();
          const c = document.createElement("canvas"),
            w = (c.width = im.width),
            h = (c.height = im.height);
          const ctx = c.getContext("2d");
          ctx.drawImage(im, 0, 0);
          const bytes = ctx.getImageData(
            w * 0.25,
            h * 0.5,
            w * 0.5,
            h * 0.45,
          ).data;
          // Lighting and FOV change in motion. Look for both custom hues
          // in the player footprint, including the lit face of the wing.
          let pink = 0,
            green = 0;
          for (let i = 0; i < bytes.length; i += 4) {
            const r = bytes[i],
              g = bytes[i + 1],
              b = bytes[i + 2];
            if (r > 175 && g < 70 && b > 85 && b < r * 0.9) pink++;
            if (g > 165 && r < 90 && b < 130) green++;
          }
          return { pink, green };
        }, frame.toString("base64"));
        expect(painted.pink).toBeGreaterThan(100);
        expect(painted.green).toBeGreaterThan(20);
        await click("Pause");
        await click("Main Menu");
        await expect(p.locator(".courses")).toBeVisible();
        await p.waitForTimeout(250);
        const count = await p.evaluate(() => window.buffers);
        console.log(mode, "menu buffers", count);
        expect(count).toBe(0);
        expect(errors).toEqual([]);
      }
    }
    await p.close();
  }
} finally {
  await browser.close();
}
