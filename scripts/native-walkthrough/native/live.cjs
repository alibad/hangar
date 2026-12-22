const { chromium } = require(
    process.env.HOME +
      "/Code/GitHub/walkthrough-studio/node_modules/playwright",
  ),
  assert = require("node:assert/strict"),
  fs = require("fs");
const run = process.argv[2],
  base = "http://127.0.0.1:3370";
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: [
      "--mute-audio",
      "--autoplay-policy=no-user-gesture-required",
      "--enable-unsafe-swiftshader",
    ],
  });
  try {
    const pg = await b.newPage({
      viewport: { width: 1420, height: 880 },
      acceptDownloads: true,
    });
    pg.setDefaultTimeout(50000);
    const media = [];
    pg.on("pageerror", (e) =>
      console.log("Page error", e.message.slice(0, 120)),
    );
    pg.on("console", (m) => {
      if (m.text().includes("Tour paused:"))
        console.warn(m.text().slice(0, 200));
    });
    pg.on("response", (r) => {
      if (
        r.url().startsWith(base + "/media") &&
        /\.(mp3|mp4|vtt)$/.test(r.url())
      )
        media.push([r.status(), r.url().split("/").at(-1)]);
    });
    const act = (name) => pg.locator('hq-app-tour [data-act="' + name + '"]');
    const stage = (status) =>
      pg.locator('hq-app-tour[data-status="' + status + '"]');
    const shot = async (name) => {
      await pg.waitForTimeout(450);
      await pg.screenshot({ path: run + "/log/" + name + ".jpg", quality: 88 });
    };
    await pg.goto(base + "/");
    await pg.locator("article").first().waitFor();
    await shot("library");
    for (const id of process.argv.slice(3)) {
      try {
        console.log("Opening", id);
        await pg.goto(base + "/open/" + id, { waitUntil: "domcontentloaded" });
        await act("start").waitFor({ timeout: 220000 });
        console.log("In app", pg.url());
        assert(!pg.url().includes("3370/") && !pg.url().includes("/stage"));
        await shot(id + "-library");
        await act("role-1").click();
        await act("lang").click();
        await pg.setViewportSize({ width: 390, height: 844 });
        await shot(id + "-phone-ar");
        await act("lang").click();
        await pg.setViewportSize({ width: 1420, height: 880 });
        await act("start").click();
        await stage("ready").waitFor({ timeout: 85000 });
        await shot(id + "-playing");
        await pg.mouse.click(19, 151);
        await stage("manual").waitFor({ timeout: 6000 });
        await shot(id + "-manual");
        const [tab] = await Promise.all([
          pg.context().waitForEvent("page", { timeout: 15000 }),
          act("rejoin").click(),
        ]);
        await tab
          .locator(
            "hq-app-tour[data-status=ready],hq-app-tour[data-status=verified]",
          )
          .first()
          .waitFor({ timeout: 50000 });
        assert.equal(await stage("manual").count(), 1);
        await tab.close();
        await act("close").click();
        assert.equal(await pg.locator("hq-app-tour").count(), 0);
        console.log(id, "takeover and rejoin passed");
        await pg.goto(base + "/open/" + id + "?lang=ar&play=film&tour=1", {
          waitUntil: "domcontentloaded",
        });
        await pg.locator("hq-app-tour video").waitFor({ timeout: 45000 });
        await pg.waitForFunction(
          () =>
            document
              .querySelector("hq-app-tour")
              ?.shadowRoot?.querySelector("video")?.currentTime > 0.4,
          null,
          { timeout: 18000 },
        );
        await shot(id + "-arabic-film");
        await act("download").click();
        const [zip] = await Promise.all([
          pg.waitForEvent("download", { timeout: 17000 }),
          act("zip").click(),
        ]);
        await zip.saveAs(run + "/log/" + id + "-download.zip");
        await act("back").click();
        await act("close").click();
        console.log(id, "film and download passed", media.slice(-6));
      } catch (e) {
        console.log(id, "ERROR", pg.url(), e.message.slice(0, 250));
        await shot(id + "-live-error").catch(() => {});
        process.exitCode = 1;
      }
    }
  } finally {
    await b.close();
  }
})();
