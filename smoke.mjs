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
  await p.goto("http://localhost:3041");
  await p.waitForTimeout(2200);
  console.log(await p.locator("body").innerText());
  await p.screenshot({ path: "view.jpg" });
  const c = await p.context().newCDPSession(p);
  const send = (type, touchPoints) =>
    c.send("Input.dispatchTouchEvent", { type, touchPoints });
  const gas = { x: 725, y: 380, id: 1 };
  await send("touchStart", [gas]);
  await p.waitForTimeout(1900);
  await send("touchStart", [
    gas,
    { x: 85, y: 380, id: 2 },
    { x: 115, y: 290, id: 3 },
  ]);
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
