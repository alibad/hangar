import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { engineCode } from "../src/lib/engine-code.ts";

const engine = join(import.meta.dirname, "..", "engine");
const PYTHONS = process.platform === "win32" ? [["py", "-3"], ["python"]] : [["python3"], ["python"]];
const python = PYTHONS.find(([cmd, ...args]) => spawnSync(cmd, [...args, "-c", "import sys; sys.exit(sys.version_info < (3, 10))"]).status === 0);
function pythonCode(dir) {
  const [cmd, ...args] = python;
  const out = spawnSync(cmd, [...args, "-I", "-c", "import sys; sys.path.insert(0, sys.argv[1]); from hangar_engine import fingerprint; print(fingerprint.code())", dir], { encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  return out.stdout.trim();
}

test("Hangar and the engine agree on which engine code is in the checkout", { skip: !python && "no Python 3.10+" }, () => {
  assert.match(engineCode(engine), /^[0-9a-f]{16}$/);
  assert.equal(engineCode(engine), pythonCode(engine));
});

test("the engine code changes with any engine file, and only with engine files", { skip: !python && "no Python 3.10+" }, t => {
  const dir = mkdtempSync(join(tmpdir(), "hangar-engine-code-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const copy = join(dir, "engine");
  cpSync(engine, copy, { recursive: true, filter: source => !source.includes("__pycache__") });
  const before = engineCode(copy);
  assert.equal(before, engineCode(engine));
  // Not engine code: the World renderer's files and Python caches.
  writeFileSync(join(copy, "world", "extra.js"), "// not Python\n");
  mkdirSync(join(copy, "hangar_engine", "__pycache__"), { recursive: true });
  writeFileSync(join(copy, "hangar_engine", "__pycache__", "x.py"), "cached = 1\n");
  assert.equal(engineCode(copy), before);
  writeFileSync(join(copy, "hangar_engine", "added.py"), "VALUE = 1\n");
  const after = engineCode(copy);
  assert.notEqual(after, before);
  assert.equal(after, pythonCode(copy));
});
