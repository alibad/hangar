// Copies the real-people kit into another app, or checks that its copy is current.
//
//   node kits/real-people/install.mjs <folder> --store firestore|blob [--no-view] [--js]
//   node kits/real-people/install.mjs <folder>            update a copy, with the choices made before
//   node kits/real-people/install.mjs <folder> --check    say whether the copy is current; changes nothing
//
// <folder> is where the kit goes, for example ../notes/src/lib/real-people. --js writes plain JavaScript for an app
// without a TypeScript build. The choices are kept in kit.json beside the copy.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const KIT = dirname(fileURLToPath(import.meta.url));
const NOTE = "// Installed from Hangar's kits/real-people. Change it there and install it again; edits here are lost.\n";

/** The files a copy with these choices holds, by name. */
export async function kitFiles({ store, view = true, js = false }) {
  if (store !== "firestore" && store !== "blob") throw new Error("Choose where visitors are kept: --store firestore or --store blob.");
  const names = ["real-people.ts", "people-rules.ts", "people-client.ts", "people-server.ts", `people-store-${store}.ts`, ...(view && !js ? ["funnel-view.tsx", "funnel-drill.tsx"] : [])];
  const files = {};
  for (const name of names) {
    let text = (await readFile(join(KIT, name), "utf8")).replaceAll("\r\n", "\n");
    if (js) {
      const { transform } = await import("esbuild");
      text = (await transform(text, { loader: "ts", format: "esm", target: "es2022" })).code
        .replace(/from "(\.\/[\w-]+)"/g, 'from "$1.js"');
    }
    files[js ? name.replace(/\.ts$/, ".js") : name] = text.startsWith('"use client"') ? text.replace('"use client";\n', `"use client";\n${NOTE}`) : NOTE + text;
  }
  files["kit.json"] = JSON.stringify({ kit: "real-people", store, view: view && !js, js }, null, 2) + "\n";
  return files;
}

async function main(args) {
  const folder = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--store");
  if (!folder) throw new Error("Name the folder the kit goes in.");
  const target = resolve(folder);
  const before = await readFile(join(target, "kit.json"), "utf8").then(JSON.parse, () => ({}));
  const store = args.includes("--store") ? args[args.indexOf("--store") + 1] : before.store;
  const files = await kitFiles({ store, view: args.includes("--no-view") ? false : before.view, js: args.includes("--js") || before.js });
  const old = [];
  for (const [name, text] of Object.entries(files)) {
    const there = await readFile(join(target, name), "utf8").catch(() => "");
    if (there.replaceAll("\r\n", "\n") !== text) old.push(name);
  }
  if (args.includes("--check")) {
    console.log(old.length ? `Not current: ${old.join(", ")}` : "Current.");
    process.exitCode = old.length ? 1 : 0;
    return;
  }
  await mkdir(target, { recursive: true });
  for (const name of old) await writeFile(join(target, name), files[name]);
  console.log(old.length ? `Wrote ${old.join(", ")} to ${target}` : "Already current.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
