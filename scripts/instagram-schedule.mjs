// The one Instagram schedule, for every app. It wakes every five minutes and does whatever is due, in Dubai time:
// posts what Ali approved, prepares videos from 6:15, and sends the review email from 9:00.
// It never approves anything. Apps that post through Chrome are handed over by Codex at 8:00.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { maintain } from "./instagram-daily.mjs";
import { postDue } from "./instagram-post.mjs";
import { studioRoot } from "./instagram-root.mjs";
import { mailTurn } from "../src/lib/instagram/mail.ts";
import { dateInDubai } from "../src/lib/instagram/store.ts";

export function dueSteps({ maintenance, mail, log }, now = Date.now()) {
  const sixFifteen = Date.parse(dateInDubai(now) + "T06:15:00+04:00");
  return {
    prepare: now >= sixFifteen && !(maintenance && dateInDubai(Date.parse(maintenance)) === dateInDubai(now)),
    email: !!mail && mail.every !== "off" && mailTurn(log, now),
  };
}

/** Posting goes first because it has a deadline. One failed step never stops the next. */
export async function runSchedule(saved, steps, now = Date.now()) {
  const due = dueSteps(saved, now), done = [];
  const attempt = async (step, run) => {
    try { done.push({ step, ok: true, ...(await run()) }); }
    catch (e) { done.push({ step, ok: false, detail: String(e.message ?? e).slice(0, 300) }); }
  };
  await attempt("post", async () => {
    const results = await steps.post(saved.stories, now);
    return { ok: results.every((r) => r.status === "published"), results };
  });
  if (due.prepare) await attempt("prepare", steps.prepare);
  if (due.email) await attempt("email", steps.email);
  return done.filter((x) => x.step !== "post" || !x.ok || x.results.length);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = join(studioRoot(), "studio.sqlite");
  if (!existsSync(file)) throw Error("No Instagram studio on this computer.");
  const db = new DatabaseSync(file, { readOnly: true });
  const setting = (id) => { const row = db.prepare("SELECT val FROM settings WHERE id=?").get(id); return row && JSON.parse(String(row.val)); };
  const saved = {
    stories: db.prepare("SELECT body FROM cards").all().map((row) => JSON.parse(String(row.body))),
    maintenance: setting("maintenance"), mail: setting("review-mail"), log: setting("review-mail-log"),
  };
  db.close();
  if (process.argv.includes("--list")) console.log(dueSteps(saved));
  else {
    const call = async (body) => {
      const r = await fetch("http://127.0.0.1:8003/api/products/instagram", {
        method: "POST", headers: { "X-Hangar": "1", "Content-Type": "application/json" }, redirect: "error",
        body: JSON.stringify(body), signal: AbortSignal.timeout(300000),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(data.error ?? "Hangar responded " + r.status);
      return data;
    };
    const queue = fileURLToPath(new URL("./instagram-queue.mjs", import.meta.url));
    const done = await runSchedule(saved, {
      post: (stories, now) => postDue(stories, async (id) => JSON.parse((await promisify(execFile)(process.execPath, [queue, "dispatch", id], { timeout: 660000 })).stdout), now),
      prepare: async () => { const result = await maintain(call); return { ok: !result.errors, ...result }; },
      email: async () => { const { log } = (await call({ action: "mail-send", mode: "scheduled" })).mail; return { ok: log?.status !== "failed", status: log?.status, detail: log?.detail }; },
    });
    // Silent when nothing was due, so the log only holds real work.
    for (const step of done) console.log(new Date().toISOString(), JSON.stringify(step));
    if (done.some((x) => !x.ok)) process.exitCode = 1;
  }
}
