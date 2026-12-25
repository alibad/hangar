import {
  approveWeek,
  check,
  deadline,
  claimRelease,
  reviewEdit,
  releaseReceipt,
  type openStudio,
  type Story,
  type ReviewProduct,
  type Aside,
  type Brand,
} from "./store.ts";
import { metaFor } from "./meta.ts";
import { readClip } from "./media.ts";
import type { LinkReport } from "./destinations";

type Db = ReturnType<typeof openStudio>;
const passedKey = (host: string) => "passed:" + host;
/** Apps off the posting list. Only this note is added: their rows, Reels and picks stay as they were. */
export const asideApps = (db: Db) => db.get<Aside>("aside") ?? {};
export function reviewProducts(db: Db) {
  const aside = asideApps(db);
  return db.get<ReviewProduct[]>("review")?.filter((row) => !Object.hasOwn(aside, row.host)).map((row): ReviewProduct => {
    if (!row.handle || row.delivery === "unverified") return row;
    try {
      if (metaFor(row.handle)) return { ...row, delivery: "api" };
      return { ...row, delivery: row.composer ? "browser" : "unverified" };
    } catch {
      return { ...row, delivery: "unverified" };
    }
  });
}

const linedUp = (p: Story) => !!p.release && p.release.mode !== "content" && ["queued", "sending", "scheduled", "check"].includes(p.release.status);
/** Take an app off the posting list, or bring it back. */
export function setAside(db: Db, host: string, as: unknown) {
  check(as === "tool" || as === "off" || as === "on", "Choose what to do with this app.");
  db.tx(() => {
    const { [host]: saved, ...rest } = asideApps(db);
    check(saved?.as !== "merged", "This app is part of another one now.", 409);
    check(as === "on" || !db.all().some((p) => p.host === host && linedUp(p)), "This app has a post lined up. Cancel it first.", 409);
    db.set("aside", as === "on" ? rest : { ...rest, [host]: { as, at: new Date().toISOString() } });
  });
}
/** Make one app part of another. Its Reels move over with their picks, and splitApp puts each one back. */
export function mergeApp(db: Db, from: string, into: string) {
  return db.tx(() => {
    const aside = asideApps(db), roster = db.get<ReviewProduct[]>("review") ?? [];
    check(from !== into && [from, into].every((host) => roster.some((r) => r.host === host)), "Choose two apps from the list.");
    check(!Object.hasOwn(aside, from) && !Object.hasOwn(aside, into), "One of these apps is off the list.", 409);
    const cards = db.all(), mine = cards.filter((p) => p.host === from);
    check(!mine.some((p) => p.release || p.approved || p.remote || p.url), "An app with picked or posted Reels can’t be merged.", 409);
    // Two apps may each have a first story. The ones that move over are numbered after the ones already here.
    const last = Math.max(0, ...cards.filter((p) => p.host === into).map((p) => (p.series ? p.series.volume ?? 1 : 0)));
    for (const p of mine)
      db.move({ ...p, host: into, ...(p.series ? { series: { ...p.series, volume: (p.series.volume ?? 1) + last, merged: from } } : {}) }, from, "merged into " + into);
    db.set(passedKey(into), [...(db.get<string[]>(passedKey(into)) ?? []), ...(db.get<string[]>(passedKey(from)) ?? [])].slice(-200));
    db.set("aside", { ...aside, [from]: { as: "merged", into, at: new Date().toISOString(), moved: mine.map((p) => p.id) } });
    return mine.length;
  });
}
export function splitApp(db: Db, from: string) {
  return db.tx(() => {
    const { [from]: saved, ...rest } = asideApps(db);
    check(saved?.as === "merged" && saved.into, "This app isn’t part of another one.");
    const moved = new Set(saved.moved), cards = db.all();
    const first = Math.min(...cards.filter((p) => moved.has(p.id) && p.series).map((p) => p.series!.volume ?? 1)) - 1;
    const back = cards.filter((p) => moved.has(p.id) && p.host === saved.into);
    check(!back.some((p) => p.release || p.approved || p.remote || p.url), "Some of its Reels are picked or posted. They stay together.", 409);
    for (const { series, ...p } of back) {
      const { merged, ...own } = series ?? { title: "", episode: 0, size: 0 };
      void merged;
      db.move({ ...p, host: from, ...(series ? { series: { ...own, volume: (series.volume ?? 1) - first } } : {}) } as Story, saved.into, "taken out of " + saved.into);
    }
    db.set("aside", rest);
    return back.length;
  });
}

export async function reviewWeek(
  db: Db,
  root: string,
  b: Brand,
  body: Record<string, unknown>,
  probe: () => Promise<LinkReport | undefined>,
) {
  const plan = () => {
    const target = reviewProducts(db)?.find((x) => x.host === b.id);
    check(
      target && (db.brands().find((x) => x.id === b.id)?.revision ?? 0) === b.revision,
      "Profile changed. Refresh and review.",
      409,
    );
    return approveWeek(db.all(), b, target, body);
  };
  for (const p of plan())
    await readClip(root, p.release!.hash).catch(() =>
      check(false, "The video for “" + p.hook + "” is missing or changed. Nothing was approved.", 409),
    );
  const report = await probe();
  check(report && report.link === b.link && !report.issue, report?.issue || "Check the product link first.");
  // Plan again inside the transaction, so nothing that changed meanwhile is approved.
  db.tx(() => {
    plan().forEach((p) => db.save(p, "review-week"));
    passReels(db, b.id, body.passed);
  });
}

