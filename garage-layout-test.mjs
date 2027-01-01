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
              history: [],
              xp: 125,
              gold: 25,
              owned: [],
              catalog: [
                {
                  id: "test",
                  kind: "wheels",
                  title: "Manila Gold",
                  minimum: 1,
                  price: 25,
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
    await p.getByRole("button", { name: "Garage", exact: true }).click();
    await expect(p.locator(".pitBalance")).toContainText("25 GOLD");
    for (const tab of ["wheels", "skin", "avatar", "history"]) {
      await p
        .locator(".pitTabs button")
        .getByText(tab, { exact: true })
        .click();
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
