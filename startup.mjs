import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const mode of ["blocked", "engine", "timeout"]) {
    const p = await browser.newPage({ viewport: { width: 640, height: 320 } });
    await p.addInitScript((mode) => {
      if (sessionStorage.retried) return;
      sessionStorage.retried = "yes";
      let calls = 0;
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (type.includes("webgl")) {
          if (mode === "blocked") return null;
          if (mode === "engine" && this.isConnected && ++calls > 1)
            throw Error("forced engine failure");
        }
        return original.call(this, type, ...args);
      };
      if (mode === "timeout") {
        const timer = window.setTimeout;
        window.setTimeout = (fn, delay, ...args) =>
          timer(fn, delay === 30000 ? 0 : delay, ...args);
        window.requestAnimationFrame = () => 1;
      }
    }, mode);
    await p.goto(process.env.GAME_URL || "http://localhost:3042");
    await expect(p.locator("main").getByRole("alert")).toBeVisible();
    console.log(mode, await p.locator("h1").innerText());
    await p.getByRole("button", { name: "Retry" }).click();
    await p.getByRole("button", { name: "Practice", exact: true }).click();
    await expect(p.locator("output")).toHaveText("", { timeout: 12000 });
    await p.keyboard.down("w");
    await expect(p.locator("section b")).toHaveText(/[1-9]/);
    await p.close();
  }
} finally {
  await browser.close();
}
