const fs = require("node:fs"),
  path = require("node:path"),
  cp = require("node:child_process");
const supported = new Set([
  "stack",
  "doit",
  "inversion",
  "scribe",
  "early",
  "yoga",
  "leela",
  "handstand",
]);
const busy = new Set();
function mobile(run, id) {
  if (!supported.has(id)) return null;
  const dir = path.join(run, "mobile", id);
  const load = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
  if (!fs.existsSync(path.join(dir, "guide.json"))) return null;
  const cfg = load(path.join(dir, "guide.json"));
  const result = {};
  for (const platform of ["ios", "android"]) {
    const swift = id === "handstand" && platform === "ios";
    if (
      !fs.existsSync(
        swift ? path.join(run, "ios-ready") : path.join(dir, platform + ".id"),
      )
    )
      continue;
    const labels = swift
      ? load(path.join(__dirname, "../handstand.json")).map((x) => x.name)
      : cfg.scenes.map((x) => x.label);
    const roles = swift
      ? [
          ["Athlete|رياضي", "Practice and timer|التدريب والمؤقّت"],
          ["Coach|مدرّب", "Workouts and exercises|البرامج والحركات"],
        ]
      : cfg.roles;
    result[platform] = [
      [
        "Overview|نظرة عامة",
        swift
          ? "From practice to the library|من التدريب إلى المكتبة"
          : cfg.title,
      ],
      ...roles,
    ].map(([role, title], i) => ({
      role,
      title,
      chapters: i ? labels.slice((i - 1) * 2, i * 2) : labels,
    }));
  }
  return result;
}
async function launch(run, id, platform, role, lang) {
  if (
    !["ios", "android"].includes(platform) ||
    !mobile(run, id)?.[platform]?.[role] ||
    !["ar", "en"].includes(lang)
  )
    throw Error("Unknown mobile guide");
  if (busy.has(platform)) throw Error("Launch in progress");
  busy.add(platform);
  const log = fs.openSync(path.join(run, "log", "simulator.log"), "a");
  try {
    const swift = id === "handstand" && platform === "ios";
    const env = {
      ...process.env,
      PATH: [
        process.env.HOME + "/Library/Android/sdk/platform-tools",
        process.env.HOME + "/Library/Android/sdk/emulator",
        "/opt/homebrew/bin",
        "/usr/local/bin",
        process.env.PATH,
      ].join(":"),
    };
    const opts = { env, stdio: ["ignore", log, log] };
    if (id === "doit") {
      const child = cp.spawn(
        "/bin/bash",
        [path.join(__dirname, "../../doit-firebase.sh")],
        { ...opts, detached: true },
      );
      child.unref();
      let ready = false;
      for (let n = 0; n < 65 && !ready; n++) {
        try {
          const res = await fetch("http://127.0.0.1:14402/emulators", {
            signal: AbortSignal.timeout(1000),
          });
          const data = await res.json();
          ready = data.auth?.port === 19099 && data.firestore?.port === 18082;
        } catch {}
        if (!ready) await new Promise((r) => setTimeout(r, 700));
      }
      if (!ready) throw Error("The local demo services are not ready");
    }
    const args = swift
      ? [path.join(__dirname, "../open.sh"), run, String(role), lang]
      : [
          path.join(__dirname, "open.py"),
          run,
          id,
          platform,
          String(role),
          lang,
        ];
    await new Promise((resolve, reject) => {
      const job = cp.spawn(swift ? "/bin/bash" : "python3", args, opts);
      job.once("error", reject);
      job.once("exit", (code) =>
        code === 0 ? resolve() : reject(Error("Mobile app did not start")),
      );
    });
  } finally {
    fs.closeSync(log);
    busy.delete(platform);
  }
}
module.exports = { mobile, launch };
