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
  const config = await manifest.json();
  expect(config.display).toBe("standalone");
  expect(config.related_applications).toContainEqual({
    platform: "webapp",
    url: "/manifest.webmanifest",
  });
  const phone = await browser.newPage({
    userAgent: "Android",
    viewport: { width: 720, height: 390 },
    hasTouch: true,
  });
  await phone.addInitScript(() => {
    localStorage.setItem("rumbarangay.install.dismissed.v1", "1");
    Object.defineProperty(navigator, "getInstalledRelatedApps", {
      value: async () => {
        if (sessionStorage.uninstalled) return [];
        return [
          {
            platform: "webapp",
            url: location.origin + "/manifest.webmanifest",
          },
        ];
      },
    });
  });
  await phone.goto(url);
  await expect(phone.locator(".pwaInstall")).toBeVisible({ timeout: 20000 });
  await expect(phone.locator(".installStart")).toHaveCount(0);
  await phone.evaluate(() => sessionStorage.setItem("uninstalled", "1"));
  await phone.reload();
  await expect(phone.locator(".installStart")).toBeVisible({ timeout: 20000 });
  await phone.close();
  console.log("PASS installed Android browser, uninstall, legacy flag");
  for (const mode of ["desktop", "android", "ios", "messenger", "standalone"]) {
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
      if (m !== "desktop")
        Object.defineProperty(navigator, "userAgent", {
          value:
            m === "ios"
              ? "iPhone"
              : m === "messenger"
                ? "Android FBAN/Messenger"
                : "Android",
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
    const install = p.locator(".pwaInstall"),
      welcome = p.locator(".installStart");
    if (mode === "desktop" || mode === "standalone") {
      await expect(p.locator(".pwaUpdate")).toBeVisible({ timeout: 20000 });
      await expect(install).toHaveCount(0);
      await expect(welcome).toHaveCount(0);
    } else {
      await expect(welcome).toBeVisible({ timeout: 20000 });
      if (mode === "messenger")
        await expect(welcome).toContainText("external browser");
      await p.setViewportSize({ width: 390, height: 844 });
      await expect(welcome.locator(".startContinue")).toBeInViewport();
      await p.setViewportSize({ width: 667, height: 375 });
      await welcome.locator(".startPrimary").click();
      await expect(welcome).toContainText(
        mode === "ios" ? "In Safari" : "In Chrome",
      );
      await welcome.locator(".startContinue").click();
      await expect(install).toBeVisible({ timeout: 20000 });
      await p.reload();
      await expect(install).toBeVisible({ timeout: 20000 });
      await expect(welcome).toHaveCount(0);
      if (mode === "android") {
        await p.evaluate(() => {
          const e = new Event("beforeinstallprompt");
          e.prompt = async () =>
            window.dispatchEvent(new Event("appinstalled"));
          window.dispatchEvent(e);
        });
        await install.click();
        await welcome.locator(".startPrimary").click();
        await expect(welcome).toHaveCount(0);
        await expect(install).toBeVisible();
        await p.reload();
        await expect(welcome).toBeVisible({ timeout: 20000 });
        for (const outcome of ["dismissed", "error", "stalled", "accepted"]) {
          await p.evaluate((outcome) => {
            const e = new Event("beforeinstallprompt");
            e.prompt = async () => {
              if (outcome === "stalled") return new Promise(() => {});
              if (outcome === "error") throw Error("Unavailable");
              return { outcome };
            };
            window.dispatchEvent(e);
          }, outcome);
          await welcome.locator(".startPrimary").click();
          if (outcome !== "accepted") {
            await expect(welcome).toContainText("Open in app");
            await expect(welcome.locator(".startContinue")).toBeEnabled();
          }
        }
        await expect(install).toBeVisible({ timeout: 20000 });
      }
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
