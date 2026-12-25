// Make a copy of a product's tour pages that needs no server of its own, so an
// admin page can play the live tour on any computer.
//
//   node copy.cjs <id> [<id> ...]
//
// The product's launch file says what to copy, under "copy":
//   at     the address the admin serves the copy from. It ends in /live.
//   site   a folder that holds a built website, or
//   next   the source folder of a Next.js app
//   scripts  the start of each address that a built website's scripts ask
//          for by name, such as /assets/. Pages and styles need no list.
//   within the app's place in that folder, when it holds several
//   pages  the addresses to keep. Left out, every page the build prepares.
//   index  the page the tour starts on, when it is not index.html
//   env    settings for the build
//   omit   files or folders to leave out
//   edit   { file: [[text, new text], ...] }, changed in the copy only
//   trim   true leaves out public files that no copied page names
//   add    a folder of made-up answers and files to lay on top
//   signIn a script in samples/ that signs in to the sample workspace. It gets
//          the app's address and returns the cookies to read the pages with.
//   answers { from: address of the running sample app, read: [addresses] },
//          saved for the pages that ask for them
//
// The copy lands in copies/<id> in the run folder, and publish.cjs sends it.
const fs = require("fs"),
  path = require("path"),
  net = require("net"),
  cp = require("child_process"),
  { spec } = require("./launch.cjs");

const run =
  process.env.HQ_TOUR_ROOT ||
  fs
    .readFileSync(path.resolve(__dirname, "../../../var/native-tour-root"), "utf8")
    .trim();
const folder = (id) => path.join(run, "copies", id);

// Runs first on every page of the copy. A guided copy may look around, but must
// not send anything: not to the product, and not to the site that serves it.
function guard(at) {
  const root = at.replace(/live$/, ""),
    ours = (x) => x.pathname === at || x.pathname.startsWith(root),
    local = (x) => at + x.pathname.replace(/\/$/, "") + x.search;
  const allow = (url, method = "GET") => {
    const x = new URL(url, document.baseURI);
    if (!/^https?:$/.test(x.protocol)) return x.href;
    if (x.origin !== location.origin || !/^(GET|HEAD)$/i.test(method)) return null;
    return ours(x) ? x.href : local(x);
  };
  const send = window.fetch;
  window.fetch = (input, init) => {
    const to = allow(input.url || input, init?.method || input.method);
    return to === null
      ? Promise.resolve(
          Response.json({ error: "This is a guided copy, so nothing can be saved or sent here." }, { status: 503 }),
        )
      : send(to, { headers: input.headers, signal: input.signal, ...init });
  };
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    const to = allow(url, method);
    return open.call(this, to === null ? "GET" : method, to ?? at + "/refused", ...rest);
  };
  navigator.sendBeacon = () => true;
  // A worker would keep admin-only pages on the computer.
  delete Navigator.prototype.serviceWorker;
  // A picture asked for at the product's own address is in the copy too.
  addEventListener(
    "error",
    ({ target: img }) => {
      if (img.tagName !== "IMG") return;
      const x = new URL(img.currentSrc || img.src, document.baseURI);
      if (x.origin === location.origin && !ours(x)) img.src = local(x);
    },
    true,
  );
  addEventListener(
    "submit",
    (e) => /post/i.test(e.target.method) && e.preventDefault(),
    true,
  );
  addEventListener(
    "click",
    (e) => {
      const a = e.target.closest?.("a[href]");
      if (!a || !/^https?:$/.test(a.protocol)) return;
      if (a.origin !== location.origin) {
        a.target = "_blank";
        a.rel = "noopener";
      } else if (!ours(a)) a.href = local(a) + a.hash;
    },
    true,
  );
}

function page(html, at) {
  const first = `<script>(${guard})(${JSON.stringify(at)})</script>`,
    last =
      `<script>window.hqTour=${JSON.stringify({ app: at, media: at.replace(/live$/, "") })}</script>` +
      // After the page has started, so the page does not clear the guide away.
      `<script>addEventListener("load",()=>setTimeout(()=>{const s=document.createElement("script");s.src="${at}/hq-tour.js";document.body.append(s)},300))</script>`;
  html = html
    // The loader that brings the guide in on the computer that records.
    .replace(/<script>(?:(?!<\/script>)[\s\S])*hq-tour\.js[\s\S]*?<\/script>/, "")
    .replace(/<link rel="manifest"[^>]*>/, "");
  if (!/<head[^>]*>/.test(html) || !html.includes("</body>"))
    throw Error("a page has no <head> or </body>");
  return html
    .replace(/<head[^>]*>/, (head) => head + first)
    .replace(/<\/body>(?![\s\S]*<\/body>)/, () => last + "</body>");
}

