// Local daily upkeep. There is deliberately no scheduling, approval or upload command here.
import { pathToFileURL } from "node:url";
const endpoint = "http://127.0.0.1:8003/api/products/instagram";
export function missing(stories, now = Date.now()) {
  const day = (t) => new Date(t + 14400000).toISOString().slice(0, 10);
  const existing = new Set(stories.map((x) => day(Date.parse(x.when))));
  return Array.from({ length: 7 }, (_, i) => day(now + (i + 1) * 86400000))
    .filter((d) => !existing.has(d))
    .map((d) => d + "T19:00:00+04:00");
}
export async function maintain(call) {
  const data = await call({ action: "prepare" });
  let errors = 0,
    rendered = 0,
    written = 0,
    checked = 0;
  async function safe(body) {
    try {
      return await call(body);
    } catch {
      errors++;
      console.error(body.action, body.host ?? body.id, "failed");
      return null;
    }
  }
  await safe({ action: "links" });
  for (const x of [...data.inactive, ...data.stories]) {
    if (
      !data.configured ||
      !x.approved ||
      x.state === "Approved" ||
      Date.parse(x.when) > Date.now() ||
      Date.parse(x.when) < Date.now() - 8 * 86400000
    )
      continue;
    if (await safe({ action: "sync", id: x.id, revision: x.revision })) checked++;
  }
  for (const b of data.brands) {
    if (b.paused || !b.bio || (data.review && !data.review.some((x) => x.host === b.id))) continue;
    const rows = data.stories.filter((x) => x.host === b.id);
    const args = { host: b.id, profileRevision: b.revision };
    const due = rows.filter(
      (x) =>
        x.state === "Draft" &&
        !x.media &&
        x.format !== "Editorial brief" &&
        Date.parse(x.when) > Date.now() &&
        x.revision === 1,
    );
    for (const when of missing(rows)) {
      const next = await safe({ ...args, action: "write", when });
      if (!next) break;
      const created = next.stories.find(
        (p) => p.host === b.id && p.revision === 1 && Date.parse(p.when) === Date.parse(when),
      );
      if (created) {
        written++;
        due.push(created);
      }
    }
    for (const p of due)
      if (await safe({ ...args, action: "render", id: p.id, revision: p.revision })) rendered++;
  }
  const result = { errors, rendered, written, checked };
  await call({ action: "heartbeat", ...result });
  return result;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await maintain(async (body) => {
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { "X-Hangar": "1", "Content-Type": "application/json" },
      redirect: "error",
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(300000),
    });
    if (!r.ok) throw Error("Hangar responded " + r.status);
    return r.json();
  });
  console.log(new Date().toISOString(), report);
  if (report.errors) process.exitCode = 1;
}
