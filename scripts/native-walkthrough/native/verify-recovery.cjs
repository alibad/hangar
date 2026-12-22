// Simulate a transient media failure in one test browser. Never modify app assets.
const { chromium } = require(
  process.env.HOME + "/Code/GitHub/walkthrough-studio/node_modules/playwright",
);
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--mute-audio"],
  });
  try {
    const page = await browser.newPage();
    let tries = 0;
    await page.route("**/media/system/*.mp3", (route) =>
      ++tries === 1 ? route.abort() : route.continue(),
    );
    await page.goto("http://127.0.0.1:3370/open/system", {
      waitUntil: "domcontentloaded",
    });
    const guide = page.locator("hq-app-tour");
    const act = (name) => guide.locator('[data-act="' + name + '"]');
    await act("start").click({ timeout: 120000 });
    await page
      .locator('hq-app-tour[data-status=verified][data-step="0"]')
      .waitFor({ timeout: 32000 });
    assert(tries >= 2);
    console.log(
      "First MP3 failed, recovered with real narration and verified the chapter",
    );
    await page.mouse.click(9, 150);
    await act("resume").click();
    await page
      .locator('hq-app-tour[data-status=ready][data-step="0"]')
      .waitFor({ timeout: 30000 });
    assert.equal(page.context().pages().length, 1);
    await act("reset").click();
    await act("start").waitFor({ timeout: 30000 });
    console.log("Takeover, same-tab Resume and Reset passed");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
