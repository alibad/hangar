const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto"),
  apps = require("../apps.json"),
  { spec } = require("./launch.cjs");

function guide(id) {
  const data = JSON.parse(
    fs.readFileSync(path.join(__dirname, "guides", id + ".json")),
  );
  for (const s of data.scenes) {
    if (!/^\/(?!\/)/.test(s.path) || !s.say.split("|")[1])
      throw Error(id + " invalid guide");
    s.audio = Object.fromEntries(
      ["en", "ar"].map((lang, i) => [
        lang,
        lang +
          "-" +
          crypto
            .createHash("sha256")
            .update(s.say.split("|")[i])
            .digest("hex")
            .slice(0, 12),
      ]),
    );
  }
  return { id, brand: apps[id][1], ...data };
}
function code(id) {
  const esbuild = require(
    path.resolve(__dirname, "../../../../../inner_quest/node_modules/esbuild"),
  );
  const src = (n) => fs.readFileSync(path.join(__dirname, n), "utf8");
  const contents =
    "import {zipSync} from 'fflate';\n" +
    src("client.js") +
    "\nmount(" +
    JSON.stringify(guide(id)) +
    "," +
    JSON.stringify(src("control.css")) +
    ",zipSync)";
  return esbuild.buildSync({
    stdin: { contents, resolveDir: __dirname },
    format: "iife",
    minify: true,
    bundle: true,
    write: false,
  }).outputFiles[0].contents;
}
function bundle(id) {
  const dest = spec(id).public;
  if (!dest) throw Error("Missing destination " + id);
  const file = path.join(dest, "hq-tour.js"),
    script = code(id);
  fs.mkdirSync(dest, { recursive: true });
  if (!fs.existsSync(file) || !fs.readFileSync(file).equals(script)) {
    fs.writeFileSync(file + ".tmp", script);
    fs.renameSync(file + ".tmp", file);
  }
}
module.exports = { guide, code, bundle };
if (require.main === module)
  for (const id of process.argv.length > 2
    ? process.argv.slice(2)
    : fs
        .readdirSync("guides")
        .filter((s) => s.endsWith(".json"))
        .map((s) => s.slice(0, -5)))
    try {
      bundle(id);
    } catch (e) {
      console.warn(id, e.message);
    }
