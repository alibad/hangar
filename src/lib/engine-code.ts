import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * Which engine code is in this checkout: the same value as `fingerprint.code()` in
 * engine/hangar_engine/fingerprint.py, which a running engine reports in its status. Change both together.
 */
function files(engine: string): { path: string; name: string }[] {
  const found = [join(engine, "main.py")];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "__pycache__") continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile() && entry.name.endsWith(".py")) found.push(path);
    }
  };
  walk(join(engine, "hangar_engine"));
  return found.filter(path => { try { return statSync(path).isFile(); } catch { return false; } })
    .map(path => ({ path, name: relative(engine, path).split(sep).join("/") }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

let last: { key: string; code: string } | null = null;
export function engineCode(engine: string): string {
  const list = files(engine);
  // Hash again only when a file was added, removed or changed.
  const key = list.map(({ path }) => { const s = statSync(path); return `${path}:${s.size}:${s.mtimeMs}`; }).join("|");
  if (last?.key === key) return last.code;
  const digest = createHash("sha1");
  for (const { path, name } of list) digest.update(Buffer.concat([Buffer.from(`${name}\0`, "utf8"), readFileSync(path), Buffer.from("\0")]));
  last = { key, code: digest.digest("hex").slice(0, 16) };
  return last.code;
}
