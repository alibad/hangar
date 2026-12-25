// What a paired browser needs to review Reels: one short list per account, never the whole studio.
import { nextCheck, weekPlan, type Brand, type ReviewProduct, type Story, type Studio } from "./store.ts";
import { publishingBlock } from "./blocker.ts";

const DAY = 86400000;

/** Largest slice of a video in one reply. Sealing it as base64 twice keeps it under the relay's 1 MiB frame. */
export const clipPart = 384 * 1024;

/** Most posters one reply can carry. */
export const stillBatch = 18;

export type ReelCard = {
  id: string; revision: number; hash: string; hook: string; caption: string; seconds: number; kind: string; series?: string;
};
export type ReelDecision = {
  id: string; revision: number; hook: string; state: "scheduled" | "content" | "changes" | "attention";
  when?: string; detail?: string; undo?: "review-cancel" | "review-resolve";
};
export type ReelAccount = {
  host: string; name: string; handle: string | null; profileRevision: number;
  /** Why nothing can be posted for this app yet. Empty when an approval can go out. */
  blocker: string;
  /** When Codex next hands approved posts to Instagram. Null when posts go out directly. */
  check: string | null;
  /** The next evening with no post. Null when blocked, or when the next four weeks are full. */
  slot: string | null;
  /** The free evenings that picks fill, in order. */
  evenings: string[];
  /** This app needs a pick: nothing is lined up for its next evening, or nothing is saved for later. */
  due: boolean;
  waiting: number; live: number; next: ReelCard[]; decided: ReelDecision[];
};
export type ReelBoard = { accounts: ReelAccount[]; waiting: number; due: number };

/** Reels to choose between, each a different kind of video when there is one. Passed ones go to the back. */
export function choices(ready: Story[], passed: string[] = [], count = 3): Story[] {
  const fresh = ready.filter((p) => !passed.includes(p.id));
  const order = [...fresh, ...passed.flatMap((id) => ready.find((p) => p.id === id) ?? [])];
  const picked: Story[] = [];
  const add = (from: Story[], differ: boolean) => {
    for (const p of from) {
      if (picked.length < count && !picked.includes(p) && !(differ && picked.some((x) => x.format === p.format))) picked.push(p);
    }
  };
  add(fresh, true);
  add(fresh, false);
  add(order, false);
  return picked;
}

function decision(p: Story): ReelDecision | null {
  const base = { id: p.id, revision: p.revision, hook: p.hook };
  if (p.state === "Revise") return { ...base, state: "changes", detail: p.feedback?.at(-1)?.text, undo: "review-resolve" };
  const r = p.release;
  if (!r || r.status === "published") return null;
  const undo = p.state === "Approved" && ["ready", "queued", "blocked"].includes(r.status) ? "review-cancel" as const : undefined;
  if (r.status === "blocked" || r.status === "check") return { ...base, state: "attention", detail: r.detail, undo };
  if (r.mode === "content") return { ...base, state: "content", undo };
  return { ...base, state: "scheduled", when: r.when, undo };
}

export function reelBoard(studio: Pick<Studio, "review" | "brands" | "stories" | "destinations">, now = Date.now(), passed: Record<string, string[]> = {}): ReelBoard {
  const accounts = (studio.review ?? []).flatMap((target): ReelAccount[] => {
    const brand = studio.brands.find((b) => b.id === target.host);
    if (!brand) return [];
    const stories = studio.stories.filter((p) => p.host === target.host);
    const blocker = publishingBlock(target, brand, studio.destinations[target.host]?.issue);
    const plan = weekPlan(stories, target.host, target.delivery, now);
    // Content signed off before the account was ready comes back for a posting decision once it is.
    const waiting = plan.ready.flatMap((id) => stories.find((p) => p.id === id && (!blocker || p.state === "Draft")) ?? []);
    const decided = stories.flatMap((p) => waiting.includes(p) ? [] : decision(p) ?? [])
      .sort((a, b) => Number(b.state === "attention") - Number(a.state === "attention") || (a.when ?? "9").localeCompare(b.when ?? "9"));
    if (!waiting.length && !decided.length) return [];
    const slot = blocker ? null : plan.days[0] ?? null;
    const saved = stories.some((p) => p.state === "Approved" && p.release?.mode === "content" && p.release.status === "ready");
    return [{
      host: target.host, name: brand.name, handle: target.handle ?? null, profileRevision: brand.revision, blocker,
      slot, evenings: blocker ? [] : plan.days.slice(0, 3),
      due: !!waiting.length && (blocker ? !saved : !!slot && Date.parse(slot) < now + 2 * DAY),
      check: target.delivery === "browser" ? new Date(nextCheck(now)).toISOString() : null,
      waiting: waiting.length, live: stories.filter((p) => p.state === "Published" || p.state === "Recorded").length,
      next: choices(waiting, passed[target.host]).map((p) => ({
        id: p.id, revision: p.revision, hash: p.media!.hash, hook: p.hook, caption: p.caption, seconds: p.media!.seconds, kind: p.format,
        ...(p.series ? { series: `${p.series.title} · ${p.series.episode} of ${p.series.size}` } : {}),
      })),
      decided: decided.slice(0, 8),
    }];
  }).sort((a, b) => Number(!!a.blocker) - Number(!!b.blocker) || a.name.localeCompare(b.name));
  return {
    accounts,
    waiting: accounts.reduce((n, a) => n + a.waiting, 0),
    // An account is due when it could post tomorrow and nothing is lined up.
    due: accounts.filter((a) => a.due && !a.blocker).length,
  };
}

