// Local launch broker. Accept only registered app keys and serve public media, never a workspace path.
const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path"),
  cp = require("node:child_process"),
  { guide } = require("./package.cjs"),
  { start, up, port, spec } = require("./launch.cjs"),
  apps = require("../apps.json");
const run = path.resolve(process.argv[2]),
  address = "127.0.0.1",
  jobs = new Map(),
  owners = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  valid = (id) => Object.hasOwn(apps, id);
const file = (id, name) => path.join(run, "media", id, name);
const logo = (id) => path.join(run, "../portfolio", id, "icon.webp");
function catalog() {
  return Object.keys(apps)
    .filter((id) => fs.existsSync(path.join(__dirname, "guides", id + ".json")))
    .map((id) => {
      const d = guide(id),
        roles = [["Overview|نظرة عامة", d.title], ...d.roles];
      return {
        id,
        name: d.brand,
        mobile: mobile(run, id),
        kind: "In app|داخل التطبيق",
        ready: fs.existsSync(
          file(id, id === "system" ? "poster-5.jpg" : "poster-0.jpg"),
        ),
        icon: fs.existsSync(logo(id)),
        tours: roles.map(([role, title], n) => ({
          role,
          title,
          chapters: d.scenes
            .filter((_, i) => n === 0 || Math.floor(i / 2) === n - 1)
            .map((s) => s.label),
        })),
      };
    });
}
// Every local port each app's page uses: its own, then the emulators and local APIs its launch file lists.
// Hangar carries exactly these to the owner's other computers.
function ports() {
  const all = {};
  for (const { id } of catalog())
    try {
      all[id] = [port(id), ...(spec(id).ports || [])];
    } catch {}
  return all;
}
// A tour watched from another computer leaves this Mac idle, and an idle Mac falls asleep in the middle of it.
let awake;
function stayAwake() {
  if (process.platform !== "darwin") return;
  const last = awake;
  awake = cp.spawn("caffeinate", ["-i", "-t", "300"], { stdio: "ignore" });
  awake.on("error", () => {});
  last?.kill();
}
function send(res, f) {
  const type = {
    jpg: "image/jpeg",
    webp: "image/webp",
    mp3: "audio/mpeg",
    mp4: "video/mp4",
    vtt: "text/vtt",
    css: "text/css",
    html: "text/html; charset=utf-8",
    js: "text/javascript",
  }[path.extname(f).slice(1)];
  if (!type || !fs.existsSync(f)) return res.writeHead(404).end();
  const size = fs.statSync(f).size,
    range = res.req.headers.range;
  let start = 0,
    end = size - 1;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!m) return res.writeHead(416).end();
    start = m[1] ? Number(m[1]) : Math.max(size - Number(m[2]), 0);
    end = m[2] && m[1] ? Math.min(end, Number(m[2])) : end;
    if (start > end || start < 0) return res.writeHead(416).end();
    res.setHeader("Content-Range", "bytes " + start + "-" + end + "/" + size);
  }
  res.writeHead(range ? 206 : 200, {
    "Content-Type": type,
    "Content-Length": end - start + 1,
    "Accept-Ranges": "bytes",
  });
  if (res.req.method === "HEAD") return res.end();
  const stream = fs.createReadStream(f, { start, end });
  stream.on("error", () => res.destroy());
  res.on("close", () => stream.destroy());
  stream.pipe(res);
}
async function boot(id, route) {
  if (!jobs.has(id)) {
    jobs.set(
      id,
      (async () => {
        const proc = await start(id, run);
        const pid = proc?.pid;
        if (pid > 1) owners.set(id, { pid, proc, last: Date.now() });
        const until = Date.now() + 240000,
          root = "http://" + address + ":" + port(id);
        while (Date.now() < until) {
          try {
            if (await up(id)) {
              const req = async (p) => {
                const r = await fetch(root + p, {
                  signal: AbortSignal.timeout(90000),
                  redirect: "manual",
                });
                const text = await r.text();
                return r.status >= 200 && r.status < 400 && (text || "ok");
              };
              const js = await req("/hq-tour.js");
              if (js && js.includes("hq-app-tour") && (await req(route)))
                return;
            }
          } catch {}
          await sleep(900);
        }
        throw Error("Check the local app log for " + id);
      })().finally(() => jobs.delete(id)),
    );
  }
  await jobs.get(id);
}
function target(id, u) {
  const d = guide(id),
    q = u.searchParams,
    role = /^[1-3]$/.test(q.get("tour")) ? Number(q.get("tour")) : 0;
  const url = new URL(
    d.scenes[role > 0 && role <= d.roles.length ? (role - 1) * 2 : 0].path,
    "http://" + address + ":" + port(id),
  );
  for (const [k, pattern] of Object.entries({
    tour: /^[0123]$/,
    lang: /^(ar|en)$/,
    play: /^(live|film)$/,
  }))
    if (q.has(k) && pattern.test(q.get(k))) url.searchParams.set(k, q.get(k));
  url.searchParams.set("walkthrough", id);
  return url;
}
function waiting(id, u) {
  const to = target(id, u);
  return (
    '<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset=utf-8><title>' +
    apps[id][1] +
    " · Hangar</title><style>body{background:#0f1117;color:#f2f4fa;font:16px system-ui;display:grid;height:94dvh;place-items:center}main{width:min(420px,85vw)}h1{letter-spacing:-1px}p{color:#c1c6d1}small,a{color:#a9f1d2}progress{width:100%;accent-color:#a9f1d2}</style><main><small>HANGAR &nbsp; / &nbsp; TOURS</small><h1>" +
    apps[id][1] +
    '</h1><progress></progress><p>Opening the app. The first launch can take a minute.</p><a href="/">All apps</a></main><script>fetch("/boot/' +
    id +
    "?tour=" +
    (to.searchParams.get("tour") || "0") +
    '",{method:"POST"}).then(async r=>{if(r.ok)location.replace(' +
    JSON.stringify(to.href) +
    ');else fail(await r.text())}).catch(()=>fail());function fail(why){document.querySelector("progress").remove();document.querySelector("p").textContent=why||"The app could not start. Reload to retry."}</script></html>'
  );
}
const { mobile, launch } = require("./device/mobile/launcher.cjs");
const main = http.createServer(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const host = req.headers.host;
  if (!/^(127\.0\.0\.1|localhost):3370$/.test(host))
    return res.writeHead(403).end();
  const origin = req.headers.origin;
  if (origin && !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin))
    return res.writeHead(403).end();
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  const u = new URL(req.url, "http://" + host),
    p = u.pathname;
  const [, mode, id, name, extra] = p.split("/");
  // A user can follow a Hangar link from localhost to 127.0.0.1.
  // Never grant cross-site subresource access or automatic playback.
  if (req.headers["sec-fetch-site"] === "cross-site" && !origin) {
    if (
      req.method !== "GET" ||
      req.headers["sec-fetch-mode"] !== "navigate" ||
      req.headers["sec-fetch-dest"] !== "document" ||
      req.headers["sec-fetch-user"] !== "?1" ||
      !(p === "/" || (mode === "open" && valid(id)))
    )
      return res.writeHead(403).end();
    u.searchParams.delete("play");
  }
  try {
    if (p === "/catalog.json")
      return res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(catalog()));
    if (p === "/ports.json")
      return res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(ports()));
    if (p === "/" || p === "/shelf.css" || p === "/shelf.js")
      return send(
        res,
        path.join(__dirname, "..", p === "/" ? "shelf.html" : p.slice(1)),
      );
    if (valid(id) && !extra) {
      if (
        mode === "media" &&
        /^(?:(en|ar)-[a-f0-9]{12}\.mp3|poster-\d+\.jpg|(?:scene|tour)-\d+-(?:en|ar)\.(?:mp4|vtt))$/.test(
          name,
        )
      )
        return send(res, file(id, name));
      if (
        mode === "device" &&
        mobile(run, id) &&
        req.method === "POST" &&
        (origin === "http://127.0.0.1:" + port(id) ||
          origin === "http://" + host) &&
        req.headers["content-type"] === "text/plain"
      ) {
        await launch(
          run,
          id,
          u.searchParams.get("platform") || "ios",
          ["1", "2"].includes(u.searchParams.get("tour"))
            ? u.searchParams.get("tour")
            : "0",
          u.searchParams.get("lang") === "ar" ? "ar" : "en",
        );
        return res.writeHead(204).end();
      }
      if (mode === "icon") return send(res, logo(id));
      if (mode === "poster")
        return send(
          res,
          file(id, id === "system" ? "poster-5.jpg" : "poster-0.jpg"),
        );
      if (mode === "open")
        return res
          .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
          .end(waiting(id, u));
      if (
        mode === "boot" &&
        req.method === "POST" &&
        origin === "http://" + host
      ) {
        stayAwake();
        const destination = target(id, u);
        destination.searchParams.delete("walkthrough");
        destination.searchParams.delete("tour");
        await boot(id, destination.pathname + destination.search);
        return res.writeHead(204).end();
      }
      if (mode === "pulse" && origin === "http://127.0.0.1:" + port(id)) {
        stayAwake();
        if (owners.has(id)) owners.get(id).last = Date.now();
        return res.writeHead(204).end();
      }
    }
    res.writeHead(404).end();
  } catch (e) {
    console.error(new Date(), id, e.message);
    res.writeHead(503).end();
  }
});
// Only retire processes started here. Shell PID files alone are insufficient proof of ownership.
setInterval(() => {
  for (const [id, v] of owners) {
    if (Date.now() - v.last < 20 * 60 * 1000 || jobs.has(id)) continue;
    if (v.proc?.exitCode === null && v.proc.signalCode === null)
      try {
        process.kill(-v.pid, "SIGTERM");
      } catch {}
    owners.delete(id);
  }
}, 60000).unref();
main.listen(3370, address, () => console.log("Hangar native library on 3370"));

// Local bookmarks issued by the earlier pilot resolve to the full apps too.
// Never displace a listener owned by another process.
for (const id of ["rts", "stack"]) {
  const p = apps[id][0];
  const previous = http.createServer((req, res) => {
    if (!["127.0.0.1:" + p, "localhost:" + p].includes(req.headers.host))
      return res.writeHead(403).end();
    const u = new URL(req.url, "http://" + address);
    if (
      !["/", "/walkthrough", "/walkthrough/", "/walkthrough/stage"].includes(
        u.pathname,
      )
    )
      return res.writeHead(404).end();
    res
      .writeHead(307, {
        Location: "http://" + address + ":3370/open/" + id + u.search,
        "Cache-Control": "no-store",
      })
      .end();
  });
  previous.on("error", (e) => {
    if (e.code !== "EADDRINUSE") console.warn(e.message);
  });
  previous.listen(p, address);
}
