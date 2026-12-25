import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { kitFiles } from "../kits/admin/install.mjs";

const INSTALL = fileURLToPath(new URL("../kits/admin/install.mjs", import.meta.url));
const run = (...args) => execFileSync(process.execPath, [INSTALL, ...args], { encoding: "utf8" });

test("the admin kit installs, says when a copy is current, and notices an edited one", async () => {
  const folder = join(await mkdtemp(join(tmpdir(), "admin-kit-")), "admin-kit");
  assert.match(run(folder), /Wrote admin-kit\.tsx, admin-kit\.css/);
  assert.match(run(folder), /Already current/);
  assert.match(run(folder, "--check"), /Current/);
  await writeFile(join(folder, "admin-kit.css"), "/* mine */");
  const check = spawnSync(process.execPath, [INSTALL, folder, "--check"], { encoding: "utf8" });
  assert.equal(check.status, 1);
  assert.match(check.stdout, /Not current: admin-kit\.css/);
  assert.equal(await readFile(join(folder, "admin-kit.css"), "utf8"), "/* mine */", "checking changes nothing");
});

test("an installed kit keeps the client directive first and depends on React alone", async () => {
  const code = (await kitFiles())["admin-kit.tsx"];
  assert.ok(code.startsWith('"use client";\n'));
  const from = [...code.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(from)].sort(), ["react", "react-dom"]);
});

test("an app on Tailwind 3 gets styles its build accepts", async () => {
  const app = await mkdtemp(join(tmpdir(), "admin-kit-"));
  const folder = join(app, "components", "admin-kit");
  await mkdir(folder, { recursive: true });
  for (const [version, layer] of [["^3.4.17", "@layer adm"], ["^4.1.0", "@layer base"]]) {
    await writeFile(join(app, "package.json"), JSON.stringify({ devDependencies: { tailwindcss: version } }));
    run(folder);
    assert.ok((await readFile(join(folder, "admin-kit.css"), "utf8")).includes(`${layer} {`), version);
  }
});
