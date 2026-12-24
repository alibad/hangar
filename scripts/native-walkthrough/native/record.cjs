// Capture the actual playing app with Chrome's scene clock. No input replay or simulated UI.
const { chromium } = require(
  process.env.HOME + "/Code/GitHub/walkthrough-studio/node_modules/playwright",
);
const { guide } = require("./package.cjs"),
  fs = require("node:fs"),
  path = require("node:path");
const run = process.argv[2],
  id = process.argv[3],
  d = guide(id);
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
    const page = await b.newPage({
      viewport: { width: 1360, height: 820 },
      deviceScaleFactor: 1,
    });
    await require("./samples/index.cjs")(page, id);
    const dest = path.join(run, "media", id, "motion");
    fs.mkdirSync(dest, { recursive: true });
    const scenes = d.scenes.map(() => ({ frames: [] }));
    let current,
      done = false;
    const cdp = await page.context().newCDPSession(page);
    page.on("console", (m) => {
      if (m.text().includes("Tour paused")) console.log(m.text().slice(0, 126));
    });
    await page.exposeFunction("sceneChanged", (k, status, ms) => {
      console.log(id, k, status, ms);
      if (status === "ready") {
        current = scenes[k];
        current.start = ms;
      }
      if (status === "verified" && current) current.action = ms;
      if (status === "done") done = true;
      if (["done", "loading"].includes(status) && current) {
        current.end = ms;
        current = null;
      }
    });
    await page.addInitScript(() => {
      const observer = new MutationObserver((changes) => {
        for (const m of changes) {
          if (m.target.localName !== "hq-app-tour") continue;
          const h = m.target;
          h.shadowRoot.getElementById("root").style.opacity = "0";
          if (m.attributeName === "data-status")
            window.sceneChanged(+h.dataset.step, h.dataset.status, Date.now());
        }
      });
      observer.observe(document, {
        subtree: true,
        attributes: true,
        attributeFilter: ["data-status", "data-view"],
      });
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.addEventListener("DOMContentLoaded", () =>
        document.head.append(s),
      );
    });
    cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
      cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
      if (!current) return;
      const ms = Math.round(metadata.timestamp * 1000);
      if (ms < current.start || ms - (current.frames.at(-1)?.ms || 0) < 70)
        return;
      const name =
        scenes.indexOf(current) +
        "-" +
        String(current.frames.length).padStart(3, "0") +
        ".jpg";
      fs.writeFileSync(path.join(dest, name), Buffer.from(data, "base64"));
      current.frames.push({ name, ms });
    });
    await cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: 92,
      maxWidth: 1360,
      maxHeight: 820,
      everyNthFrame: 2,
    });
    await page.goto("http://127.0.0.1:3370/open/" + id + "?lang=en&play=live", {
      waitUntil: "domcontentloaded",
    });
    const until = Date.now() + 210000;
    while (!done && Date.now() < until) await page.waitForTimeout(500);
    await cdp.send("Page.stopScreencast");
    if (!done) throw Error("Live walkthrough failed");
    fs.writeFileSync(path.join(dest, "scenes.json"), JSON.stringify(scenes));
    console.log(
      "Captured",
      scenes.map((x) => x.frames.length),
    );
  } finally {
    await b.close();
  }
})();