// An address with a query has a file of its own: /goals?view=mine is kept in
// goals@view=mine.html. The site that serves the copy looks for that name first.
function fileFor(address, html) {
  const x = new URL(address, "http://x"),
    query = [...x.searchParams].map((pair) => pair.join("=")).sort().join(",");
  return (
    (x.pathname.replace(/\/$/, "") || "/index") +
    (query && "@" + query.replace(/[^\w=,.-]/g, "~")) +
    (html ? ".html" : "")
  );
}

async function save(url, address, at, out, headers) {
  const r = await fetch(url, { headers }),
    html = /html/.test(r.headers.get("content-type")),
    file = path.join(out, fileFor(address, html));
  if (!r.ok) throw Error(address + " answered " + r.status);
  if (!new URL(r.url).pathname.endsWith(new URL(url).pathname.replace(/\/$/, "")))
    throw Error(address + " moved to " + r.url);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html ? page(await r.text(), at) : Buffer.from(await r.arrayBuffer()));
}

const keep = (name, omit = []) =>
  !/(^|\/)(\.|hq-tour\.js$)|\.map$/.test(name) &&
  !omit.some((o) => name === o || name.startsWith(o + "/"));

function copyFiles(from, to, omit) {
  if (!fs.existsSync(from)) return;
  for (const name of fs.readdirSync(from, { recursive: true })) {
    const file = path.join(from, name);
    if (!keep(name, omit) || !fs.statSync(file).isFile()) continue;
    fs.mkdirSync(path.dirname(path.join(to, name)), { recursive: true });
    fs.copyFileSync(file, path.join(to, name));
  }
}

