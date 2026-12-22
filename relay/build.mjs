import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { notices } from "./wire.mjs";

const preview = process.argv.includes("--preview");
const out = preview ? "var/relay-preview" : "var/relay-dist";
const hosted = process.argv.includes("--hosted");
if (hosted && !process.env.VERCEL && process.env.HANGAR_RUNTIME !== "hosted") process.exit(0);
const goOnly = hosted || process.argv.includes("--go");
mkdirSync(out + "/web", { recursive: true });
const common = { bundle: true, minify: true, legalComments: "inline", logLevel: "warning" };
if (!goOnly && !preview) await build({ ...common, entryPoints: ["relay/server.mjs"], outfile: out + "/server.cjs", format: "cjs",
  platform: "node", target: "node22", define: { "process.env.WS_NO_BUFFER_UTIL": '"1"', "process.env.WS_NO_UTF_8_VALIDATE": '"1"' } });
const client = await build({ ...common, entryPoints: ["relay/client.tsx"], outfile: out + "/web/app.js",
  platform: "browser", target: "safari16", jsx: "automatic", metafile: true, define: { "process.env.NODE_ENV": '"production"' } });
for (const path of Object.keys(client.metafile.inputs)) {
  if (/^(config|var|src\/app\/api)\/|^relay\/(host|server|broker)\./.test(path)) throw Error("Unexpected private module in relay client");
}
if (/["'`]\/api\/|127\.0\.0\.1|localhost|\/Users\//.test(readFileSync(out + "/web/app.js", "utf8"))) {
  throw Error("Local endpoint or machine path in relay client");
}
for (const asset of ["index.html","Dockerfile","fly.toml"]) cpSync("relay/" + asset, out + (asset === "index.html" ? "/web/" : "/") + asset);
cpSync("public/mobile.webmanifest", out + "/web/mobile.webmanifest");
cpSync("relay/sw.js", out + "/web/sw.js");
for (const size of [32,64,192,512]) cpSync("public/icons/icon-" + size + ".png", out + "/web/icon-" + size + ".png");
const libraries = ["ws","tweetnacl","react","react-dom","scheduler","lucide-react"];
const licenses = libraries.map(pkg => pkg + "\n" + readFileSync("node_modules/" + pkg + "/LICENSE", "utf8"));
writeFileSync(out + "/web/licenses.txt", [readFileSync("LICENSE", "utf8"), notices, ...licenses].join("\n\n"));
const site = goOnly && !preview ? "public" : out + "/branded";
mkdirSync(site + "/go", { recursive: true });
for (const file of ["app.js", "app.css", "licenses.txt"]) cpSync(out + "/web/" + file, site + "/go/" + file);
cpSync("relay/sw.js", site + "/go-worker.js");
const manifest = JSON.parse(readFileSync("public/mobile.webmanifest", "utf8"));
writeFileSync(site + "/go.webmanifest", JSON.stringify({ ...manifest, name: "Hangar", start_url: "/go", scope: "/go", id: "/go" }));
const html = readFileSync("relay/index.html", "utf8").replace("/mobile.webmanifest", "/go.webmanifest")
  .replace("/app.js", "/go/app.js").replace("/app.css", "/go/app.css");
writeFileSync(site + "/go.html", html);
console.log("Hangar phone client ready in " + site);
