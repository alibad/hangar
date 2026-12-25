// Posts Reels at the time Ali approved, for accounts connected straight to Instagram.
// It reads approvals and never creates, moves or renews one. Posts that go through Chrome are left to Codex.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { isDue } from "../src/lib/instagram/store.ts";
import { studioRoot } from "./instagram-root.mjs";

export function dueNow(stories, now = Date.now()) {
  return stories
    .filter((p) => p.state === "Approved" && p.release?.delivery === "api" && isDue(p.release, now))
    .sort((a, b) => a.release.when.localeCompare(b.release.when));
}

// One at a time. Each is sent once: Hangar blocks a second try when the outcome is unknown.
export async function postDue(stories, dispatch, now = Date.now()) {
  const results = [];
  for (const p of dueNow(stories, now)) {
    try {
      results.push({ id: p.id, host: p.host, status: (await dispatch(p.id)).release?.status ?? "unknown" });
    } catch (error) {
      results.push({ id: p.id, host: p.host, status: "failed", detail: String(error.message ?? error).slice(0, 300) });
    }
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = join(studioRoot(), "studio.sqlite");
  if (!existsSync(file)) throw Error("No Instagram studio on this computer.");
  const db = new DatabaseSync(file, { readOnly: true });
  const stories = db
    .prepare("SELECT body FROM cards")
    .all()
    .map((row) => JSON.parse(String(row.body)));
  db.close();
  if (process.argv.includes("--list")) {
    console.log(JSON.stringify(dueNow(stories).map((p) => ({ id: p.id, host: p.host, when: p.release.when })), null, 2));
  } else {
    const queue = fileURLToPath(new URL("./instagram-queue.mjs", import.meta.url));
    const results = await postDue(stories, async (id) => {
      const { stdout } = await promisify(execFile)(process.execPath, [queue, "dispatch", id], { timeout: 660000 });
      return JSON.parse(stdout);
    });
    // Silent when nothing is due, so the log only holds real deliveries.
    for (const result of results) console.log(new Date().toISOString(), JSON.stringify(result));
    if (results.some((r) => r.status !== "published")) process.exitCode = 1;
  }
}
