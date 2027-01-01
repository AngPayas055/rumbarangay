import { chromium, expect } from "@playwright/test";
const b = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const [width, height] of [
    [1900, 900],
    [854, 390],
    [667, 375],
  ]) {
    const p = await b.newPage({
      viewport: { width, height },
      hasTouch: width < 1000,
    });
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/account/**", (r) =>
      r.fulfill({
        json: r.request().url().endsWith("/me")
          ? {
              enabled: true,
              profile: { username: "Tester", best: {}, recent: [] },
            }
          : {
              revision: 0,
              displayName: "Manila Pilot",
              history: [],
              xp: 125,
              gold: 25,
              owned: [],
              catalog: [
                {
                  id: "sun",
                  kind: "wheels",
                  title: "Manila Gold",
                  minimum: 1,
                  price: 25,
                  available: true,
                },
                {
                  id: "flag",
                  kind: "skin",
                  title: "Bayan Stripes",
                  minimum: 3,
                  price: 125,
                  available: true,
                },
                {
                  id: "storm",
                  kind: "avatar",
                  title: "Storm Pilot",
                  minimum: 2,
                  price: 100,
                  available: true,
                },
              ],
            },
        headers: {
          "Access-Control-Allow-Origin": new URL(
            process.env.GAME_URL || "http://127.0.0.1:3197",
          ).origin,
          "Access-Control-Allow-Credentials": "true",
        },
      }),
    );
    await p.goto(process.env.GAME_URL || "http://127.0.0.1:3197");
    if (width < 1000)
      await p.getByText("Continue without fullscreen", { exact: true }).click();
    await expect(p.locator(".menuName")).toHaveText("Manila Pilot");
    await expect(p.locator(".menuBalance")).toContainText("25 GOLD");
    await p.locator(".accountEntry").click();
    await expect(p.getByLabel("Display name", { exact: true })).toHaveValue(
      "Manila Pilot",
    );
    await p.getByRole("button", { name: "Close account" }).click();
    await p.locator(".menuShop").click();
    await expect(p.locator(".bayTitle")).toContainText("SHOP");
    await p.locator(".previewItem").click();
    await expect(p.locator(".trialStop")).toContainText("Manila Gold");
    await expect(p.getByText("Select Kart", { exact: true })).toBeDisabled();
    await p.locator(".trialStop").click();
    await p.getByText("Return to Main Menu").click();
    await p.getByRole("button", { name: "Garage", exact: true }).click();
    await expect(p.locator(".pitBalance")).toContainText("25 GOLD");
    await p.locator(".previewItem").click();
    await expect(p.locator(".trialStop")).toBeVisible();
    for (const tab of ["wheels", "skin", "avatar", "history"]) {
      await p
        .locator(".pitTabs button")
        .getByText(tab, { exact: true })
        .click();
      if (tab !== "history") {
        await p.locator(".previewItem").click();
        await expect(p.locator(".trialStop")).toBeVisible();
        await expect(p.locator(".pitBalance")).toContainText("25 GOLD");
      }
      expect(
        await p.evaluate(() => {
          const el = (s) => document.querySelector(s),
            rect = (s) => el(s).getBoundingClientRect();
          return (
            rect(".pitShop").left >= rect(".garagePanel").left &&
            rect(".pitShop").bottom <= rect(".ratings").top &&
            rect(".pitTabs").top >= rect(".pitShop").top &&
            el(".garageContent").scrollWidth <=
              el(".garageContent").clientWidth + 1 &&
            rect(".garageContent").bottom <= rect(".garageActions").top + 1 &&
            rect(".pitBalance").bottom <= rect(".lineup").top
          );
        }),
      ).toBe(true);
    }
    expect(errors).toEqual([]);
    console.log("PASS", width, height);
    await p.close();
  }
} finally {
  await b.close();
}
