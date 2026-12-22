const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http");
const root = fs.realpathSync(process.argv[2]),
  port = +process.argv[3];
const mime = {
  html: "text/html; charset=utf-8",
  js: "text/javascript",
  mjs: "text/javascript",
  wasm: "application/wasm",
  css: "text/css",
  json: "application/json",
  svg: "image/svg+xml",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  webm: "video/webm",
  avif: "image/avif",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  ttf: "font/ttf",
  woff2: "font/woff2",
  woff: "font/woff",
  ico: "image/x-icon",
};
const file = (f) =>
  fs.existsSync(f) &&
  fs.statSync(f).isFile() &&
  fs.realpathSync(f).startsWith(root + "/");
http
  .createServer((req, res) => {
    const fail = (n) => {
      res.writeHead(n);
      res.end();
    };
    if (
      !["GET", "HEAD"].includes(req.method) ||
      !["127.0.0.1:" + port, "localhost:" + port].includes(req.headers.host)
    )
      return fail(403);
    let url;
    try {
      url = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    } catch {
      return fail(400);
    }
    if (
      url.includes("..") ||
      url.includes("/.") ||
      url.includes("\0") ||
      /\.(?:md|ts|py|yaml|yml|sh|env)$/.test(url)
    )
      return fail(404);
    let f = path.join(root, url);
    if (!file(f))
      f = [
        f + ".html",
        path.join(f, "index.html"),
        path.extname(url) ? "" : path.join(root, "index.html"),
      ].find(file);
    if (!f) return fail(404);
    const size = fs.statSync(f).size,
      range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
    const start = range ? +range[1] : 0,
      end = range?.[2] ? Math.min(+range[2], size - 1) : size - 1;
    if (range && start > end) return fail(416);
    const headers = {
      "content-type":
        mime[path.extname(f).slice(1)] || "application/octet-stream",
      "content-length": end - start + 1,
      "accept-ranges": "bytes",
      "cache-control": "private,no-store",
      "x-frame-options": "SAMEORIGIN",
      "x-robots-tag": "noindex",
    };
    if (range)
      headers["content-range"] = "bytes " + start + "-" + end + "/" + size;
    res.writeHead(range ? 206 : 200, headers);
    if (!size || req.method === "HEAD") return res.end();
    const stream = fs.createReadStream(f, { start, end });
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  })
  .listen(port, "127.0.0.1");
