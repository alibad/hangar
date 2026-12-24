const { chromium } = require(
  process.env.HOME + "/Code/GitHub/walkthrough-studio/node_modules/playwright",
);
const assert = require("node:assert/strict");
const expected = [
  "stack",
  "doit",
  "yoga",
  "leela",
  "handstand",
  "inversion",
  "scribe",
  "early",
];
// Every other app has an overview of four chapters and two roles.
const chapters = { early: 6 };
const shelf = "http://127.0.0.1:3370/";
(async () => {
  const chrome = await chromium.launch({ channel: "chrome" });
  try {
    const page = await chrome.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(shelf);
    await page.locator("#mobile").click();
    await page.waitForSelector("[data-mobile]");
    assert.equal(await page.locator("[data-mobile]").count(), expected.length);
    const seen = [];
    await page.route("**/device/*", (route) => {
      const req = route.request();
      seen.push([req.method(), req.headers()["content-type"], req.url()]);
      return route.fulfill({ status: 204 });
    });
    for (const [width, lang] of [
      [1370, "en"],
      [390, "ar"],
    ]) {
      await page.setViewportSize({ width, height: 850 });
      await page.locator("#" + lang).click();
      await page.locator("#search").fill("zzzxyz");
      assert.equal(await page.locator("[data-mobile]").count(), 0);
      await page.locator("#search").fill("");
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      for (const key of expected) {
        const card = page.locator('[data-mobile="' + key + '"]');
        for (const os of ["ios", "android"]) {
          await card.locator('[data-os="' + os + '"]').click();
          const total = chapters[key] || 4;
          for (let i = 0; i <= total / 2; i++) {
            await card.locator('[data-role="' + i + '"]').click();
            assert.equal(await card.locator("li").count(), i ? 2 : total);
            await card.locator(".launch").click();
            await card.locator(".launch:enabled").waitFor();
            assert.deepEqual(seen.at(-1), [
              "POST",
              "text/plain",
              shelf +
                "device/" +
                key +
                "?platform=" +
                os +
                "&tour=" +
                i +
                "&lang=" +
                lang,
            ]);
          }
        }
      }
      await page.evaluate(() => scrollTo(0, 0));
      if (process.argv[2])
        await page.screenshot({
          path: process.argv[2] + "/log/shelf-" + width + ".png",
        });
    }
    assert.equal(seen.length, 100);
    await page.goto(shelf + "?mobile=stack&lang=ar&tour=2&platform=android");
    await page.waitForSelector(
      '[data-mobile="stack"] [data-role="2"][aria-pressed="true"]',
    );
    assert.equal(await page.locator("[data-mobile]").count(), 1);
    assert.deepEqual(errors, []);
    console.log(
      "All 100 app, role, language and platform choices sent the expected launch request. Requests intercepted in this UI test.",
    );
  } finally {
    await chrome.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
