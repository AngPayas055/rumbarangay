import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => d.accept());
  await p.addInitScript(() => {
    const report = (window.monitor = {
      music: [],
      contexts: 0,
      active: 0,
      decoded: 0,
      stereo: 0,
      peak: 0,
      starts: 0,
    });
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(...args) {
        super(...args);
        report.contexts++;
      }
      async decodeAudioData(data) {
        const result = await super.decodeAudioData(data);
        report.decoded++;
        return result;
      }
      createStereoPanner() {
        report.stereo++;
        return super.createStereoPanner();
      }
      createBufferSource() {
        const source = super.createBufferSource(),
          start = source.start.bind(source);
        source.start = (...args) => {
          const duration = source.buffer.duration;
          if (duration >= 30) {
            report.music.push([duration, source.loop, source.loopStart]);
            source.addEventListener("ended", () => {
              report.music.splice(
                report.music.findIndex(([d]) => d === duration),
                1,
              );
            });
          }
          report.starts++;
          report.active++;
          report.peak = Math.max(report.peak, report.active);
          source.addEventListener("ended", () => report.active--, {
            once: true,
          });
          return start(...args);
        };
        return source;
      }
    };
  });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const stats = () => p.evaluate(() => window.monitor);
  const shot = (name) =>
    p.screenshot({ path: process.env.TEMP + "/quick-" + name + ".jpg" });
  await p.goto(process.env.GAME_URL || "http://localhost:3000");
  await expect(
    p.getByRole("button", { name: "San Juanico Rush" }),
  ).toBeVisible();
  expect((await stats()).contexts).toBe(0);
  await click("San Juanico Rush");
  await p.waitForFunction(() => window.monitor.decoded === 17);
  const checkMusic = async (duration) =>
    expect
      .poll(async () => (await stats()).music)
      .toEqual([[duration, true, 0.05]]);
  await checkMusic(60);
  await click("Quick Race");
  await checkMusic(120);
  await expect(p.locator(".lights")).toHaveText("GO!", { timeout: 15000 });
  expect((await stats()).stereo).toBe(3);
  await p.keyboard.down("w");
  await p.waitForFunction(
    () => parseFloat(document.querySelector(".bar div").style.width) >= 7,
  );
  await p.keyboard.down("ShiftLeft");
  await expect(p.locator("output")).toHaveText("NITRO!");
  await shot("boost");
  await p.keyboard.up("ShiftLeft");
  await p.keyboard.down("d");
  await p.keyboard.down("Space");
  await p.waitForTimeout(470);
  await shot("smoke");
  await p.keyboard.up("d");
  await p.keyboard.up("Space");
  await p.keyboard.up("w");
  await click("Pause");
  await p.waitForTimeout(400);
  expect((await stats()).active).toBe(1);
  await p.getByText("Audio & effects", { exact: true }).click();
  await expect(p.getByRole("slider", { name: "Music" })).toHaveValue("35");
  await p.getByRole("slider", { name: "Music" }).fill("23");
  await p.getByLabel("Mute audio").check();
  await p.getByRole("slider", { name: "Engine" }).fill("29");
  await p.getByLabel("Camera shake").uncheck();
  await p.getByLabel("Speed lines").uncheck();
  await p.getByLabel("Particle effects").uncheck();
  await shot("settings");
  await click("Restart Race");
  await expect(p.locator(".lights")).toHaveText("3");
  await expect(p.locator(".rush")).toHaveCount(0);
  await click("Pause");
  await click("Main Menu");
  await p.waitForTimeout(400);
  expect((await stats()).active).toBe(1);
  await checkMusic(60);
  console.log("Audio voices", await stats());
  await p.reload();
  await click("Practice");
  await click("Pause");
  await p.getByText("Audio & effects", { exact: true }).click();
  await expect(p.getByRole("slider", { name: "Music" })).toHaveValue("23");
  await expect(p.getByLabel("Mute audio")).toBeChecked();
  await expect(p.getByRole("slider", { name: "Engine" })).toHaveValue("29");
  await expect(p.getByLabel("Speed lines")).not.toBeChecked();
  await p.getByLabel("Mute audio").uncheck();
  expect(errors).toEqual([]);
} finally {
  await browser.close();
}
