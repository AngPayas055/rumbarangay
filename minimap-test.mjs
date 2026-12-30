import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage();
  await p.goto(process.env.GAME_URL || "http://localhost:3047");
  await p.getByRole("button", { name: "Settings", exact: true }).click();
  await p.getByLabel("Auto-accelerate").uncheck();
  await p.getByRole("button", { name: "Done", exact: true }).click();
  await p.getByRole("button", { name: "Practice", exact: true }).click();
  const map = p.locator(".minimap"),
    arrow = map.locator(":scope > path");
  await expect(arrow).toHaveAttribute("transform", /rotate\(0\)/);
  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
    [800, 450],
  ]) {
    await p.setViewportSize({ width, height });
    const box = await map.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(179);
    expect(box.width).toBeLessThanOrEqual(220);
    expect(box.y + box.height).toBeLessThan(
      (await p.locator("section").boundingBox()).y,
    );
    expect(box.y).toBeGreaterThan(
      (await p.locator("nav").boundingBox()).y + 44,
    );
  }
  const pose = () => arrow.getAttribute("transform");
  const start = await pose();
  await p.keyboard.down("w");
  await expect.poll(pose).not.toEqual(start);
  await p.waitForTimeout(1350);
  await p.keyboard.down("Numpad0");
  await p.keyboard.down("d");
  await expect(p.locator("output")).toContainText("DRIFT");
  await expect(arrow).not.toHaveAttribute("transform", /rotate\(0\)/);
  const drift = await pose();
  await p.keyboard.up("w");
  await p.keyboard.up("Numpad0");
  await p.keyboard.up("d");
  await p.keyboard.press("r");
  await expect.poll(pose).not.toEqual(drift);
  await expect(p.locator("section b")).toHaveText("0");
  console.log(
    "Desktop layout, driving, drift, reset",
    start,
    drift,
    await pose(),
  );
} finally {
  await browser.close();
}