function site(cfg, out) {
  copyFiles(cfg.site, out, cfg.omit);
  if (cfg.index) fs.copyFileSync(path.join(out, cfg.index), path.join(out, "index.html"));
  const moved = (url) => (/^\/(?!\/)/.test(url) ? (cfg.at + url).replace(/\/$/, "") : url);
  for (const name of fs.readdirSync(out, { recursive: true })) {
    const file = path.join(out, name),
      css = (s) => s.replace(/(url\(\s*["']?)(\/(?!\/)[^"')]*)/g, (_, a, url) => a + moved(url));
    if (name.endsWith(".css")) fs.writeFileSync(file, css(fs.readFileSync(file, "utf8")));
    // Scripts name files too. Only the addresses the launch file lists are moved.
    if (name.endsWith(".js") && cfg.scripts)
      fs.writeFileSync(
        file,
        fs
          .readFileSync(file, "utf8")
          .replace(/(["'`])(\/[^"'`\s]*)/g, (all, quote, url) =>
            cfg.scripts.some((start) => url.startsWith(start)) ? quote + moved(url) : all,
          ),
      );
    if (!name.endsWith(".html")) continue;
    const html = css(fs.readFileSync(file, "utf8"))
      .replace(/(\s(?:href|src|poster|action)=")([^"]*)/g, (_, a, url) =>
        // The start page answers at two addresses, so nothing may depend on which.
        a + moved(/^[\w.][^:]*$/.test(url) ? new URL(url, "http://x/" + name).pathname : url),
      )
      .replace(/(\s(?:srcset|imagesrcset)=")([^"]*)/g, (_, a, set) =>
        a + set.split(",").map((s) => s.replace(/\S+/, moved)).join(","),
      );
    fs.writeFileSync(file, page(html, cfg.at));
  }
}

const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

async function next(id, cfg, out) {
  // Built in a folder of its own, so a running dev server is left alone.
  const all = path.join(run, "copies", ".build", id),
    dir = path.join(all, cfg.within || ""),
    log = fs.openSync(path.join(run, "log", id + "-copy.log"), "w");
  fs.rmSync(all, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(all), { recursive: true });
  // -c shares the disk blocks with the original, so a copy takes no space.
  cp.execFileSync("cp", ["-cR", cfg.next, all]);
  fs.rmSync(path.join(all, ".git"), { recursive: true, force: true });
  for (const name of [".next", ...(cfg.omit || [])])
    fs.rmSync(path.join(dir, name), { recursive: true, force: true });
  for (const name of fs.readdirSync(dir))
    // Only the settings below. The copy never holds a key.
    if (/^\.env/.test(name)) fs.rmSync(path.join(dir, name));

  for (const [name, changes] of Object.entries(cfg.edit || {})) {
    let text = fs.readFileSync(path.join(dir, name), "utf8");
    for (const [from, to] of changes) {
      if (!text.includes(from)) throw Error(`${id}: ${name} no longer has "${from}"`);
      text = text.replaceAll(from, () => to);
    }
    fs.writeFileSync(path.join(dir, name), text);
  }

  const own = fs.readdirSync(dir).find((n) => /^next\.config\.(js|mjs|cjs|ts|mts)$/.test(n));
  if (own) fs.renameSync(path.join(dir, own), path.join(dir, own.replace("config", "own")));
  const from = own ? JSON.stringify("./" + own.replace("config", "own")) : null;
  fs.writeFileSync(
    path.join(dir, own?.endsWith("ts") ? "next.config.ts" : "next.config.mjs"),
    (from ? `import own from ${from};\n` : "const own = {};\n") +
      `export default async (...args: never) => {
  const base = typeof own === "function" ? await own(...args) : own;
  return { ...base, basePath: ${JSON.stringify(cfg.at)}, output: undefined, distDir: ".next",
    images: { ...base.images, unoptimized: true }, typescript: { ignoreBuildErrors: true } };
};\n`.replace("...args: never", own?.endsWith("ts") ? "...args: any[]" : "...args"),
  );
  const options = {
    cwd: dir,
    stdio: ["ignore", log, log],
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      TMPDIR: process.env.TMPDIR,
      NEXT_TELEMETRY_DISABLED: "1",
      ...cfg.env,
    },
  };
  const bin = path.join(dir, "node_modules/next/dist/bin/next");
  if (cp.spawnSync(process.execPath, [bin, "build"], options).status)
    throw Error(id + ": the build failed. See log/" + id + "-copy.log");

  copyFiles(path.join(dir, "public"), out);
  copyFiles(path.join(dir, ".next/static"), path.join(out, "_next/static"));

  const built = JSON.parse(fs.readFileSync(path.join(dir, ".next/prerender-manifest.json")));
  const pages =
    cfg.pages || Object.keys(built.routes).filter((r) => !/\/_|\.\w+$/.test(r));
  const port = await freePort(),
    server = cp.spawn(process.execPath, [bin, "start", "-H", "127.0.0.1", "-p", port], options);
  try {
    const base = `http://127.0.0.1:${port}${cfg.at}`;
    for (let tries = 0; ; tries++)
      try {
        await fetch(base);
        break;
      } catch (e) {
        if (tries > 100) throw e;
        await new Promise((r) => setTimeout(r, 200));
      }
    const cookie = cfg.signIn && (await require("./samples/" + cfg.signIn)(base));
    for (const address of pages)
      await save(base + address.replace(/^\/(?=\?|$)/, ""), address, cfg.at, out, cookie ? { cookie } : {});
  } finally {
    server.kill();
  }
  const index = path.join(out, "index.html");
  if (cfg.index) fs.copyFileSync(path.join(out, cfg.index), index);
  fs.rmSync(all, { recursive: true, force: true });
}

// A product may hold hundreds of pictures that its tour never shows.
function trim(out, files) {
  const names = files.filter((n) => /\.(html|css)$/.test(n)),
    text = names.map((n) => fs.readFileSync(path.join(out, n), "utf8")).join("\n");
  for (const name of files)
    if (!/^_next\/|\.js(on)?$/.test(name) && !names.includes(name) && !text.includes(path.basename(name)))
      fs.rmSync(path.join(out, name));
}

const filesIn = (out) =>
  fs
    .readdirSync(out, { recursive: true })
    .filter((n) => fs.statSync(path.join(out, n)).isFile());

async function make(id) {
  const cfg = spec(id).copy,
    out = folder(id);
  if (!cfg) throw Error(id + ': its launch file has no "copy"');
  if (!/^\/[\w/-]+\/live$/.test(cfg.at)) throw Error(id + ': "at" must end in /live');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  await (cfg.next ? next(id, cfg, out) : site(cfg, out));
  if (cfg.trim) trim(out, filesIn(out));
  if (cfg.add) copyFiles(cfg.add, out);
  for (const address of cfg.answers?.read || [])
    await save(cfg.answers.from + address, address, cfg.at, out);
  if (!fs.existsSync(path.join(out, "index.html"))) throw Error(id + ": no start page");
  const files = filesIn(out);
  const size = files.reduce((n, f) => n + fs.statSync(path.join(out, f)).size, 0);
  console.log(id, files.length + " files,", (size / 1e6).toFixed(1) + " MB", out);
}

module.exports = { folder };
if (require.main === module)
  (async () => {
    const ids = process.argv.slice(2);
    if (!ids.length) throw Error("usage: node copy.cjs <id> [<id> ...]");
    for (const id of ids) await make(id);
  })().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
