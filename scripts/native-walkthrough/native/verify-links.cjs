// Smoke-test the running local console after any release, including isolated builds.
const { chromium } = require(
  process.env.HOME + "/Code/GitHub/walkthrough-studio/node_modules/playwright",
);
const assert = require("node:assert/strict");
const products = require("../apps.json");
const shelf = "http://127.0.0.1:3370/";
(async () => {
  const chrome = await chromium.launch({
    channel: "chrome",
    args: ["--mute-audio"],
  });
  try {
    const page = await chrome.newPage({
      viewport: { width: 1440, height: 920 },
    });
    await page.goto("http://127.0.0.1:8003/?products=all#products", {
      waitUntil: "domcontentloaded",
    });
    const header = page.getByRole("link", { name: "Open app tours" });
    const library = page.getByRole("link", {
      name: "Tour library",
      exact: true,
    });
    for (const link of [header, library]) {
      await link.waitFor({ timeout: 45000 });
      assert.equal(await link.getAttribute("href"), shelf);
    }
    const open = async (locator) => {
      const [tab] = await Promise.all([
        page.waitForEvent("popup"),
        locator.click(),
      ]);
      return tab;
    };
    const index = await open(header);
    await index.locator("article").first().waitFor();
    const urls = await index
      .locator("a")
      .evaluateAll((as) => as.map((a) => a.href));
    for (const key of Object.keys(products))
      assert(
        urls.some((u) => u.split("?")[0] === shelf + "open/" + key),
        key,
      );
    console.log(
      "Hangar header, Products and all " +
        Object.keys(products).length +
        " library destinations passed",
    );
    await index.close();
    await page.locator('[data-product="systemdesigner"]').click();
    const direct = page.locator('a[href="' + shelf + 'open/system"]');
    await direct.waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert((await library.isVisible()) && (await direct.isVisible()));
    const app = await open(direct);
    await app
      .locator('hq-app-tour [data-act="start"]')
      .waitFor({ timeout: 220000 });
    assert.equal(new URL(app.url()).pathname, "/learn");
    console.log(
      "Phone-width System Designer link opened the course map and live guide",
    );
  } finally {
    await chrome.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
