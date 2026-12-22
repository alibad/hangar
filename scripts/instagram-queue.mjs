// This command consumes authorizations. It cannot create, change or renew one.
import assert from "node:assert/strict";
import { seriesCoverage } from "./instagram-series-audit.mjs";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { readClip } from "../src/lib/instagram/media.ts";
import { dateInDubai } from "../src/lib/instagram/store.ts";

const endpoint = "http://127.0.0.1:8003/api/products/instagram";
async function call(body) {
  const response = await fetch(endpoint, {
    redirect: "error",
    signal: AbortSignal.timeout(650000),
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Hangar": "1" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!response.headers.get("content-type")?.includes("application/json")) {
    await response.body?.cancel();
    throw new Error(
      response.status === 404
        ? "Hangar is missing /api/products/instagram. Check the live console build before processing approvals."
        : `Hangar returned HTTP ${response.status} without a JSON queue. Check the local console.`,
    );
  }
  const data = await response.json();
  assert(response.ok && data.review?.length, data.error || "Review queue unavailable.");
  return data;
}
const data = await call();
const [cmd = "status", id, claim, value, proof] = process.argv.slice(2);
const hostMap = new Map(data.review.map((x) => [x.host, x]));
const items = data.stories.filter((p) => hostMap.has(p.host));
const now = Date.now();
function due(r) {
  const wait = Date.parse(r.when) - now;
  return (
    r.status === "queued" &&
    (wait <= 0 ||
      (r.delivery === "browser" && r.mode === "timed" && wait >= 1200000 && wait <= 28 * 86400000))
  );
}
if (cmd === "status") {
  const tasks = items
    .filter((p) => p.state === "Revise" || (p.release && !["ready", "published"].includes(p.release.status)))
    .map((p) => ({
      host: p.host,
      id: p.id,
      revision: p.revision,
      state: p.state,
      delivery: p.release?.delivery,
      status: p.release?.status,
      when: p.release?.when,
      due: p.release ? due(p.release) : false,
      detail: p.release?.detail,
    }));
  console.log(
    JSON.stringify(
      {
        day: dateInDubai(),
        products: hostMap.size,
        series: seriesCoverage(data.review, items),
        signup: data.setup && {
          today: data.setup.today ?? null,
          paused: data.setup.paused,
          remaining: data.setup.queue.length,
          awaitingVerification: [
            ...data.setup.entries.filter((e) => hostMap.get(e.host)?.delivery === "none").map((e) => e.host),
            ...data.review.filter((r) => r.ownerConfirmed && r.delivery === "unverified").map((r) => r.host),
          ],
        },
        maintenance: data.maintenance,
        errors: data.maintenanceErrors,
        ready: items.filter((p) => p.release?.status === "ready").length,
        featured: data.review.filter((t) =>
          items.some((p) => p.host === t.host && p.id === t.storyId && p.media),
        ).length,
        briefs: items.filter((p) => p.format === "Editorial brief").length,
        tasks,
      },
      null,
      2,
    ),
  );
} else {
  const p = items.find((p) => p.id === id);
  assert(p?.release, "Select an existing release.");
  const r = p.release;
  const b = data.brands.find((b) => b.id === p.host);
  const target = hostMap.get(p.host);
  const args = { host: p.host, id, revision: p.revision, profileRevision: b.revision };
  const send = async (fields) => (await call({ ...args, ...fields })).stories.find((s) => s.id === id);
  if (cmd === "claim" || cmd === "dispatch") {
    assert(due(r) && r.delivery === (cmd === "claim" ? "browser" : "api"), "No due approval for that route.");
    assert(!b.paused && !target.hold && b.handle === r.handle && r.profileRevision === b.revision);
    const dbPath = process.env.HANGAR_DB_PATH || process.env.BETENSHI_DB_PATH;
    const root = join(
      dbPath
        ? dirname(dbPath)
        : join(homedir(), existsSync(join(homedir(), "betenshi", "betenshi.db")) ? "betenshi" : "hangar"),
      "instagram",
    );
    await readClip(root, r.hash);
    const result = await send({ action: "review-" + cmd });
    console.log(
      JSON.stringify(
        {
          id,
          state: result.state,
          release: result.release,
          file:
            cmd === "claim" && result.release?.status === "sending" ? join(root, r.hash + ".mp4") : undefined,
        },
        null,
        2,
      ),
    );
  } else {
    assert(claim && r.claim === claim && r.delivery === "browser", "Attempt mismatch.");
    if (cmd === "verify") {
      assert(
        p.state === "Sending" &&
          r.status === "sending" &&
          r.profileRevision === b.revision &&
          !b.paused &&
          !target.hold &&
          r.handle === b.handle &&
          r.handle === target.handle &&
          r.composer === target.composer &&
          r.hash === p.media.hash &&
          p.caption === r.caption &&
          Date.parse(r.when) + 900000 >= now &&
          Date.parse(r.started) + 900000 >= now,
      );
      console.log(JSON.stringify(r));
    } else {
      assert(["published", "scheduled", "blocked", "check"].includes(cmd));
      const result = await send({
        action: "review-receipt",
        claim,
        status: cmd,
        ...(cmd === "published"
          ? { url: value }
          : cmd === "scheduled"
            ? { when: value, receipt: proof }
            : { detail: value, beforeSubmit: cmd === "blocked" }),
      });
      console.log({ id, state: result.state, status: result.release.status, url: result.url });
    }
  }
}
