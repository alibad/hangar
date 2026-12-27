// Copy an app's films, narration and guided app copy to the private store that its admin reads.
//
//   node publish.cjs [--dry-run] <id> [<id> ...]
//
// Each admin page reads <id>/manifest.json, so a new recording appears there
// without changing or deploying the app. Only changed files are sent, and the
// manifest goes last, so a page never lists a film that has not arrived.
const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto"),
  cp = require("child_process"),
  { guide, code } = require("./package.cjs"),
  { spec } = require("./launch.cjs"),
  { folder } = require("./copy.cjs");

const vars = path.resolve(__dirname, "../../../var"),
  // A Vercel project that holds nothing but this store's connection.
  store = process.env.HQ_WALKTHROUGH_STORE || path.join(vars, "walkthrough-store"),
  run =
    process.env.HQ_TOUR_ROOT ||
    fs.readFileSync(path.join(vars, "native-tour-root"), "utf8").trim(),
  dry = process.argv.includes("--dry-run"),
  ids = process.argv.slice(2).filter((a) => !a.startsWith("--"));

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".vtt": "text/vtt; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".css": "text/css; charset=utf-8",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff2": "font/woff2",
};
const type = (name) => types[path.extname(name)] || "application/octet-stream";
const pair = (text) => {
  const [en, ar] = text.split("|");
  return { en, ar: ar || en };
};
const hash = (body) =>
  crypto.createHash("sha256").update(body).digest("hex").slice(0, 16);
const seconds = (stamp) =>
  stamp.split(":").reduce((total, part) => total * 60 + Number(part), 0);

// The guided copy an app can serve itself: static builds only. Apps whose tour
// needs a local server or emulator keep opening on the computer that runs it.
function appCopy(id) {
  const { copy, omit = [], static: built } = spec(id),
    dir = copy ? folder(id) : built;
  if (!dir) return null;
  if (!fs.existsSync(dir)) throw Error(id + ": run copy.cjs " + id + " first");
  const files = new Map();
  for (const name of fs.readdirSync(dir, { recursive: true })) {
    const file = path.join(dir, name);
    if (!fs.statSync(file).isFile()) continue;
    if (omit.some((o) => name === o || name.startsWith(o + "/"))) continue;
    // Debug symbols, and a worker that has nothing to do here.
    if (/\.symbols$|(^|\/)flutter_service_worker\.js$|(^|\/)\./.test(name))
      continue;
    files.set(name.split(path.sep).join("/"), fs.readFileSync(file));
  }
  if (copy) {
    // Its pages already carry the guide and the address they are served from.
    files.set("hq-tour.js", Buffer.from(code(id)));
    return files;
  }
  const page = files.get("index.html")?.toString();
  if (!page) throw Error(id + ": no index.html in " + dir);
  // {{files}} is the address of this app's folder. Whoever serves the page fills it in.
  const start =
    '<script>window.hqTour={app:"{{files}}/live",media:"{{files}}/"}</script>' +
    '<script src="hq-tour.js" defer></script>';
  const hosted = page
    .replace(/<script>(?:(?!<\/script>)[\s\S])*hq-tour\.js[\s\S]*?<\/script>/, "")
    .replace(/<link rel="manifest"[^>]*>/, "")
    .replace(
      /<base href="[^"]*">/,
      // Without workers, no app can keep an admin-only page on the computer.
      '<base href="{{files}}/live/"><script>delete Navigator.prototype.serviceWorker</script>',
    )
    .replace("</body>", start + "</body>");
  if (!hosted.includes('<base href="{{files}}') || !hosted.includes(start))
    throw Error(id + ": index.html needs a <base> and a </body>");
  files.set("index.html", Buffer.from(hosted));
  files.set("hq-tour.js", Buffer.from(code(id)));
  const boot = files.get("flutter_bootstrap.js")?.toString();
  if (boot)
    files.set(
      "flutter_bootstrap.js",
      Buffer.from(
        boot.replace(/serviceWorkerSettings:\s*\{[\s\S]*?\}\s*(?=\}\);)/, ""),
      ),
    );
  return files;
}

// For a web app whose tour changes nothing in the account: the player alone. The
// app loads it from its own admin address, so only an admin can start a tour.
function player(id) {
  const start =
    'window.hqTour={app:"",media:new URL(".",document.currentScript.src).pathname};\n';
  return Buffer.concat([Buffer.from(start), Buffer.from(code(id))]);
}

