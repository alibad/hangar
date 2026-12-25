const fs = require("node:fs"),
  path = require("node:path"),
  { spawn } = require("node:child_process"),
  { once } = require("node:events"),
  assert = require("node:assert/strict");
const { createCanvas, loadImage, Path2D } = require(process.env.HANGAR_CANVAS_PATH || "@napi-rs/canvas");
const { art, colors } = require("./instagram-series-art.cjs"),
  score = require("./instagram-series-music.cjs");
const base = path.resolve(process.argv[2]),
  out = path.join(base, "stories"),
  read = (f) => JSON.parse(fs.readFileSync(path.join(base, f)));
const roster = read("reel-manifest.json"),
  series = ["a", "b", "c"].flatMap((x) =>
    fs.existsSync(path.join(base, "series-" + x + ".json")) ? read("series-" + x + ".json") : [],
  );
fs.mkdirSync(out, { recursive: true });
const W = 720,
  H = 1280,
  canvas = createCanvas(W, H),
  g = canvas.getContext("2d");
const logos = [];
// The app's saved logo goes beside its name. An app without one shows its name alone.
async function readLogo(i) {
  const folder = process.env.HANGAR_PORTFOLIO_DIR || path.join(require("node:os").homedir(), "betenshi", "portfolio");
  const list = path.join(folder, "instagram-marks.json"),
    marks = fs.existsSync(list) ? JSON.parse(fs.readFileSync(list)) : {};
  if (!Object.hasOwn(marks, roster[i].id)) return;
  const { logoTile } = await import("../src/lib/instagram/logo.ts");
  logos[i] = await loadImage(await logoTile(fs.readFileSync(path.join(folder, "marks", marks[roster[i].id] + ".png")), 80));
}
const text = (
  ctx,
  str,
  x,
  y,
  size,
  fill,
  family = 'bold {s}px "Avenir Next"',
  max = 580,
  align = "center",
) => {
  let sz = size;
  do {
    ctx.font = family.replace("{s}", sz--);
  } while (ctx.measureText(str).width > max && sz > 11);
  ctx.fillStyle = fill;
  ctx.textAlign = align;
  ctx.fillText(str, x, y);
};
const print = (ctx, msg, cx, cy, width, height, size, color, font) => {
  let lines;
  for (; size >= 30; size--) {
    ctx.font = font.replace("{s}", size);
    const parts = msg.split(" ");
    lines = [""];
    for (let x of parts) {
      let j = lines.length - 1,
        s = lines[j] ? lines[j] + " " + x : x;
      if (ctx.measureText(s).width > width && lines[j]) lines.push(x);
      else lines[j] = s;
    }
    if (lines.length * size * 1.12 <= height && lines.every((x) => ctx.measureText(x).width <= width)) break;
  }
  assert(size >= 30, msg);
  // Balance the last line when possible.
  if (lines.length > 1) {
    let n = lines.length - 1,
      a = lines[n - 1].split(" "),
      last = a.at(-1) + " " + lines[n];
    if (
      a.length > 1 &&
      ctx.measureText(lines[n]).width < width * 0.46 &&
      ctx.measureText(last).width < width * 0.9
    ) {
      lines[n - 1] = a.slice(0, -1).join(" ");
      lines[n] = last;
    }
  }
  ctx.textAlign = "center";
  ctx.fillStyle = color;
  lines.forEach((s, j) => ctx.fillText(s, cx, cy + size * 0.32 + (j - (lines.length - 1) / 2) * size * 1.12));
};
const rounded = (ctx, x, y, w, h, r, col) => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = col;
  ctx.fill();
};
const sans = 'bold {s}px "Avenir Next", "Geeza Pro"',
  serif = 'bold {s}px Georgia, "Geeza Pro"',
  mono = "bold {s}px Menlo";
