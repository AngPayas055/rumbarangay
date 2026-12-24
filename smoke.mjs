import { chromium } from "@playwright/test";
const b = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 800, height: 450 },
    hasTouch: true,
  });
  p.on("pageerror", console.error);
  p.on("console", (m) => console.log(m.text().slice(0, 180)));
  await p.goto(process.env.GAME_URL || "http://localhost:3041");
  await p.getByRole("button", { name: "Continue without fullscreen" }).click();
  await p.getByRole("button", { name: "Practice", exact: true }).click();
  await p.waitForTimeout(2200);
  console.log(await p.locator("body").innerText());
  await p.screenshot({ path: "view.jpg" });
  const c = await p.context().newCDPSession(p);
  const send = (type, touchPoints) =>
    c.send("Input.dispatchTouchEvent", { type, touchPoints });
  async function point(code, id) {
    const rect = await p.locator('[data-code="' + code + '"]').boundingBox();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, id };
  }
  const gas = await point("KeyW", 1);
  await send("touchStart", [gas]);
  await p.waitForTimeout(1900);
  await send("touchStart", [
    gas,
    await point("KeyA", 2),
    await point("Space", 3),
    await point("ShiftLeft", 4),
  ]);
  if ((await p.locator("[data-held]").count()) !== 4) throw Error("multitouch");
  await p.waitForFunction(
    () => document.querySelector("output").innerText.includes("DRIFT"),
    null,
    { timeout: 3000 },
  );
  console.log(await p.locator("output").innerText());
  await send("touchEnd", []);
  await p.keyboard.press("r");
  await p.keyboard.down("w");
  await p.waitForTimeout(1400);
  console.log(await p.locator("section").innerText());
  await p.keyboard.press("Escape");
  await p
    .getByText("RESUME", { exact: false })
    .first()
    .waitFor({ timeout: 2000 });
} finally {
  await b.close();
}