function collect(id) {
  const data = guide(id),
    dir = path.join(run, "media", id),
    files = new Map(),
    add = (name) => {
      const file = path.join(dir, name);
      if (!fs.existsSync(file)) return false;
      files.set(name, fs.readFileSync(file));
      return true;
    };
  const tours = [
    { role: pair("Overview|نظرة عامة"), title: pair(data.title), scenes: data.scenes.map((_, i) => i) },
    ...data.roles.map(([role, title], i) => ({
      role: pair(role),
      title: pair(title),
      scenes: [i * 2, i * 2 + 1].filter((n) => data.scenes[n]),
    })),
  ].map((tour, n) => {
    const films = {};
    for (const lang of ["en", "ar"]) {
      const name = "tour-" + n + "-" + lang;
      if (!add(name + ".mp4") || !add(name + ".vtt")) continue;
      const cues = [
        ...files.get(name + ".vtt").toString().matchAll(/([\d:.]+) --> ([\d:.]+)/g),
      ].map((m) => [seconds(m[1]), seconds(m[2])]);
      films[lang] = {
        file: name + ".mp4",
        captions: name + ".vtt",
        seconds: Math.round(cues.at(-1)?.[1] || 0),
        starts: cues.map((c) => c[0]),
      };
    }
    const labels = tour.scenes.map((i) => pair(data.scenes[i].label));
    // The overview shows its drawn opening, or else its last chapter, so it does not look
    // like the first role's tour.
    const poster =
      "poster-" + (!n && data.opening ? "opening" : tour.scenes.at(n ? 0 : -1)) + ".jpg";
    return {
      tour: n,
      role: tour.role,
      title: tour.title,
      chapters:
        n || !data.opening
          ? labels
          : [pair(data.opening.label), ...labels, pair(data.closing.label)],
      poster: add(poster) ? poster : null,
      films,
    };
  });
  for (const scene of data.scenes)
    for (const name of Object.values(scene.audio)) add(name + ".mp3");
  const live = appCopy(id),
    inApp = !live && spec(id).inApp;
  // The player offers single chapters for download.
  if (live || inApp)
    data.scenes.forEach((_, i) => {
      for (const lang of ["en", "ar"]) add("scene-" + i + "-" + lang + ".mp4");
    });
  for (const [name, body] of live || []) files.set("live/" + name, body);
  if (inApp) files.set("tour.js", player(id));
  return {
    files,
    manifest: {
      version: 1,
      id,
      brand: data.brand,
      motion: fs.existsSync(path.join(dir, "motion", "scenes.json")),
      live: Boolean(live),
      // Where the tour starts in the app itself, for an app that loads the player from its admin.
      inApp: inApp ? data.scenes[0].path : null,
      tours,
    },
  };
}

// The same get and put as the Vercel store, for an app that keeps its films in its
// own Firebase bucket. Borrows a short-lived token from the gcloud login. The bucket's
// rules decide who reads: no public address and no download token is made.
let token;
function bucket(name) {
  token ||= cp.execFileSync("gcloud", ["auth", "print-access-token"], { encoding: "utf8" }).trim();
  const api = "https://storage.googleapis.com/",
    objects = "storage/v1/b/" + name + "/o",
    call = async (url, options = {}) => {
      const r = await fetch(api + url, {
        ...options,
        headers: { ...options.headers, authorization: "Bearer " + token },
      });
      if (!r.ok && r.status !== 404)
        throw Error(name + ": " + r.status + " " + (await r.text()).slice(0, 300));
      return r;
    };
  return {
    async get(file) {
      const r = await call(objects + "/" + encodeURIComponent("walkthroughs/" + file) + "?alt=media");
      return r.ok ? { stream: r.body } : null;
    },
    async put(file, body, { contentType }) {
      const edge = "hangar-" + crypto.randomUUID(),
        about = { name: "walkthroughs/" + file, contentType, cacheControl: "private, max-age=0" },
        r = await call("upload/" + objects + "?uploadType=multipart", {
          method: "POST",
          headers: { "content-type": "multipart/related; boundary=" + edge },
          body: Buffer.concat([
            Buffer.from(
              `--${edge}\r\ncontent-type: application/json; charset=utf-8\r\n\r\n${JSON.stringify(about)}\r\n` +
                `--${edge}\r\ncontent-type: ${contentType}\r\n\r\n`,
            ),
            Buffer.from(body),
            Buffer.from(`\r\n--${edge}--\r\n`),
          ]),
        });
      if (!r.ok) throw Error(name + ": no such bucket");
    },
  };
}

async function publish(id, blob) {
  const { files, manifest } = collect(id),
    access = "private",
    old = await blob
      .get(id + "/manifest.json", { access, useCache: false })
      .then((r) => (r ? new Response(r.stream).json() : null)),
    hashes = Object.fromEntries([...files].map(([n, body]) => [n, hash(body)])),
    changed = [...files].filter(([n]) => old?.files?.[n] !== hashes[n]),
    size = changed.reduce((total, [, body]) => total + body.length, 0);
  console.log(
    id,
    files.size + " files,",
    changed.length + " to send,",
    (size / 1e6).toFixed(1) + " MB",
    manifest.live
      ? "with the app copy"
      : manifest.inApp
        ? "with the player for the app itself"
        : "films only",
  );
  if (dry) return;
  const queue = [...changed];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let next; (next = queue.pop()); )
        await blob.put(id + "/" + next[0], next[1], {
          access,
          allowOverwrite: true,
          contentType: type(next[0]),
          cacheControlMaxAge: 60,
        });
    }),
  );
  await blob.put(
    id + "/manifest.json",
    JSON.stringify({ ...manifest, publishedAt: new Date().toISOString(), files: hashes }),
    { access, allowOverwrite: true, contentType: types[".json"], cacheControlMaxAge: 60 },
  );
  console.log(id, "published");
}

module.exports = { collect };
if (require.main === module) {
  if (!ids.length) {
    console.error("usage: node publish.cjs [--dry-run] <id> [<id> ...]");
    process.exit(2);
  }
  const vercel = ids.some((id) => !spec(id).firebase);
  if (vercel && (!process.env.BLOB_STORE_ID || !process.env.VERCEL_OIDC_TOKEN)) {
    // Borrow a short-lived credential for the store from the Vercel login. Nothing is saved.
    const child = cp.spawnSync(
      "vercel",
      ["env", "run", "--cwd", store, "--", process.execPath, __filename, ...process.argv.slice(2)],
      { stdio: "inherit", env: { ...process.env, HQ_WALKTHROUGH_STORE: store } },
    );
    process.exit(child.status ?? 1);
  }
  (async () => {
    const blob = vercel && require(path.join(store, "node_modules/@vercel/blob"));
    for (const id of ids) {
      const { firebase } = spec(id);
      await publish(id, firebase ? bucket(firebase) : blob);
    }
  })().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