export const passedReels = (db: Db) =>
  Object.fromEntries((db.get<ReviewProduct[]>("review") ?? []).map((r) => [r.host, db.get<string[]>(passedKey(r.host)) ?? []]));
/** Reels Ali saw and did not choose. They stay finished and drafted, and come back after the ones not seen yet. */
export function passReels(db: Db, host: string, ids: unknown) {
  if (ids === undefined) return;
  check(Array.isArray(ids) && ids.length <= 3, "Choose up to three Reels.");
  const own = new Set(db.all().filter((p) => p.host === host).map((p) => p.id));
  check(ids.every((id) => own.has(id)), "Wrong app.");
  const key = passedKey(host);
  db.set(key, [...(db.get<string[]>(key) ?? []).filter((id) => !ids.includes(id)), ...ids].slice(-200));
}

/** Save up to three Reels for an app that cannot post yet. Nothing is queued: each needs a posting decision later. */
export async function keepReels(db: Db, root: string, b: Brand, body: Record<string, unknown>) {
  const items = body.items;
  check(Array.isArray(items) && items.length > 0 && items.length <= 3, "Choose one to three Reels.");
  const plan = () => {
    const target = reviewProducts(db)?.find((x) => x.host === b.id);
    check(
      target && (db.brands().find((x) => x.id === b.id)?.revision ?? 0) === b.revision,
      "Profile changed. Refresh and review.",
      409,
    );
    return items.map((item) =>
      reviewEdit(db.card(item.id, item.revision), b, target, { action: "review-approve", mode: "content", hash: item.hash }),
    );
  };
  for (const p of plan())
    await readClip(root, p.release!.hash).catch(() =>
      check(false, "The video for “" + p.hook + "” is missing or changed. Nothing was saved.", 409),
    );
  db.tx(() => {
    plan().forEach((p) => db.save(p, "review-keep"));
    passReels(db, b.id, body.passed);
  });
}

export async function reviewAction(
  db: Db,
  root: string,
  b: Brand,
  p: Story,
  body: Record<string, unknown>,
  probe: () => Promise<LinkReport | undefined>,
) {
  const op = body.action;
  const release = op === "review-approve" && body.mode !== "content";
  const start = op === "review-claim" || op === "review-dispatch";
  const bytes =
    (start || op === "review-approve") && p.media ? await readClip(root, p.media.hash) : undefined;
  const report = start || release ? await probe() : undefined;
  const saved = db.tx(() => {
    const row = db.card(p.id, p.revision);
    if (op === "review-receipt") {
      check(row.release?.delivery === "browser", "Browser delivery required.");
      return db.save(releaseReceipt(row, body, db.all()), op);
    }
    const target = reviewProducts(db)?.find((x) => x.host === b.id);
    check(
      target && (db.brands().find((x) => x.id === b.id)?.revision ?? 0) === b.revision,
      "Profile changed. Refresh and review.",
      409,
    );
    if (release || start)
      check(
        report && report.link === b.link && !report.issue,
        report?.issue || "Check the product link first.",
      );
    if (!start) return db.save(reviewEdit(row, b, target, body), String(op));
    check(
      bytes && (op === "review-claim" ? target.delivery === "browser" : target.delivery === "api"),
      "Wrong delivery method.",
      409,
    );
    return db.save(claimRelease(row, b, target, db.all()), String(op));
  });
  if (op !== "review-dispatch" || saved.release?.status !== "sending" || !bytes) return;
  const r = saved.release;
  const save = (fields: Record<string, unknown>) =>
    db.tx(() =>
      db.save(
        releaseReceipt(db.card(saved.id, saved.revision), { ...fields, claim: r.claim }, db.all()),
        "meta receipt",
      ),
    );
  let submitted = false;
  let mediaId = "";
  try {
    const client = metaFor(r.handle!);
    check(client, "Meta configuration unavailable.");
    await client.verify();
    const upload = await client.create(r.caption);
    await client.upload(upload.uploadUrl, bytes);
    for (let attempt = 0; attempt <= 5; attempt++) {
      const status = await client.status(upload.id);
      if (status === "ready") {
        db.card(saved.id, saved.revision);
        check(
          (db.brands().find((x) => x.id === b.id)?.revision ?? 0) === r.profileRevision &&
            Date.now() <= deadline(r),
          "Approval expired.",
        );
        submitted = true;
        mediaId = await client.publish(upload.id);
        save({ status: "published", url: await client.permalink(mediaId) });
        return;
      }
      if (status === "published") submitted = true;
      if (status !== "pending" || attempt === 5) break;
      await new Promise((resolve) => setTimeout(resolve, 60000));
    }
  } catch {
    // A timeout after publish can mean success. Never retry or leak provider credentials.
  }
  save(
    submitted
      ? {
          status: "check",
          detail: "Check Meta before any further action." + (mediaId ? " Media ID " + mediaId : ""),
        }
      : {
          status: "blocked",
          beforeSubmit: true,
          detail: "Preparation stopped before publication. Check Meta and approve again.",
        },
  );
}
