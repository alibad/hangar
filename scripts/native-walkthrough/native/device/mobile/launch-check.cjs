const { chromium } = require(
  process.env.HOME + "/Code/GitHub/walkthrough-studio/node_modules/playwright",
);
const assert = require("node:assert/strict");
const [platform, ...keys] = process.argv.slice(2);
(async () => {
  const chrome = await chromium.launch({ channel: "chrome" });
  try {
    const page = await chrome.newPage();
    for (const key of keys) {
      const [id, role, lang] = key.split("/");
      await page.goto(
        "http://127.0.0.1:3370/?mobile=" +
          id +
          "&lang=" +
          lang +
          "&platform=" +
          platform +
          "&tour=" +
          role,
      );
      const response = page.waitForResponse(
        (r) => r.url().includes("/device/" + id + "?"),
        { timeout: 200000 },
      );
      await page.locator('[data-open="' + id + '"]').click();
      const r = await response;
      console.log(platform, key, r.status());
      assert.equal(r.status(), 204);
    }
  } finally {
    await chrome.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