function still(i, e, k, item, ser) {
  const page = createCanvas(W, H),
    q = page.getContext("2d"),
    c = colors(i, e);
  const dark = k === 1,
    bright = k === 3,
    bg = dark ? c.ink : bright ? c.gold : c.paper,
    fg = dark ? c.white : c.ink;
  q.fillStyle = bg;
  q.fillRect(0, 0, W, H);
  const center = 345;
  // The lower fifth and right action rail stay clear of essential copy.
  const top = 147;
  const logo = logos[i];
  if (logo) q.drawImage(logo, 62, top - 31, 40, 40);
  text(q, roster[i].name, logo ? 112 : 62, top, 32, fg, sans, logo ? 345 : 395, "left");
  text(q, "0" + (e + 1) + " / 05", 621, top, 24, fg, mono, 160, "right");
  for (let j = 0; j < 5; j++)
    rounded(
      q,
      62 + j * 113,
      top + 21,
      104,
      6,
      3,
      j <= e ? (dark ? c.gold : c.a) : dark ? "#4b5059" : "#18192028",
    );
  let message = [item.hook, ...item.beats][k];
  if (k === 0) {
    text(q, ser.title.toUpperCase(), center, 242, 23, c.a, mono, 560);
    print(q, message, center, 405, 558, 285, 83, fg, i % 3 === 0 ? serif : sans);
  } else if (k === 1) {
    print(q, message, center, 864, 553, 308, 67, fg, serif);
  } else if (k === 2) {
    print(q, message, center, 356, 564, 284, 66, fg, sans);
  } else {
    print(q, message, center, 723, 555, 276, 68, fg, serif);
    rounded(q, 65, 908, 562, 5, 2, fg);
    text(q, e < 4 ? "NEXT IN THE SERIES" : "YOUR TURN", center, 962, 21, fg, mono);
    text(q, e < 4 ? ser.episodes[e + 1].hook : roster[i].name, center, 1010, 34, fg, sans, 550);
  }
  if (!bright) text(q, k === 0 ? "" : "", center, 1030, 20, fg);
  // Deterministic paper flecks, baked once for stable texture.
  let rng = 532 + i * 123 + e * 19 + k;
  function rand() {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
  }
  q.fillStyle = dark ? "#ffffff12" : "#17171110";
  for (let j = 0; j < 9500; j++) q.fillRect(rand() * W, rand() * H, 1 + rand(), 1.1);
  return page;
}
function render(i, e, k, t, page, item) {
  const c = colors(i, e),
    x = 345,
    yy = [797, 448, 752, 392][k],
    scale = [1.02, 0.97, 1.05, 0.72][k];
  g.drawImage(page, 0, 0);
  g.save();
  g.translate(x, yy + 3 * Math.sin(t * 6.28));
  g.scale(scale, scale);
  const zoom = 0.91 + 0.1 * Math.min(1, t * 6) + 0.02 * Math.sin(4 * t);
  g.scale(zoom, zoom);
  if (k === 1) {
    g.fillStyle = c.paper;
    g.beginPath();
    g.ellipse(0, 0, 292, 226, -0.07, 0, Math.PI * 2);
    g.fill();
  }
  g.rotate((k === 3 ? -0.09 : 0.04) * Math.cos(5 * t + e));
  art(g, Path2D, i, e, k, t, c, item.beats[k - 1]);
  g.restore();
  const col = k === 1 ? c.white : c.ink;
  for (let j = 0; j < 4; j++) {
    let r = 5 + (j === k ? 2 : 0);
    rounded(g, 312 + j * 21 - r, 1068 - r, r * 2, r * 2, r, j === k ? col : col + "42");
  }
  // Sliding paper cut between beats.
  if (k !== 0 && t < 0.065) {
    g.fillStyle = c.a;
    g.fillRect(0, 0, W * Math.pow(1 - t / 0.065, 2), H);
  }
}
async function film(i, e, mode) {
  const ser = series.find((x) => x.host === roster[i].id);
  assert(ser, roster[i].name);
  const item = ser.episodes[e],
    prefix = path.join(out, String(i + 1).padStart(2, "0") + "-" + (e + 1));
  const length = Math.max(...item.beats.map((b) => b.split(" ").length)) > 11 ? 20 : 16;
  const hz = 12,
    count = (hz * length) / 4;
  if (mode === "proof") {
    const board = createCanvas(4 * 270, 480),
      q = board.getContext("2d");
    for (let k = 0; k < 4; k++) {
      render(i, e, k, 0.52, still(i, e, k, item, ser), item);
      q.drawImage(canvas, k * 270, 0, 270, 480);
    }
    fs.writeFileSync(prefix + ".jpg", board.toBuffer("image/jpeg", 90));
    return;
  }
  if (fs.existsSync(prefix + ".mp4") && mode !== "force") return;
  fs.writeFileSync(prefix + ".pcm", score(i, e, length));
  const codec = process.env.IG_HARDWARE
    ? ["-c:v", "h264_videotoolbox", "-b:v", "3200k"]
    : ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "17", "-threads", "2"];
  const ff = spawn(
    "ffmpeg",
    [
      "-v",
      "error",
      "-nostdin",
      "-y",
      "-filter_threads",
      "1",
      "-f",
      "rawvideo",
      "-pixel_format",
      "rgba",
      "-video_size",
      W + "x" + H,
      "-framerate",
      String(hz),
      "-i",
      "pipe:0",
      "-f",
      "s16le",
      "-ar",
      "48000",
      "-ac",
      "1",
      "-i",
      prefix + ".pcm",
      ...codec,
      "-pix_fmt",
      "yuv420p",
      "-r",
      "24",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-ar",
      "48000",
      "-movflags",
      "+faststart",
      prefix + ".partial.mp4",
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
  const done = once(ff, "close");
  try {
    for (let k = 0; k < 4; k++) {
      const page = still(i, e, k, item, ser);
      for (let fr = 0; fr < count; fr++) {
        render(i, e, k, fr / count, page, item);
        if (!ff.stdin.write(canvas.data())) await once(ff.stdin, "drain");
      }
    }
  } finally {
    ff.stdin.end();
  }
  assert.equal((await done)[0], 0);
  fs.renameSync(prefix + ".partial.mp4", prefix + ".mp4");
  fs.unlinkSync(prefix + ".pcm");
  console.log("finished", i + 1, e + 1, item.hook);
}
async function main() {
  const pairs = process.argv[3].split(",").map((x) => x.split(".").map(Number));
  for (const i of new Set(pairs.map(([i]) => i - 1))) await readLogo(i);
  for (const [i, e] of pairs) await film(i - 1, e - 1, process.argv[4]);
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
