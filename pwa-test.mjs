import { chromium, expect } from "@playwright/test";
const url = process.env.GAME_URL || "http://127.0.0.1:3197";
const browser = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const version = await (await fetch(url + "/version")).json();
  const manifest = await fetch(url + "/manifest.webmanifest");
  expect(manifest.headers.get("content-type")).toContain(
    "application/manifest+json",
  );
  expect((await manifest.json()).display).toBe("standalone");
  for (const mode of ["desktop", "android", "ios", "standalone"]) {
    const p = await browser.newPage({
      viewport: {
        width: mode === "desktop" ? 1280 : 667,
        height: mode === "desktop" ? 720 : 375,
      },
      hasTouch: mode !== "desktop",
    });
    await p.addInitScript((m) => {
      sessionStorage.setItem("rumbarangay.fullscreen.seen", "1");
      if (m === "standalone")
        Object.defineProperty(navigator, "standalone", { value: true });
      if (m === "ios" || m === "android")
        Object.defineProperty(navigator, "userAgent", {
          value: m === "ios" ? "iPhone" : "Android",
        });
      localStorage.setItem("pwa-check", "kept");
    }, mode);
    await p.route("**/version", (r) =>
      r.fulfill({
        json: { ...version, commit: "a".repeat(40), build: "999999" },
      }),
    );
    await p.goto(url);
    await expect(p.locator("link[rel=manifest]")).toHaveAttribute(
      "crossorigin",
      "use-credentials",
    );
    await expect(p.locator(".pwaUpdate")).toBeVisible({ timeout: 20000 });
    const install = p.locator(".pwaInstall");
    if (mode === "standalone") await expect(install).toHaveCount(0);
    else {
      await install.click();
      await expect(p.locator(".pwaPlatforms [aria-pressed=true]")).toHaveText(
        mode === "ios"
          ? "iPhone / iPad"
          : mode === "android"
            ? "Android"
            : "Desktop",
      );
      await p.getByText("Got it", { exact: true }).click();
      await p.evaluate(() => {
        const e = new Event("beforeinstallprompt");
        e.prompt = async () => window.dispatchEvent(new Event("appinstalled"));
        window.dispatchEvent(e);
      });
      await install.click();
      await expect(install).toHaveCount(0);
    }
    if (mode === "desktop") {
      await p.context().addCookies([{ name: "dummy", value: "keep", url }]);
      await Promise.all([
        p.waitForEvent("load"),
        p.locator(".pwaUpdate").click(),
      ]);
      expect(await p.evaluate(() => localStorage.getItem("pwa-check"))).toBe(
        "kept",
      );
      expect(
        (await p.context().cookies()).some((c) => c.name === "dummy"),
      ).toBe(true);
      await p.getByRole("button", { name: "Practice", exact: true }).click();
      await expect(p.locator(".pwaUpdate")).toHaveCount(0);
    }
    console.log("PASS", mode);
    await p.close();
  }
} finally {
  await browser.close();
}
