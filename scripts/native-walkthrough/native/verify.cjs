const { chromium } = require(
    process.env.HOME +
      "/Code/GitHub/walkthrough-studio/node_modules/playwright",
  ),
  { start, port, up } = require("./launch.cjs"),
  { guide, bundle } = require("./package.cjs"),
  fs = require("fs"),
  path = require("path");
const run = process.argv[2],
  sleep = (n) => new Promise((r) => setTimeout(r, n));
async function verify(id, b) {
  bundle(id);
  await start(id, run);
  const data = guide(id),
    dir = path.join(run, "media", id);
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < 100 && !(await up(id)); i++) await sleep(400);
  const base = "http://127.0.0.1:" + port(id);
  for (const role of (
    process.env.ROLES ||
    data.roles
      .map((_, i) => String(i + 1))
      .join("")
      .padStart(data.roles.length + 1, "0")
  )
    .split("")
    .map(Number)) {
    const page = await b.newPage({
      viewport: { width: 1360, height: 820 },
      deviceScaleFactor: 1,
    });
    await require("./samples/index.cjs")(page, id);
    let error = "";
    page.on("console", (m) => {
      if (m.text().includes("Tour paused:"))
        console.log("Issue", m.text().slice(0, 250));
    });
    page.on("pageerror", (e) => {
      if (e.stack?.includes("hq-tour.js"))
        console.warn(id, e.message.slice(0, 120));
    });
    try {
      // Use a deterministic media clock only for the interaction and recording tests.
      await page.addInitScript(() => {
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          if (!this.src.includes(":3370/media/") || this.tagName !== "AUDIO")
            return play.call(this);
          this.muted = true;
          this.playbackRate = 1.1;
          return play.call(this);
        };
      });
      await page.route("http://127.0.0.1:3370/media/**", async (route) => {
        const url = route.request().url();
        if (url.endsWith("mp3"))
          return route.fulfill({
            path: __dirname + "/clock.mp3",
            headers: { "Access-Control-Allow-Origin": "*" },
            contentType: "audio/mpeg",
          });
        return route.abort();
      });
      const order = data.scenes
          .map((_, i) => i)
          .filter((i) => role === 0 || Math.floor(i / 2) === role - 1),
        url = new URL(data.scenes[order[0]].path, base);
      url.searchParams.set("walkthrough", id);
      url.searchParams.set("tour", role);
      let response;
      for (let attempt = 0; attempt < 5; attempt++) {
        response = await page.goto(url.href, {
          waitUntil: "domcontentloaded",
          timeout: 150000,
        });
        if (response?.ok()) break;
        await sleep(1700);
      }
      const host = page.locator("hq-app-tour");
      await page
        .locator("hq-app-tour [data-act=start]")
        .click({ timeout: 50000 });
      const got = new Set(),
        seen = new Set();
      let deadline = Date.now() + 150000,
        done = false;
      while (Date.now() < deadline) {
        let state = await host
          .evaluate((el) => [el.dataset.status, el.dataset.step], null, {
            timeout: 6000,
          })
          .catch(() => []);
        const [s, k] = state;
        if (s === "done") {
          done = true;
          break;
        }
        if (s === "error" || s === "manual") throw Error(s + " at " + k);
        if (s === "ready" || s === "verified") {
          const key = k + "-" + s;
          if (s === "verified") seen.add(+k);
          if (!role && !got.has(key)) {
            got.add(key);
            await page.waitForTimeout(s === "ready" ? 310 : 235);
            const file = path.join(
              dir,
              (s === "ready" ? "pre-" : "poster-") + k + ".jpg",
            );
            await host
              .evaluate((el) => {
                el.shadowRoot.getElementById("root").style.opacity = "0";
              })
              .catch(() => {});
            await page
              .screenshot({
                path: file,
                type: "jpeg",
                quality: 88,
                timeout: 6500,
                style:
                  "hq-app-tour #root, nextjs-portal, vite-error-overlay {visibility:hidden!important}",
              })
              .catch(() => {});
          }
        }
        await sleep(70);
      }
      if (!done || seen.size !== order.length)
        throw Error("Incomplete " + [...seen] + " of " + order);
      console.log(id, role, "verified", ...seen);
      fs.writeFileSync(
        path.join(dir, "verified-" + role + ".json"),
        JSON.stringify({ role, steps: [...seen], at: new Date(), guide: data }),
      );
    } catch (e) {
      console.error(id, role, page.url(), e.message.slice(0, 200));
      await page
        .screenshot({ path: run + "/log/" + id + "-issue.jpg", timeout: 7000 })
        .catch(() => {});
      throw e;
    } finally {
      await page.close();
    }
  }
}
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: [
      "--mute-audio",
      "--enable-unsafe-swiftshader",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  for (const id of process.argv.slice(3)) {
    try {
      await verify(id, b);
    } catch (e) {
      process.exitCode = 1;
    }
  }
  await b.close();
})();