const actions = {
  clip: ["id", "hash", "part"],
  schedule: ["host", "id", "revision", "profileRevision", "hash", "handle", "when"],
  content: ["host", "id", "revision", "profileRevision", "hash"],
  "send-back": ["host", "id", "revision", "profileRevision", "text"],
  undo: ["host", "id", "revision", "profileRevision", "op"],
  stills: ["shots"],
  logos: [],
  pick: ["host", "profileRevision", "handle", "posts", "passed"],
  keep: ["host", "profileRevision", "reels", "passed"],
  pass: ["host", "profileRevision", "ids"],
} as const;
const text = (v: unknown, pattern: RegExp) => typeof v === "string" && pattern.test(v);
const count = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0;
/** A list of up to `max` items, none repeated, each with exactly these fields. */
const list = (min: number, max: number, fields: Record<string, (v: unknown) => boolean>) => (v: unknown) =>
  Array.isArray(v) && v.length >= min && v.length <= max && new Set(v.map((x) => x?.id)).size === v.length &&
  v.every((x) => x && typeof x === "object" && Object.keys(x).length === Object.keys(fields).length &&
    Object.entries(fields).every(([key, ok]) => Object.hasOwn(x, key) && ok(x[key])));
const ids = (min: number) => (v: unknown) =>
  Array.isArray(v) && v.length >= min && v.length <= 3 && new Set(v).size === v.length && v.every(isId);
const isId = (v: unknown) => text(v, /^[\w-]{1,100}$/);
const isHash = (v: unknown) => text(v, /^[a-f0-9]{64}$/);
const isWhen = (v: unknown) => text(v, /^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/);
const valid: Record<string, (v: unknown) => boolean> = {
  id: isId,
  host: (v) => text(v, /^[\w.:-]{1,255}$/),
  hash: isHash,
  handle: (v) => text(v, /^@?[\w.]{1,30}$/),
  when: isWhen,
  text: (v) => typeof v === "string" && !!v.trim() && v.length <= 1000 && !v.includes("\0"),
  op: (v) => v === "review-cancel" || v === "review-resolve",
  revision: count,
  profileRevision: count,
  shots: list(1, stillBatch, { id: isId, hash: isHash }),
  posts: list(1, 3, { id: isId, revision: count, hash: isHash, when: isWhen }),
  reels: list(1, 3, { id: isId, revision: count, hash: isHash }),
  passed: ids(0),
  ids: ids(1),
  part: (v) => Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) < 200,
};
export type ReelBody = { action: keyof typeof actions } & Record<string, unknown>;

/** A paired browser can ask for exactly these things. Anything extra is refused. */
export function reelBody(raw: unknown): ReelBody | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  if (typeof body.action !== "string" || !Object.hasOwn(actions, body.action)) return null;
  const fields = actions[body.action as keyof typeof actions];
  if (Object.keys(body).length !== fields.length + 1 || !fields.every((f) => Object.hasOwn(body, f) && valid[f](body[f]))) return null;
  return body as ReelBody;
}

/** The studio operation behind a decision. The studio repeats every check on revision, video, caption and account. */
export function reelOperation({ action, op, ...body }: ReelBody) {
  // A week of one: it also refuses a taken evening, a repeated video and a time the daily check would miss.
  if (action === "schedule") {
    const { host, profileRevision, handle, id, revision, hash, when } = body;
    return { action: "review-week", host, profileRevision, handle, items: [{ id, revision, hash, when }] };
  }
  if (action === "pick") {
    const { posts, ...rest } = body;
    return { ...rest, action: "review-week", items: posts };
  }
  if (action === "keep") {
    const { reels, ...rest } = body;
    return { ...rest, action: "review-keep", items: reels };
  }
  if (action === "pass") return { ...body, action: "review-pass" };
  if (action === "content") return { ...body, action: "review-approve", mode: "content" };
  if (action === "send-back") return { ...body, action: "review-feedback" };
  return { ...body, action: op };
}
