import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const mode of [
    "enter",
    "reject",
    "standalone",
    "unsupported",
    "desktop",
  ]) {
    const p = await browser.newPage({
      hasTouch: mode !== "desktop",
      reducedMotion: "reduce",
      viewport:
        mode === "enter"
          ? { width: 320, height: 568 }
          : { width: 844, height: 390 },
    });
    await p.addInitScript((mode) => {
      // Manual throttle isolates input leakage from the fullscreen prompt.
      localStorage.setItem(
        "rumbarangay.settings",
        JSON.stringify({ autoGas: false }),
      );
      if (mode === "standalone")
        Object.defineProperty(navigator, "standalone", { value: true });
      if (mode === "unsupported")
        Object.defineProperty(document, "fullscreenEnabled", { value: false });
      if (mode === "reject")
        Element.prototype.requestFullscreen = () =>
          Promise.reject(Error("denied"));
    }, mode);
    await p.goto(process.env.GAME_URL || "http://localhost:3044");
    const dialog = p.getByRole("dialog"),
      highlight = p.locator(".fs-highlight");
    if (mode === "enter") {
      await expect(p.locator(".rotate")).toBeVisible();
      await expect(dialog).toBeHidden();
      await p.setViewportSize({ width: 568, height: 320 });
    }
    if (mode === "enter" || mode === "reject") {
      await expect(dialog).toBeVisible();
      await p.keyboard.down("w");
      await p.waitForTimeout(500);
      await p.keyboard.up("w");
      await p.getByText("ENTER FULLSCREEN", { exact: true }).click();
      if (mode === "enter") {
        await p.getByRole("button", { name: "Practice", exact: true }).click();
        await expect(p.getByLabel("Exit fullscreen")).toBeVisible();
        await expect(highlight).toHaveCount(0);
        await p.evaluate(() => document.exitFullscreen());
      } else {
        await expect(dialog.getByRole("status")).toBeVisible();
        await p.getByText("Continue without fullscreen").click();
        await p.getByRole("button", { name: "Practice", exact: true }).click();
      }
      await expect(highlight).toBeVisible();
      await expect(highlight).toHaveCSS("animation-name", "none");
      await expect(p.locator("section b")).toHaveText("0");
      await p.reload();
      await p.getByRole("button", { name: "Practice", exact: true }).click();
      await expect(highlight).toBeVisible();
    }
    if (mode !== "enter" && mode !== "reject") {
      const toggle = p.getByRole("button", { name: "Enter fullscreen" });
      await expect(toggle).toBeVisible();
      if (mode === "unsupported") {
        await toggle.click();
        await expect(p.locator("nav [role=status]")).toContainText(
          "Home Screen",
        );
      }
      await p.getByRole("button", { name: "Practice", exact: true }).click();
    }
    await expect(p.locator("output")).toHaveText("", { timeout: 12000 });
    await expect(dialog).toBeHidden();
    console.log(mode, "passed");
    await p.close();
  }
} finally {
  await browser.close();
}
