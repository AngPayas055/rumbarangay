import { expect } from "@playwright/test";
export async function checkAdmin(page, origin, driver) {
  await page.goto(origin + "/admin");
  const button = (name) => page.getByRole("button", { name, exact: true });
  for (const [width, height] of [
    [1366, 768],
    [844, 390],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(
      page.getByText("Player activity", { exact: true }),
    ).toBeVisible();
    for (const tab of [
      "Players",
      "Live rooms",
      "Reports",
      "Staff",
      "Notices",
      "Audit log",
      "Overview",
    ]) {
      await page.locator(".rcLinks button").filter({ hasText: tab }).click();
      await expect(
        page.getByRole("heading", { name: tab, level: 1 }),
      ).toBeVisible();
      await expect(page.locator(".controlHQ")).toHaveCount(1);
      if (
        await page
          .locator(".controlHQ")
          .evaluate((el) => el.scrollWidth > el.clientWidth + 1)
      )
        throw Error("Dashboard overflow " + width + " " + tab);
    }
  }
  await page.locator(".rcLinks button").filter({ hasText: "Players" }).click();
  await page.getByLabel("Username").fill(driver);
  await button("Search").click();
  await expect(page.getByText(/starts .* wins/)).toBeVisible();
  await expect(button("Ban")).toBeVisible();
  console.log("PASS dashboard desktop, landscape, portrait and player lookup");
}
