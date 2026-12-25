import { DatabaseSync } from "node:sqlite";
import { chmodSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export type Account = {
  id: string;
  label: string;
  kind: "instagram" | "instagram-standalone";
  profile: string;
};
export type Brand = {
  id: string;
  name: string;
  bio: string;
  link: string;
  handle: string;
  audience: string;
  goal: string;
  image?: string | null;
  focused?: boolean;
  account?: Account;
  paused?: boolean;
  revision: number;
};
export type Clip = { hash: string; seconds: number; kind: string };
export type ReviewProduct = {
  host: string;
  storyId: string;
  handle?: string;
  ownerConfirmed?: boolean;
  composer?: string;
  destination: string;
  hold?: string;
  delivery: "api" | "browser" | "unverified" | "none";
};
/** Why an app is off the posting list: it helps make content, it isn't posted for, or it is now part of another app. */
export type Aside = Record<string, { as: "tool" | "off" | "merged"; at: string; into?: string; moved?: string[] }>;
export type AsideApp = { id: string; as: "tool" | "off" | "merged"; name: string; bio: string; link: string; image: string | null; videos: number; into?: string };
export type Release = {
  mode: "content" | "now" | "timed";
  status: "ready" | "queued" | "sending" | "check" | "published" | "blocked" | "scheduled";
  at: string;
  when?: string;
  handle?: string;
  delivery: ReviewProduct["delivery"];
  composer?: string;
  hash: string;
  caption: string;
  revision: number;
  profileRevision: number;
  detail?: string;
  url?: string;
  claim?: string;
  started?: string;
  receipt?: string;
};
export type Story = {
  /** `merged`: the app this story was made for, before that app became part of this one. */
  series?: { title: string; episode: number; size: number; volume?: number; merged?: string };
  feedback?: { text: string; at: string; revision: number }[];
  release?: Release;
  id: string;
  host: string;
  revision: number;
  hook: string;
  caption: string;
  shot: string;
  format: string;
  when: string;
  state:
    | "Draft"
    | "Revise"
    | "Skipped"
    | "Approved"
    | "Sending"
    | "Scheduled"
    | "Published"
    | "Recorded"
    | "Check Postiz"
    | "Failed";
  media?: Clip;
  approved?: { account: Account; at: string; revision: number };
  remote?: string;
  url?: string;
  metrics?: { label: string; value: number; date: string }[];
  checked?: string;
  note?: string;
  result?: string;
};
export type Studio = {
  profiles?: import("../portfolio-data-shared").InstagramAccounts;
  setup?: ReturnType<typeof signupQueue>;
  review?: ReviewProduct[];
  /** Apps off the posting list. Their Reels and picks are kept. */
  aside?: AsideApp[];
  destinations: Record<string, import("./destinations").LinkReport>;
  brands: Brand[];
  stories: Story[];
  weeks?: Record<string, Week>;
  nextCheck?: string;
  accounts: Account[];
  verified?: string;
  configured: boolean;
  ungrouped: string[];
  maintenance?: string;
  maintenanceErrors?: number;
  /** The review email: who gets it, how often, and what the last one did. */
  mail?: { to: string; every: string; log?: { at: string; status: string; detail?: string } };
  inactive: Story[];
};
export class StudioError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export function check(ok: unknown, message: string, status = 400): asserts ok {
  if (!ok) throw new StudioError(message, status);
}
export function field(v: unknown, max: number) {
  check(
    typeof v === "string" && v.trim() && v.trim().length <= max && !v.includes("\0"),
    "Enter between 1 and " + max + " characters.",
  );
  return v.trim();
}
export function dateInDubai(time = Date.now()) {
  return new Date(time + 14400000).toISOString().slice(0, 10);
}
export function slot(days: number, time = Date.now()) {
  return new Date(dateInDubai(time + days * 86400000) + "T19:00:00+04:00").toISOString();
}
// Codex opens Meta Business Suite once a day at 08:00 Dubai. Keep this in step with that task.
export function nextCheck(now = Date.now()) {
  const today = Date.parse(dateInDubai(now) + "T08:00:00+04:00");
  return now < today ? today : today + 86400000;
}
// The first time a dated post can still make it through this route.
export function earliest(delivery: ReviewProduct["delivery"], now = Date.now()) {
  return delivery === "browser" ? nextCheck(now) + 3600000 : now + 600000;
}
// "Post now" through Chrome waits for the next daily check. Everything else expires 15 minutes late.
export function deadline(r: Release) {
  const at = Date.parse(r.when ?? r.at);
  return r.delivery === "browser" && r.mode === "now" ? nextCheck(at) + 7200000 : at + 900000;
}
export function isDue(r: Release, now = Date.now()) {
  if (r.status !== "queued" || !r.when) return false;
  const wait = Date.parse(r.when) - now;
  return (
    wait <= 0 ||
    (r.delivery === "browser" && r.mode === "timed" && wait >= 1200000 && wait <= 28 * 86400000)
  );
}
export function editable(p: Story) {
  check(
    ["Draft", "Revise", "Skipped", "Approved"].includes(p.state),
    "This post is already in delivery or needs reconciliation.",
    409,
  );
}
export function reset(p: Story): Story {
  editable(p);
  return { ...p, state: "Draft", release: undefined, approved: undefined, note: undefined };
}
export function recordReel(p: Story, link: unknown): Story {
  check(p.state === "Draft" && p.media && !p.remote, "Choose a video draft that hasn’t been scheduled.", 409);
  const match = /^https:\/\/(?:www\.)?instagram\.com\/reel\/([a-zA-Z0-9_-]+)\/?(?:[?#][^\s]*)?$/.exec(
    field(link, 500),
  );
  check(match, "Paste the published Instagram Reel link.");
  return { ...p, state: "Recorded", url: "https://www.instagram.com/reel/" + match[1] + "/" };
}
export function approve(p: Story, b: Brand, now = Date.now()): Story {
  check(p.state === "Draft" && p.media, "Review the finished video first.");
  check(b.id === p.host && b.account && !b.paused, "Connect this active app to its Instagram account first.");
  check(Date.parse(p.when) > now + 120000, "Choose a time more than two minutes in the future.");
  return {
    ...p,
    state: "Approved",
    approved: { account: b.account, at: new Date(now).toISOString(), revision: p.revision + 1 },
  };
}
export function canSend(p: Story, b: Brand, accounts: Account[]) {
  const a = p.approved?.account;
  check(
    p.state === "Approved" &&
      p.media &&
      !p.remote &&
      p.approved?.revision === p.revision &&
      a &&
      !b.paused &&
      p.host === b.id,
    "A current approval is required.",
    409,
  );
  check(
    b.account?.id === a.id &&
      accounts.some((x) => x.id === a.id && x.profile === a.profile && x.kind === a.kind),
    "Account changed or disabled. Reconnect and review.",
    409,
  );
  check(Date.parse(p.when) > Date.now() + 60000, "Time has passed. Edit and approve again.");
  return a;
}
export function openStudio(root: string) {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const file = join(root, "studio.sqlite");
  const db = new DatabaseSync(file);
  chmodSync(file, 0o600);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS cards(id TEXT PRIMARY KEY, host TEXT, body TEXT, rev INTEGER);
    CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, body TEXT, rev INTEGER);
    CREATE TABLE IF NOT EXISTS settings(id TEXT PRIMARY KEY, val TEXT);
    CREATE TABLE IF NOT EXISTS events(at TEXT, id TEXT, action TEXT, rev INTEGER);
    CREATE INDEX IF NOT EXISTS by_host ON cards(host);`);
  function tx<T>(run: () => T): T {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = run();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function get<T>(key: string): T | undefined {
    const r = db.prepare("SELECT val FROM settings WHERE id=?").get(key);
    if (r) return JSON.parse(String(r.val));
  }
  function set(key: string, value: unknown) {
    db.prepare("INSERT OR REPLACE INTO settings VALUES (?,?)").run(key, JSON.stringify(value));
  }
  function all(): Story[] {
    return db
      .prepare("SELECT body FROM cards")
      .all()
      .map((x) => JSON.parse(String(x.body)));
  }
  function brands(): Brand[] {
    return db
      .prepare("SELECT body FROM profiles")
      .all()
      .map((x) => JSON.parse(String(x.body)));
  }
  function card(id: string, rev: number): Story {
    const row = db.prepare("SELECT body,rev FROM cards WHERE id=?").get(id);
    check(row && row.rev === rev, "This post changed. Refresh before continuing.", 409);
    return JSON.parse(String(row.body));
  }
  function log(id: string, event: string, rev: number) {
    db.prepare("INSERT INTO events VALUES (?,?,?,?)").run(new Date().toISOString(), id, event, rev);
  }
  function save(p: Story, event: string) {
    const next = { ...p, revision: p.revision + 1 };
    const ok =
      p.revision === 0
        ? db.prepare("INSERT OR IGNORE INTO cards VALUES (?,?,?,1)").run(p.id, p.host, JSON.stringify(next))
        : db
            .prepare("UPDATE cards SET body=?,rev=rev+1 WHERE id=? AND host=? AND rev=?")
            .run(JSON.stringify(next), p.id, p.host, p.revision);
    check(ok.changes, "This post changed. Refresh and retry.", 409);
    log(p.id, event, next.revision);
    return next;
  }
  /** The only way a Reel changes app. */
  function move(p: Story, from: string, event: string) {
    const next = { ...p, revision: p.revision + 1 };
    const ok = db.prepare("UPDATE cards SET host=?,body=?,rev=rev+1 WHERE id=? AND host=? AND rev=?")
      .run(p.host, JSON.stringify(next), p.id, from, p.revision);
    check(ok.changes, "This post changed. Refresh and retry.", 409);
    log(p.id, event, next.revision);
  }
  function profile(b: Brand) {
    const next = { ...b, revision: b.revision + 1 };
    const ok =
      b.revision === 0
        ? db.prepare("INSERT OR IGNORE INTO profiles VALUES (?,?,1)").run(b.id, JSON.stringify(next))
        : db
            .prepare("UPDATE profiles SET body=?,rev=rev+1 WHERE id=? AND rev=?")
            .run(JSON.stringify(next), b.id, b.revision);
    check(ok.changes, "Profile changed. Refresh to review.", 409);
    log(b.id, "profile", next.revision);
    for (const p of all()) if (p.host === b.id && p.state === "Approved") save(reset(p), "profile changed");
    return next;
  }
  function seed(host: string, when: string, items: string[]) {
    const [hook, format, shot, caption] = items;
    return save(
      { id: randomUUID(), host, when, hook, format, shot, caption, state: "Draft", revision: 0 },
      "prepared",
    );
  }
  return {
    tx,
    get,
    set,
    all,
    brands,
    profile,
    seed,
    card,
    save,
    move,
    close() {
      db.close();
    },
  };
}

type RequestFields = Record<string, unknown>;
function checkTarget(b: Brand, target: ReviewProduct) {
  check(
    !b.paused &&
      !target.hold &&
      target.host === b.id &&
      b.handle &&
      target.handle === b.handle &&
      (target.delivery === "browser" || target.delivery === "api"),
    "This account is unavailable for release.",
    409,
  );
}

export function reviewEdit(
  p: Story,
  b: Brand,
  target: ReviewProduct,
  body: RequestFields,
  now = Date.now(),
): Story {
  const at = new Date(now).toISOString();
  check(p.host === b.id && b.id === target.host && !b.paused && !p.approved, "Unavailable for review.", 409);
  const pending = p.state === "Approved" && ["ready", "queued", "blocked"].includes(p.release?.status ?? "");
  if (body.action === "review-feedback") {
    const feedback = [...(p.feedback ?? []), { text: field(body.text, 1000), at, revision: p.revision }];
    if (p.state === "Published" || p.state === "Recorded") return { ...p, feedback };
    check(pending || p.state === "Draft" || p.state === "Revise", "Delivery already started.", 409);
    return { ...reset(p), feedback, state: "Revise" };
  }
  if (body.action === "review-resolve") {
    check(p.state === "Revise", "No pending revision.", 409);
    return reset(p);
  }
  if (body.action === "review-cancel") {
    check(pending, "Delivery already started or approval expired.", 409);
    return reset(p);
  }
  check(
    body.action === "review-approve" &&
      (p.state === "Draft" || (pending && p.release?.status === "ready")) &&
      p.media &&
      p.media.hash === body.hash &&
      p.caption.trim() &&
      !p.remote &&
      !p.url,
    "Refresh and review the finished video.",
    409,
  );
  const mode = body.mode;
  check(mode === "content" || mode === "now" || mode === "timed", "Choose an approval type.");
  if (mode !== "content") {
    checkTarget(b, target);
    check(body.handle === target.handle, "Review the destination account again.", 409);
  }
  let when: string | undefined;
  if (mode === "timed") {
    const input = field(body.when, 40);
    check(
      /T.*(Z|[+-]\d\d:\d\d)$/.test(input) && Date.parse(input) > now + 120000,
      "Choose a time more than two minutes ahead.",
    );
    when = new Date(input).toISOString();
  } else if (mode === "now") when = at;
  return {
    ...p,
    state: "Approved",
    release: {
      mode,
      status: mode === "content" ? "ready" : "queued",
      at,
      when,
      handle: target.handle,
      delivery: target.delivery,
      composer: target.composer,
      hash: p.media.hash,
      caption: p.caption,
      revision: p.revision + 1,
      profileRevision: b.revision,
    },
  };
}

export type Week = { days: string[]; ready: string[] };
const committed = (p: Story) =>
  ["Recorded", "Sending", "Published", "Scheduled", "Check Postiz"].includes(p.state) ||
  (p.state === "Approved" && !!p.release && p.release.mode !== "content");
const postingDay = (p: Story) => dateInDubai(Date.parse(p.release?.when ?? p.when));
const volume = (p: Story) => (p.series ? (p.series.volume ?? 1) : 0);

// A proposal only: the next free evenings and the Reels that could fill them. Nothing is approved here.
export function weekPlan(stories: Story[], host: string, delivery: ReviewProduct["delivery"], now = Date.now()) {
  const own = stories.filter((p) => p.host === host);
  const taken = own.filter(committed);
  const used = new Set(taken.map((p) => p.media?.hash));
  const busy = new Set(taken.filter((p) => p.release).map(postingDay));
  const days: string[] = [];
  for (let i = 0; days.length < 7 && i < 28; i++) {
    const when = slot(i, now);
    if (Date.parse(when) >= earliest(delivery, now) && !busy.has(dateInDubai(Date.parse(when)))) days.push(when);
  }
  const newest = Math.max(0, ...own.map(volume));
  // Cuts signed off already, then the two newest stories side by side, then older ones.
  const rank = (p: Story) => [
    p.release ? 0 : 1,
    volume(p) && volume(p) >= newest - 1 ? 0 : 1,
    volume(p) >= newest - 1 ? 0 : -volume(p),
    p.series?.episode ?? 0,
    -volume(p),
  ];
  const ready = own
    .filter(
      (p) =>
        (p.state === "Draft" || (p.state === "Approved" && p.release?.status === "ready")) &&
        p.media &&
        p.caption.trim() &&
        !p.approved &&
        !p.remote &&
        !p.url &&
        !used.has(p.media.hash) &&
        used.add(p.media.hash),
    )
    .sort((a, b) => {
      const x = rank(a),
        y = rank(b);
      const i = x.findIndex((n, at) => n !== y[at]);
      return i < 0 ? a.when.localeCompare(b.when) : x[i] - y[i];
    })
    .map((p) => p.id);
  return { days, ready };
}

// One decision for up to seven Reels. Each keeps its own exact approval, and one problem stops them all.
export function approveWeek(
  stories: Story[],
  b: Brand,
  target: ReviewProduct,
  body: RequestFields,
  now = Date.now(),
): Story[] {
  const items = body.items;
  check(
    Array.isArray(items) && items.length > 0 && items.length <= 7 && items.every((x) => x && typeof x === "object"),
    "Choose one to seven Reels.",
  );
  const own = stories.filter((p) => p.host === b.id);
  const taken = own.filter(committed);
  const hashes = new Set(taken.map((p) => p.media?.hash));
  const days = new Set(taken.filter((p) => p.release).map(postingDay));
  return items.map((item: RequestFields) => {
    const p = own.find((x) => x.id === item.id);
    check(p && p.revision === item.revision, "A Reel changed. Refresh before approving the week.", 409);
    const next = reviewEdit(
      p,
      b,
      target,
      { action: "review-approve", mode: "timed", handle: body.handle, hash: item.hash, when: item.when },
      now,
    );
    const at = Date.parse(next.release!.when!);
    check(
      at >= earliest(target.delivery, now) && at <= now + 28 * 86400000,
      "Choose times after the next check and within four weeks.",
    );
    check(!hashes.has(next.release!.hash), "The same video is already going out.", 409);
    check(!days.has(dateInDubai(at)), "This app already has a post on that Dubai date.", 409);
    hashes.add(next.release!.hash);
    days.add(dateInDubai(at));
    return next;
  });
}

// Only a single transaction may consume a particular approval. Never retry an uncertain submission.
export function claimRelease(
  p: Story,
  b: Brand,
  target: ReviewProduct,
  stories: Story[],
  now = Date.now(),
): Story {
  const r = p.release;
  checkTarget(b, target);
  check(
    p.state === "Approved" &&
      r?.status === "queued" &&
      r.mode !== "content" &&
      r.when &&
      p.host === b.id &&
      !p.remote &&
      !p.url &&
      p.revision === r.revision &&
      p.caption === r.caption &&
      p.media?.hash === r.hash &&
      r.profileRevision === b.revision &&
      r.handle === target.handle &&
      r.composer === target.composer &&
      r.delivery === target.delivery,
    "Approval no longer matches the post or account.",
    409,
  );
  const wait = Date.parse(r.when) - now;
  check(
    wait <= (r.delivery === "browser" && r.mode === "timed" ? 28 * 86400000 : 0),
    "Too early for delivery.",
    409,
  );
  const duplicate = stories.some(
    (x) =>
      x.id !== p.id &&
      x.host === b.id &&
      x.media?.hash === r.hash &&
      ["Recorded", "Sending", "Published", "Scheduled", "Check Postiz"].includes(x.state),
  );
  if (duplicate || now > deadline(r))
    return {
      ...p,
      release: {
        ...r,
        status: "blocked",
        detail: duplicate
          ? "Already sent or in progress. Check Instagram."
          : "Missed delivery window. Choose a new time.",
      },
    };
  return {
    ...p,
    state: "Sending",
    release: { ...r, status: "sending", claim: randomUUID(), started: new Date(now).toISOString() },
  };
}

export function releaseReceipt(p: Story, body: RequestFields, stories: Story[]): Story {
  const r = p.release;
  check(
    r?.claim && body.claim === r.claim && (p.state === "Sending" || p.state === "Scheduled"),
    "No matching attempt.",
    409,
  );
  const status = body.status;
  if (status === "published") {
    const url = field(body.url, 300);
    check(
      /^https:\/\/(?:www\.)?instagram\.com\/reel\/[\w-]+\/$/.test(url),
      "A public Instagram Reel URL is required.",
    );
    check(
      !stories.some((x) => x.id !== p.id && x.url?.split("/")[4] === url.split("/")[4]),
      "Already recorded.",
      409,
    );
    return { ...p, state: "Published", url, release: { ...r, status, url, detail: undefined } };
  }
  if (status === "scheduled") {
    check(
      r.mode === "timed" && r.delivery === "browser" && r.when === body.when && p.state === "Sending",
      "Verify the exact scheduled time.",
    );
    const receipt = field(body.receipt, 250);
    check(!stories.some((x) => x.release?.receipt === receipt), "Receipt already recorded.", 409);
    return { ...p, state: "Scheduled", release: { ...r, status, receipt, detail: undefined } };
  }
  check(
    p.state === "Sending" &&
      (status === "check" || (status === "blocked" && r.status === "sending" && body.beforeSubmit === true)),
    "Reconcile in Meta first.",
    409,
  );
  return {
    ...p,
    state: status === "blocked" ? "Approved" : "Sending",
    release: { ...r, status, detail: field(body.detail, 500) },
  };
}

// Owner-reported usernames never become delivery credentials. Keep them outside
// the signed-off review roster until the matching Meta destination is verified.
export type SignupLedger = {
  revision: number;
  paused: boolean;
  lastDay?: string;
  entries: { host: string; handle: string; at: string }[];
};

export function signupQueue(
  review: ReviewProduct[],
  brands: Brand[],
  saved?: SignupLedger,
  now = Date.now(),
) {
  const ledger = saved ?? { revision: 0, paused: false, entries: [] };
  const day = dateInDubai(now);
  const listed = new Set(ledger.entries.map((x) => x.host));
  const active = new Set(brands.filter((b) => !b.paused && b.focused !== false).map((b) => b.id));
  const queue = review
    .filter((t) => active.has(t.host) && t.delivery === "none" && !t.handle && !listed.has(t.host))
    .sort((a, b) => Number(!!a.hold) - Number(!!b.hold))
    .map((t) => t.host);
  return { ...ledger, day, queue, today: ledger.paused || ledger.lastDay === day ? undefined : queue[0] };
}

export function changeSignup(
  db: ReturnType<typeof openStudio>,
  review: ReviewProduct[],
  brands: Brand[],
  body: RequestFields,
  now = Date.now(),
) {
  return db.tx(() => {
    const state = signupQueue(review, brands, db.get<SignupLedger>("signup-ledger"), now);
    check(
      state.revision === body.setupRevision && body.day === state.day,
      "Account setup changed. Refresh before recording an account.",
      409,
    );
    const { entries, paused, revision, lastDay } = state;
    const next: SignupLedger = { entries, paused, revision: revision + 1, lastDay };
    if (body.action === "setup-pause") {
      check(typeof body.paused === "boolean", "Choose pause or resume.");
      next.paused = body.paused;
    } else if (body.action === "setup-record" || body.action === "setup-existing") {
      const existing = body.action === "setup-existing";
      const host = existing ? field(body.host, 255) : state.today;
      const target = review.find(x => x.host === host);
      check(
        host && host === body.host && body.created === true && !paused &&
          !entries.some(x => x.host === host) &&
          (!existing || (!target || (target.delivery === "none" && !target.handle && !target.hold))),
        "Confirm an active, unassigned profile on Instagram first.",
        409,
      );
      const b = brands.find((x) => x.id === host);
      check(
        b &&
          !b.paused && !b.account && b.focused !== false &&
          b.revision === body.profileRevision &&
          (db.brands().find((x) => x.id === host)?.revision ?? 0) === b.revision,
        "Product changed. Refresh setup.",
        409,
      );
      const handle = field(body.handle, 31).replace(/^@/, "").toLowerCase();
      check(
        /^[a-z0-9_][a-z0-9_.]{0,29}$/.test(handle) && !handle.endsWith(".") && !handle.includes(".."),
        "Enter the actual Instagram username, without a URL.",
      );
      check(
        !review.some((x) => x.handle?.toLowerCase() === handle) && !entries.some((x) => x.handle === handle) &&
          !db.brands().some(x => x.account?.profile.replace(/^@/, "").toLowerCase() === handle) &&
          !(db.get<Account[]>("accounts") ?? []).some(x => x.profile.replace(/^@/, "").toLowerCase() === handle),
        "This username is already assigned to a product.",
        409,
      );
      next.entries = [...entries, { host, handle, at: new Date(now).toISOString() }];
      if (!existing) next.lastDay = state.day;
    } else if (body.action === "setup-correct") {
      // Corrections never allow a second signup that day or touch verified accounts.
      check(
        entries.some((x) => x.host === body.host) &&
          brands.some(x => x.id === body.host && !x.account) &&
          !review.some((x) => x.host === body.host && (x.delivery !== "none" || x.handle)),
        "Only pending account records can be removed.",
        409,
      );
      next.entries = entries.filter((x) => x.host !== body.host);
    } else check(false, "Unknown setup operation.");
    db.set("signup-ledger", next);
  });
}
