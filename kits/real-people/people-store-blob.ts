// Keeps visitors in a private Vercel Blob store, for an app without a server-side database. A step is one tiny file
// that is written once: its name says what happened and its upload time says when. Nothing is ever read and rewritten,
// so two steps that land together can't overwrite each other, and a report only lists names.
//
//   people/2026-12/<visitor id>/source.google
//                              /day.2026-12-25
//                              /engaged
//                              /used.<feature>      /member-used
//                              /signed-up.<account> or /existing.<account>      /staff

import { applyStep, type PeopleStore, type StoredVisitor } from "./people-server";
import { utcDay } from "./real-people";

interface Listed { pathname: string; uploadedAt: Date | string }
/** `put`, `list` and `del` from @vercel/blob, with the app's store and credentials already filled in. */
export interface BlobStore {
  put(path: string, body: string, options: { access: "private"; addRandomSuffix: false; allowOverwrite: false; contentType: string }): Promise<unknown>;
  list(options: { prefix: string; cursor?: string; limit?: number }): Promise<{ blobs: Listed[]; hasMore: boolean; cursor?: string }>;
  del(paths: string[]): Promise<unknown>;
}

function toVisitor(files: Listed[]): StoredVisitor {
  const at = (f: Listed) => new Date(f.uploadedAt).getTime();
  const v: StoredVisitor = { firstSeenAt: Math.min(...files.map(at)), days: [], used: {} };
  for (const f of [...files].sort((a, b) => at(a) - at(b))) {
    const name = f.pathname.slice(f.pathname.lastIndexOf("/") + 1);
    const dot = name.indexOf(".");
    const kind = dot < 0 ? name : name.slice(0, dot);
    const value = dot < 0 ? "" : name.slice(dot + 1);
    if (kind === "source") v.source ??= value;
    else if (kind === "day") v.days!.push(value);
    else if (kind === "engaged") v.engagedAt = at(f);
    else if (kind === "member-used") v.memberUsedAt = at(f);
    else if (kind === "staff") v.staff = true;
    else if (kind === "used") {
      v.usedAt ??= at(f);
      v.used![value] = true;
    } else if ((kind === "signed-up" || kind === "existing") && !v.account) {
      v.account = value;
      if (kind === "existing") v.existingMember = true;
      else v.signedUpAt = at(f);
    }
  }
  return v;
}

function fileNames(change: Partial<StoredVisitor>): string[] {
  const names: string[] = [];
  if (change.source) names.push(`source.${change.source}`);
  for (const day of change.days ?? []) names.push(`day.${day}`);
  if (change.engagedAt) names.push("engaged");
  for (const feature of Object.keys(change.used ?? {})) names.push(`used.${feature}`);
  if (change.memberUsedAt) names.push("member-used");
  if (change.staff) names.push("staff");
  if (change.account) names.push(`${change.existingMember ? "existing" : "signed-up"}.${change.account}`);
  return names;
}

export function blobPeople(blob: BlobStore, root = "people"): PeopleStore {
  async function all(prefix: string): Promise<Listed[]> {
    const found: Listed[] = [];
    let cursor: string | undefined;
    do {
      const page = await blob.list({ prefix, cursor });
      found.push(...page.blobs);
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return found;
  }
  const idOf = (f: Listed) => f.pathname.split("/").at(-2)!;
  function byVisitor(files: Listed[]): Map<string, Listed[]> {
    const visitors = new Map<string, Listed[]>();
    for (const f of files) visitors.set(idOf(f), [...(visitors.get(idOf(f)) ?? []), f]);
    return visitors;
  }

  return {
    async record(id, since, step, now) {
      const folder = `${root}/${since}/${id}/`;
      // Only linking an account depends on what came before. The other steps are the same file every time.
      const files = step.stage === "member" ? await all(folder) : [];
      const change = applyStep(files.length ? toVisitor(files) : null, step, now);
      await Promise.all(fileNames(change).map(async (name) => {
        const path = folder + name;
        try {
          await blob.put(path, "1", { access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: "text/plain" });
        } catch (error) {
          // Already there means already counted, and the first time stands.
          const { blobs } = await blob.list({ prefix: path, limit: 1 });
          if (!blobs.some((b) => b.pathname === path)) throw error;
        }
      }));
    },
    async read(since, now) {
      const months = new Set<string>();
      for (let t = since; t <= now; t += 86_400_000) months.add(utcDay(t).slice(0, 7));
      months.add(utcDay(now).slice(0, 7));
      const [files, oldest] = await Promise.all([
        Promise.all([...months].map((m) => all(`${root}/${m}/`))),
        // Names sort by month, so the first file is in the first month counted.
        blob.list({ prefix: `${root}/`, limit: 1 }),
      ]);
      const visitors = [...byVisitor(files.flat()).values()].map(toVisitor);
      const month = oldest.blobs[0]?.pathname.split("/")[root.split("/").length];
      const first = !month ? [] : months.has(month) ? visitors : [toVisitor(await all(`${root}/${month}/`))];
      return {
        visitors: visitors.filter((v) => v.firstSeenAt >= since),
        firstSeenAt: first.length ? first.reduce((min, v) => Math.min(min, v.firstSeenAt), Infinity) : null,
      };
    },
    async forget(account) {
      const files = await all(`${root}/`);
      const paths = [...byVisitor(files).values()]
        .filter((mine) => mine.some((f) => f.pathname.endsWith(`.${account}`)))
        .flatMap((mine) => mine.map((f) => f.pathname));
      for (let i = 0; i < paths.length; i += 500) await blob.del(paths.slice(i, i + 500));
    },
  };
}
