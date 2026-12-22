const fs = require("fs"),
  path = require("path"),
  net = require("net"),
  cp = require("child_process"),
  apps = require("../apps.json");
const spec = (id) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, "launches", id + ".json")));
const port = (id) => spec(id).port || apps[id][0] + 1000;
async function up(id) {
  return new Promise((resolve) => {
    const s = net.connect(port(id), "127.0.0.1");
    let done = (b) => {
      s.destroy();
      resolve(b);
    };
    s.setTimeout(1200, () => done(false));
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
  });
}
async function start(id, run) {
  if (!Object.hasOwn(apps, id)) throw Error("Unknown product");
  const cfg = spec(id);
  const running = await up(id);
  if (running && !cfg.before) return;
  if (!running && cfg.external) throw Error("Start " + apps[id][1] + " first.");
  const log = fs.openSync(path.join(run, "log", id + ".log"), "a");
  function spawn(args) {
    const proc = cp.spawn(args[0], args.slice(1), {
      cwd: cfg.cwd || __dirname,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", ...cfg.env },
      stdio: ["ignore", log, log],
      detached: true,
    });
    proc.unref();
    proc.on("error", (e) => console.error(e.message));
    return proc;
  }
  // Dependencies can restart independently from a running frontend. Each hook checks its own service.
  if (cfg.before) spawn(cfg.before);
  if (running) {
    fs.closeSync(log);
    return;
  }
  const proc = spawn(
    cfg.cmd || [
      process.execPath,
      path.join(__dirname, "static.cjs"),
      cfg.static,
      String(port(id)),
    ],
  );
  fs.closeSync(log);
  const pid = proc.pid;
  if (pid) fs.writeFileSync(path.join(run, "log", id + ".pid"), String(pid));
  return proc;
}
module.exports = { spec, port, start, up };
if (require.main === module)
  (async () => {
    for (const id of process.argv.slice(3))
      try {
        await start(id, process.argv[2]);
        console.log(id, port(id));
      } catch (e) {
        console.log(id, e.message);
      }
  })();
