// Copies the admin kit into an app, or checks that its copy is current.
//
//   node kits/admin/install.mjs ../notes/src/components/admin-kit
//   node kits/admin/install.mjs ../notes/src/components/admin-kit --check    changes nothing

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const KIT = dirname(fileURLToPath(import.meta.url));
const NOTE = "Installed from Hangar's kits/admin. Change it there and install it again; edits here are lost.";
const read = async (path) => (await readFile(path, "utf8")).replaceAll("\r\n", "\n");

/** Tailwind 3 refuses `@layer base` outside its own stylesheet, and there any layer already gives way to the app's styles. */
async function tailwind3(folder) {
  for (let at = folder; ; at = dirname(at)) {
    const text = await readFile(join(at, "package.json"), "utf8").catch(() => null);
    if (text) {
      const { dependencies, devDependencies } = JSON.parse(text);
      return /^\D*3\b/.test({ ...dependencies, ...devDependencies }.tailwindcss ?? "");
    }
    if (dirname(at) === at) return false;
  }
}

export async function kitFiles(folder = KIT) {
  const css = await read(join(KIT, "admin-kit.css"));
  return {
    "admin-kit.tsx": (await read(join(KIT, "admin-kit.tsx"))).replace('"use client";\n', `"use client";\n// ${NOTE}\n`),
    "admin-kit.css": `/* ${NOTE} */\n${(await tailwind3(folder)) ? css.replaceAll("@layer base", "@layer adm") : css}`,
  };
}

async function main(args) {
  const folder = args.find((a) => !a.startsWith("--"));
  if (!folder) throw new Error("Name the folder the kit goes in.");
  const target = resolve(folder);
  const files = await kitFiles(target);
  const old = [];
  for (const [name, text] of Object.entries(files)) if ((await read(join(target, name)).catch(() => "")) !== text) old.push(name);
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
  main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
