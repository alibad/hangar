// Copies the email kit into an app, or checks that its copy is current.
//
//   node kits/email/install.mjs ../notes/src/lib/email            writes email-kit.ts there
//   node kits/email/install.mjs ../notes/functions --js           writes email-kit.js, for code without a TypeScript build
//   node kits/email/install.mjs ../notes/src/lib/email --check    changes nothing

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const KIT = dirname(fileURLToPath(import.meta.url));
const NOTE = "// Installed from Hangar's kits/email. Change it there and install it again; edits here are lost.\n";
const read = async (path) => (await readFile(path, "utf8")).replaceAll("\r\n", "\n");

export async function kitFile(js = false) {
  let text = await read(join(KIT, "email-kit.ts"));
  if (js) {
    const { transform } = await import("esbuild");
    text = (await transform(text, { loader: "ts", format: "esm", target: "es2022" })).code;
  }
  return NOTE + text;
}

async function main(args) {
  const folder = args.find((a) => !a.startsWith("--"));
  if (!folder) throw new Error("Name the folder the kit goes in.");
  const js = args.includes("--js"), path = join(resolve(folder), js ? "email-kit.js" : "email-kit.ts");
  const text = await kitFile(js), current = (await read(path).catch(() => "")) === text;
  if (args.includes("--check")) {
    console.log(current ? "Current." : `Not current: ${path}`);
    process.exitCode = current ? 0 : 1;
    return;
  }
  if (!current) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
  }
  console.log(current ? "Already current." : `Wrote ${path}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
