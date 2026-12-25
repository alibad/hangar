// Make one app part of another, or take it out again. Reels, captions and picks are kept either way.
// node scripts/instagram-merge.mjs STUDIO_DIR FROM INTO      node scripts/instagram-merge.mjs STUDIO_DIR FROM --undo
import { existsSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { openStudio } from "../src/lib/instagram/store.ts";
import { mergeApp, splitApp } from "../src/lib/instagram/dispatch.ts";
const [root, from, into] = process.argv.slice(2);
assert(root && from && into && existsSync(join(root, "studio.sqlite")), "Give the studio folder, the app, and the app it joins or --undo.");
const db = openStudio(root);
try {
  console.log(into === "--undo" ? { back: splitApp(db, from) } : { moved: mergeApp(db, from, into) });
} finally {
  db.close();
}
