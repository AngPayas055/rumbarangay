import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const touch of [false, true]) {
    const p = await browser.newPage({
      hasTouch: touch,
      viewport: { width: 844, height: 390 },
    });
    await p.goto(process.env.GAME_URL || "http://localhost:3045");
    if (touch) await p.getByText("Continue without fullscreen").click();
    await p.getByRole("button", { name: "Practice", exact: true }).click();
    await expect(p.locator("output")).toHaveText("", { timeout: 12000 });
    const key = p.keyboard;
    const speed = p.locator("section b");
    const fuel = () =>
      p.locator(".bar div").evaluate((el) => parseFloat(el.style.width));
    await key.down("ShiftRight");
    await expect(p.locator("section")).toContainText("NEED 6%");
    await key.up("ShiftRight");
    await key.down("w");
    await p.waitForFunction(
      () => Number(document.querySelector("section b").textContent) >= 95,
    );
    await key.down("Numpad0");
    await key.down("d");
    await p.waitForTimeout(400);
    await key.up("d");
    await p.waitForTimeout(350);
    await key.down("a");
    await p.waitForTimeout(850);
    await key.up("a");
    await key.up("Numpad0");
    await key.up("w");
    await key.press("r");
    await p.waitForTimeout(250);
    const before = await fuel();
    console.log("earned", before);
    expect(before).toBeGreaterThanOrEqual(6);
    await key.down("w");
    await expect(speed).toHaveText("166", { timeout: 7500 });
    const atActivation = await fuel();
    expect(atActivation).toBeGreaterThan(before);
    const c = await p.context().newCDPSession(p);
    if (touch) {
      await p.touchscreen.tap(420, 170);
      const r = await p.locator(".p5").boundingBox();
      await key.up("w");
      await c.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: r.x + r.width / 2, y: r.y + r.height / 2, id: 1 }],
      });
    } else await key.down("Numpad3");
    await p.waitForFunction(
      () =>
        Number(document.querySelector("section b").textContent) > 166 &&
        document.querySelector("output").textContent === "NITRO!",
      null,
      { timeout: 2200 },
    );
    console.log(
      touch ? "touch" : "keyboard",
      await speed.innerText(),
      "km/h",
      await fuel(),
      "remaining",
    );
    await expect.poll(fuel).toBeLessThan(atActivation);
    await p.close();
  }
} finally {
  await browser.close();
}
