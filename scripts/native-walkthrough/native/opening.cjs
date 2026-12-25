// Draw an overview film's opening and closing, in time with their narration.
//
//   node opening.cjs [--poster] <runtime> <id> [output folder]
//
// openings/<id>.html draws the picture. The words come from "opening" and "closing" in
// guides/<id>.json, and speech.py has to have voiced them first. films.py then puts the
// two clips around the overview's chapters.
//
// It also saves one frame of the English opening as poster-opening.jpg, the overview's
// poster. The page picks the moment with still(marks). --poster saves only that frame.
const { chromium } = require(
    process.env.HQ_PLAYWRIGHT ||
      process.env.HOME + "/Code/GitHub/walkthrough-studio/node_modules/playwright",
  ),
  crypto = require("node:crypto"),
  cp = require("node:child_process"),
  fs = require("node:fs"),
  path = require("node:path");
const args = process.argv.slice(2),
  posterOnly = args.includes("--poster"),
  [run, id, out = path.join(run, "media", id)] = args.filter((a) => a !== "--poster"),
  data = JSON.parse(fs.readFileSync(path.join(__dirname, "guides", id + ".json"))),
  FPS = 20;

const sentences = (text) => text.split(/(?<=[.?!؟])\s+/);

/** When each sentence starts, then the end: the pauses in the voice nearest to where the text says. */
function marks(voice, text) {
  const seconds = Number(
      cp.execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", voice]),
    ),
    log = cp.spawnSync("ffmpeg", ["-hide_banner", "-i", voice, "-af", "silencedetect=n=-34dB:d=0.12", "-f", "null", "-"]).stderr.toString(),
    pauses = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1])),
    parts = sentences(text),
    at = [0];
  let read = 0;
  for (const part of parts.slice(0, -1)) {
    read += part.length + 1;
    const guess = (read / text.length) * seconds,
      near = pauses
        .filter((p) => p > at.at(-1) + 0.4 && p < seconds - 0.3 && Math.abs(p - guess) < 1.6)
        .sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess))[0];
    at.push(near ?? guess);
  }
  return [...at, seconds];
}

(async () => {
  const browser = await chromium.launch(process.env.HQ_PLAYWRIGHT ? {} : { channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 820 } });
    page.on("pageerror", (e) => {
      throw e;
    });
    await page.goto("file://" + path.join(__dirname, "openings", id + ".html"));
    await page.evaluate(() => window.ready);
    for (const part of ["opening", "closing"])
      for (const [n, lang] of ["en", "ar"].entries()) {
        const say = data[part].say.split("|")[n],
          voice = path.join(run, "media", id, lang + "-" + crypto.createHash("sha256").update(say).digest("hex").slice(0, 12) + ".mp3"),
          at = marks(voice, say);
        if (part === "opening" && lang === "en") {
          // The same quality as the posters that verify.cjs takes of the app.
          const still = await page.evaluate((at) => {
            const t = window.still(at);
            window.draw("opening", "en", t, at);
            return { t, jpg: document.querySelector("canvas").toDataURL("image/jpeg", 0.88).slice(23) };
          }, at);
          fs.writeFileSync(path.join(out, "poster-opening.jpg"), Buffer.from(still.jpg, "base64"));
          console.log(id, "poster", still.t.toFixed(1) + "s");
        }
        if (posterOnly) continue;
        // Let the question, and the address at the end, stay up for a moment.
        const length = at.at(-1) + (part === "opening" ? 0.9 : 1.8),
          file = path.join(out, part + "-" + lang + ".mp4"),
          tmp = file.replace(/mp4$/, "pending.mp4");
        // The same encoding as films.py, which joins the clips without encoding them again.
        const film = cp.spawn(
          "ffmpeg",
          ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", FPS, "-c:v", "mjpeg", "-i", "-", "-i", voice,
           "-vf", "format=yuv420p,setsar=1", "-af", "apad", "-t", length, "-c:v", "libx264", "-preset", "ultrafast", "-crf", 17,
           "-c:a", "aac", "-b:a", "144k", "-movflags", "+faststart", tmp].map(String),
          { stdio: ["pipe", "inherit", "inherit"] },
        );
        const done = new Promise((ok, no) => film.on("close", (code) => (code ? no(Error("ffmpeg " + code)) : ok())));
        for (let f = 0; f < length * FPS; f++) {
          const frame = await page.evaluate(
            ([part, lang, t, at]) => {
              window.draw(part, lang, t, at);
              return document.querySelector("canvas").toDataURL("image/jpeg", 0.95).slice(23);
            },
            [part, lang, f / FPS, at],
          );
          if (!film.stdin.write(Buffer.from(frame, "base64"))) await new Promise((r) => film.stdin.once("drain", r));
        }
        film.stdin.end();
        await done;
        fs.renameSync(tmp, file);
        console.log(id, part, lang, length.toFixed(1) + "s", at.map((x) => x.toFixed(1)).join(" "));
      }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
