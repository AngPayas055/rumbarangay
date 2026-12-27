import { chromium, expect } from "@playwright/test";
const b = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    hasTouch: true,
    viewport: { width: 800, height: 400 },
  });
  p.on("pageerror", console.error);
  const size = (width, height) => p.setViewportSize({ width, height });
  const button = (name) => p.getByRole("button", { name });
  const ready = () =>
    expect(p.locator("output")).toHaveText("", { timeout: 12000 });
  const url = process.env.GAME_URL || "http://localhost:3043";
  await p.goto(url);
  await p.getByRole("button", { name: "Continue without fullscreen" }).click();
  await p.getByRole("button", { name: "Practice", exact: true }).click();
  await ready();
  await expect(p.locator("section b")).toHaveText(/[1-9]/);
  const c = await p.context().newCDPSession(p);
  const manifest = await c.send("Page.getAppManifest");
  expect(manifest.errors).toEqual([]);
  expect(JSON.parse(manifest.data).display).toBe("standalone");
  for (const icon of JSON.parse(manifest.data).icons)
    expect(
      await p.evaluate(async (src) => {
        const i = new Image();
        i.src = src;
        await i.decode();
        return i.width;
      }, icon.src),
    ).toBe(parseInt(icon.sizes));
  console.log(
    "Manifest and icons",
    await c.send("Page.getInstallabilityErrors"),
  );
  for (const [w, h] of [
    [568, 320],
    [667, 375],
    [1024, 768],
    [844, 390],
  ]) {
    await size(w, h);
    await expect(p.locator(".pad")).toHaveCount(6);
    expect((await p.locator(".minimap").boundingBox()).x).toBeLessThan(w * 0.1);
    await expect(p.locator(".minimap")).toBeVisible();
    expect(
      await p.evaluate(() => {
        const boxes = Array.from(
          document.querySelectorAll("button,section,.minimap"),
          (el) => el.getBoundingClientRect(),
        );
        return boxes.every(
          (a, i) =>
            a.left >= 0 &&
            a.right <= innerWidth &&
            a.bottom <= innerHeight &&
            boxes
              .slice(i + 1)
              .every(
                (b) =>
                  a.right <= b.left ||
                  b.right <= a.left ||
                  a.top >= b.bottom ||
                  a.bottom <= b.top,
              ),
        );
      }),
    ).toBe(true);
  }
  console.log("Layouts passed");
  await button("Enter fullscreen").click();
  await expect(button("Exit fullscreen")).toBeVisible();
  await expect(p.locator(".minimap")).toBeVisible();
  await button("Pause").click();
  await button(/RESUME/).click();
  await button("Exit fullscreen").click();
  await expect(button("Enter fullscreen")).toBeVisible();
  console.log("Fullscreen passed");
  const point = async (code) => {
    const r = await p.locator(".p" + code).boundingBox();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, id: 1 };
  };
  const touch = (type, ...touchPoints) =>
    c.send("Input.dispatchTouchEvent", { type, touchPoints });
  const held = await Promise.all(
    [0, 3, 4, 5].map(async (n, i) => ({ ...(await point(n)), id: i + 1 })),
  );
  await touch("touchStart", ...held);
  await expect(p.locator("[data-held]")).toHaveCount(4);
  await touch("touchEnd");
  await touch("touchStart", await point(0));
  await touch("touchMove", await point(1));
  await expect(p.locator(".p1")).toHaveAttribute("data-held", "");
  await touch("touchEnd");
  await expect(p.locator("[data-held]")).toHaveCount(0);
  const portrait = async () => {
    await size(390, 844);
    await expect(p.locator(".rotate")).toBeVisible();
    await expect(p.locator(".pad")).toHaveCount(0);
    await expect(p.locator(".minimap")).toHaveCount(0);
    await size(844, 390);
  };
  await portrait();
  await ready();
  await button("Pause").click();
  await portrait();
  await expect(p.locator("article")).toBeVisible();
  for (const mode of ["High", "Auto", "Medium", "Low"])
    await p.locator("select").selectOption(mode);
  await expect
    .poll(() => p.locator("canvas").evaluate((el) => el.width))
    .toBe(548);
  await p.getByLabel("Show minimap").uncheck();
  await p.getByLabel("Show FPS").check();
  await p.getByLabel("Auto-accelerate").check();
  await button(/RESUME/).click();
  await expect(p.locator("section b")).toHaveText(/[1-9]/);
  await p.reload();
  await p.getByRole("button", { name: "Practice", exact: true }).click();
  await ready();
  await expect(p.locator(".minimap")).toHaveCount(0);
  await expect(p.locator("em")).toContainText("FPS");
  await expect(p.locator("section b")).toHaveText(/[1-9]/);
  console.log("Rotation, sliding, pause and preferences passed");
  await p.evaluate(() => {
    window.ext = document
      .querySelector("canvas")
      .getContext("webgl2")
      .getExtension("WEBGL_lose_context");
    window.ext.loseContext();
  });
  await expect(p.locator(".rotate")).toContainText("Restoring");
  await p.evaluate(() => window.ext.restoreContext());
  await ready();
  console.log("Restoration passed");
  await p.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.includes("webgl2") ? null : get.call(this, type, ...args);
    };
  });
  await p.reload();
  await p.getByRole("button", { name: "Practice", exact: true }).click();
  await ready();
  console.log("WebGL 1 passed");
} finally {
  await b.close();
}
