import { join } from "node:path";
import { readFile, statfs } from "node:fs/promises";
import { DATA_DIR } from "@/lib/db";
import { atlasBase } from "@/lib/fleet";
import { islandStore } from "@/lib/island-store";
import { productsReport } from "@/lib/products";
import {
  priorityProjectsFor,
  productPriorityOptions,
  productPriority,
  type PriorityAtlas,
} from "@/lib/project-priorities";
import { flatRepos } from "@/lib/project-groups";
import { PORTFOLIO_DIR, readPortfolio } from "@/lib/portfolio-data";
import { brandBriefs } from "@/lib/portfolio-data-shared";
import {
  openStudio,
  signupQueue,
  changeSignup,
  check,
  field,
  slot,
  dateInDubai,
  nextCheck,
  weekPlan,
  reset,
  recordReel,
  approve,
  canSend,
  StudioError,
  type Brand,
  type Studio,
  type Story,
  type Account,
} from "./store";
import { inspectDestination, type LinkReport } from "./destinations";
import { asideApps, keepReels, passedReels, passReels, reviewProducts, reviewAction, reviewWeek, setAside } from "./dispatch";
import { libraryId, metaObservation, worldLogo } from "./portfolio";
import { brandMark } from "./marks";
import { week } from "./plan";
import { postiz } from "./postiz";
import { produce, ideas, ingest, readClip } from "./media";
import { artwork, mailLog, mailSettings, renderDigest, sendReview, setMailFrequency } from "./mail";
import { reelBoard } from "./reels";

export const root = join(DATA_DIR, "instagram");
type Db = ReturnType<typeof openStudio>;
const brands = () => brandBriefs(readPortfolio());
const now = () => new Date().toISOString();

async function focused() {
  const portfolio = readPortfolio();
  const rolloutIds = new Map(Object.entries(portfolio.rollout).map(([id, entry]) => [entry.product, id]));
  const [data, raw] = await Promise.all([
    productsReport(),
    fetch((await atlasBase()) + "/api/atlas", {
      signal: AbortSignal.timeout(18000),
      cache: "no-store",
      redirect: "error",
    }),
  ]);
  check(raw.ok, "Cannot verify Focus. No posts were submitted.", 503);
  const atlas = (await islandStore.apply(await raw.json())) as unknown as PriorityAtlas;
  const visible = flatRepos(atlas.repos).filter((x) => !x.hidden),
    known = new Set<string>();
  const listed = productPriorityOptions(data.products, portfolio).map((a) => {
    const rolloutId = a.productIds.map((id) => rolloutIds.get(id)).find((id) => id !== undefined);
    return { ...a, id: rolloutId ?? libraryId(a.id, portfolio.accounts), host: a.id, rolloutId };
  });
  const apps = listed.flatMap(({ host, rolloutId, ...a }) => {
    const repos = priorityProjectsFor(a.repos, visible);
    repos.forEach((x) => known.add(x.id));
    const focused = productPriority(repos, atlas.productAttention?.[host] ?? null) === "focus";
    return rolloutId || focused ? [{ ...a, focused }] : [];
  });
  // Every listed app gets artwork, in Focus or not: the picture kept here, the site's own icon, then World's logo.
  const image = (id: string) => {
    const same = listed.filter((a) => a.id === id);
    const product = [...rolloutIds].find(([, host]) => host === id)?.[0] ?? id.replace(/^product:/, "");
    return brandMark(portfolio.marks, id) ?? same.find((a) => a.image)?.image
      ?? worldLogo(visible, [...same.flatMap((a) => a.repos), product]) ?? null;
  };
  return {
    image,
    apps: [...new Map(apps.sort((a,b) => Number(a.focused) - Number(b.focused)).map((app) => [app.id, app])).values()],
    ungrouped: visible.filter((x) => x.attention === "focus" && !known.has(x.id)).map((x) => x.name),
  };
}
function initial(id: string, label: string): Brand {
  const { distribution, starters, pilots } = readPortfolio();
  const [name, bio, link] = brands()[id] ?? [label, "", id.startsWith("product:") ? "" : "https://" + id];
  const pilot = pilots.find((p) => p.name === name),
    source = starters[id] ?? starters[link.split("/")[2]];
  return {
    id,
    name,
    bio,
    link,
    handle: name
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "")
      .slice(0, 30),
    audience: pilot?.for || distribution[id]?.audience || source?.audience || "People exploring " + name,
    goal:
      pilot?.goal ||
      distribution[id]?.activation ||
      source?.measure ||
      "A visitor tries the main feature and shares what happened.",
    revision: 0,
  };
}
function mailState(db: Db): Studio["mail"] {
  const settings = mailSettings(db), log = mailLog(db);
  return settings && { to: settings.to, every: settings.every, ...(log ? { log: { at: log.at, status: log.status, detail: log.detail } } : {}) };
}
export async function state(db: Db): Promise<Studio> {
  const { apps: focusedApps, ungrouped, image } = await focused();
  const { accounts } = readPortfolio();
  const briefs = brands();
  // Explicit enrollment persists independently of World focus, grouping and catalog refreshes.
  const review = reviewProducts(db)?.map(row => {
    const note = metaObservation(accounts, row.host, row.handle);
    return note && row.delivery === "unverified" && row.hold?.includes("This personal profile needs professional setup")
      ? { ...row, hold: "20 Dec 2026 · " + note } : row;
  });
  const aside = asideApps(db);
  const apps = [
    ...focusedApps.filter((a) => !Object.hasOwn(aside, a.id)),
    ...(review ?? [])
      .filter((row) => !focusedApps.some((a) => a.id === row.host))
      .map((row) => ({ id: row.host, label: briefs[row.host]?.[0] ?? row.host, focused: false })),
  ];
  const profiles = db.brands(),
    active = new Set(apps.map((a) => a.id));
  const stories = db.all().sort((a, b) => a.when.localeCompare(b.when));
  const catalogBrands = apps
    .map((a) => ({ ...(profiles.find((x) => x.id === a.id) ?? initial(a.id, a.label)), image: image(a.id), focused: a.focused }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    profiles: accounts,
    review,
    aside: Object.entries(aside).map(([id, { as, into }]) => {
      const saved = profiles.find((x) => x.id === id) ?? initial(id, id);
      return { id, as, into, name: saved.name, bio: saved.bio, link: saved.link, image: image(id), videos: stories.filter((p) => p.host === id && p.media).length };
    }).sort((a, b) => a.name.localeCompare(b.name)),
    setup: signupQueue(review ?? [], catalogBrands, db.get("signup-ledger")),
    brands: catalogBrands,
    stories: stories.filter((p) => active.has(p.host)),
    nextCheck: new Date(nextCheck()).toISOString(),
    weeks: Object.fromEntries(
      (review ?? [])
        .filter((row) => !row.hold && (row.delivery === "api" || row.delivery === "browser"))
        .map((row) => [row.host, weekPlan(stories, row.host, row.delivery)]),
    ),
    inactive: stories.filter(
      (p) => !active.has(p.host) && ["Scheduled", "Sending", "Check Postiz", "Failed"].includes(p.state),
    ),
    destinations: Object.fromEntries(
      apps.flatMap(({ id }) => {
        const report = db.get<LinkReport>("destination:" + id);
        return report && report.link === (profiles.find((x) => x.id === id)?.link ?? briefs[id]?.[2])
          ? [[id, report]]
          : [];
      }),
    ),
    accounts: db.get<Account[]>("accounts") ?? [],
    verified: db.get("verified"),
    configured: !!db.get("token"),
    ungrouped,
    maintenance: db.get("maintenance"),
    maintenanceErrors: db.get("maintenanceErrors"),
    mail: mailState(db),
  };
}
export const board = async (db: Db) => (await review(db)).board;
// A saved profile picture first. An app added later shows its own site's icon until one is saved.
const art = artwork(root, async (source) => {
  if (source.startsWith("https://")) return (await import("../mobile-portfolio")).siteImage(source, AbortSignal.timeout(6000));
  check(/^[a-z0-9][a-z0-9._-]{0,80}$/i.test(source) && !source.includes(".."), "Unknown logo.");
  return readFile(join(PORTFOLIO_DIR, "marks", source + ".png"));
});
const logoOf = (marks: Record<string, string>, b: Pick<Brand, "id" | "image">) =>
  Object.hasOwn(marks, b.id) ? marks[b.id] : b.image?.startsWith("https://") ? b.image : null;
/** The logo a new video carries beside the app's name. A video is still made when there is none. */
const tileFor = async (b: Brand) => {
  const of = logoOf(readPortfolio().marks, b);
  return of ? (await art({ kind: "logo", of, cid: "" }).catch(() => null))?.bytes : undefined;
};
/** The review board with each app's logo: the name of a saved picture, or its site's icon address. */
async function review(db: Db) {
  const data = await state(db), { marks } = readPortfolio();
  return { board: reelBoard(data, Date.now(), passedReels(db)), logos: Object.fromEntries(data.brands.flatMap((b) => {
    const source = logoOf(marks, b);
    return source ? [[b.id, source]] : [];
  })) };
}
const tiles = new Map<string, { until: number; image: Promise<string> }>();
/** The same logos as in the review email, small enough to send to a phone in one reply. */
export async function reviewLogos(db: Db) {
  const { logos } = await review(db), sharp = (await import("sharp")).default;
  const drawn = await Promise.all(Object.entries(logos).map(async ([host, of]) => {
    if ((tiles.get(of)?.until ?? 0) < Date.now()) {
      const image = art({ kind: "logo", of, cid: "" }).then(async (made) => (await sharp(made!.bytes).resize(96, 96).webp({ quality: 88 }).toBuffer()).toString("base64"));
      tiles.set(of, { until: Date.now() + 3600000, image });
      image.catch(() => tiles.delete(of));
    }
    return [host, await tiles.get(of)!.image.catch(() => "")];
  }));
  return Object.fromEntries(drawn.filter(([, image]) => image)) as Record<string, string>;
}
/** The apps that help make content, for Hangar's tools. Reads only what is saved here, so it answers at once. */
export function contentTools(db: Db) {
  const { marks } = readPortfolio(), profiles = db.brands();
  return Object.entries(asideApps(db)).filter(([, note]) => note.as === "tool").map(([id]) => {
    const saved = profiles.find((x) => x.id === id) ?? initial(id, id);
    return { id, name: saved.name, bio: saved.bio, link: saved.link, image: brandMark(marks, id) ?? null };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
/** Today’s review email as a page, with its pictures inside. */
export async function mailPreview(db: Db) {
  const { board, logos } = await review(db);
  return (await renderDigest(board, art, { logos, inline: true })).digest.html;
}
function selected(db: Db, id: string, rev: number, host: string) {
  const p = db.card(id, rev);
  check(p.host === host, "Wrong app.");
  return p;
}
function disconnect(db: Db) {
  db.set("token", null);
  db.set("verified", null);
  db.set("accounts", []);
  for (const b of db.brands()) if (b.account) db.profile({ ...b, account: undefined });
}
async function verify(db: Db, token: string, replace: boolean) {
  check(/^[\x21-\x7e]{12,2048}$/.test(token), "Enter a valid Postiz key.");
  const accounts = await postiz(token)
    .accounts()
    .catch(() => {
      if (!replace && db.get("token") === token)
        db.tx(() => {
          db.set("verified", null);
          db.set("accounts", []);
        });
      throw new StudioError("Couldn’t verify Postiz. Check the API key, account access and connection.", 502);
    });
  db.tx(() => {
    if (replace && token !== db.get("token")) disconnect(db);
    else check(token === db.get("token"), "Connection changed. Refresh.");
    db.set("token", token);
    db.set("accounts", accounts);
    db.set("verified", now());
  });
  return accounts;
}
function ensureDisk() {
  return statfs(root).then((s) =>
    check(s.bavail * s.bsize > 1.5e9, "Less than 1.5 GB free. Local production is paused."),
  );
}
async function checkDestination(db: Db, b: Brand) {
  // Only fixed, reviewed product URLs can trigger server-side network requests.
  if (brands()[b.id]?.[2] !== b.link) return;
  const report = await inspectDestination(b.link);
  db.set("destination:" + b.id, report);
  return report;
}
async function schedule(db: Db, b: Brand, items: { id: string; revision: number }[], token: string) {
  const report = await checkDestination(db, b);
  check(!report?.issue, report?.issue ?? "Check the product link.");
  const provider = postiz(token),
    accounts = await verify(db, token, false);
  const ids = new Set(items.map((i) => i.id));
  check(
    items.length > 0 && items.length <= 7 && ids.size === items.length,
    "Choose up to seven distinct approved posts.",
  );
  for (const i of items) canSend(selected(db, i.id, i.revision, b.id), b, accounts);
  for (const i of items) {
    const live = (await state(db)).brands.find((x) => x.id === b.id);
    check(
      live && live.revision === b.revision,
      "App no longer in Focus or profile changed. Check earlier receipts.",
      409,
    );
    const p = db.tx(() => {
      check(db.get("token") === token, "Connection changed.");
      const current = selected(db, i.id, i.revision, b.id);
      const a = canSend(current, live, accounts);
      check(
        !db
          .all()
          .some(
            (x) =>
              x.id !== i.id &&
              x.approved?.account.id === a.id &&
              ["Sending", "Scheduled", "Published", "Check Postiz"].includes(x.state) &&
              (x.media?.hash === current.media?.hash ||
                dateInDubai(Date.parse(x.when)) === dateInDubai(Date.parse(current.when))),
          ),
        "That video or account day is already in use.",
      );
      return db.save({ ...current, state: "Sending" }, "submission started");
    });
    let submitting = false;
    try {
      const media = await provider.upload(await readClip(root, p.media!.hash));
      const latest = (await state(db)).brands.find((x) => x.id === b.id);
      check(
        latest &&
          latest.revision === live.revision &&
          db.get("token") === token &&
          Date.parse(p.when) > Date.now() + 30000,
        "Review changed during upload.",
      );
      submitting = true;
      const remote = await provider.schedule(p, p.approved!.account, media);
      db.save({ ...p, state: "Scheduled", remote }, "Postiz receipt");
    } catch {
      db.save(
        {
          ...p,
          state: submitting ? "Check Postiz" : "Draft",
          approved: submitting ? p.approved : undefined,
          note: submitting
            ? "Confirmation missing. Read status or check Postiz. Automatic retries are blocked."
            : "Upload or preflight failed. Check connection, file and time before approving again.",
        },
        "handoff interrupted",
      );
      throw new StudioError("Batch stopped. Check each receipt before continuing.", 502);
    }
  }
}
export async function action(db: Db, body: Record<string, unknown>, file?: Uint8Array) {
  const op = field(body.action, 32),
    token = db.get<string>("token");
  if (db.get("review"))
    check(
      !["connect", "verify", "schedule", "approve", "sync"].includes(op),
      "Use Review for Instagram delivery.",
    );
  if (op === "disconnect") return db.tx(() => disconnect(db));
  if (op === "connect" || op === "verify") {
    await verify(db, field(op === "connect" ? body.token : token, 2048), op === "connect");
    return;
  }
  if (op === "sync") {
    check(token, "Connect Postiz first.");
    const p = db.card(field(body.id, 64), Number(body.revision));
    check(
      ["Sending", "Scheduled", "Published", "Check Postiz", "Failed"].includes(p.state) && p.approved,
      "No receipt to check.",
    );
    const updated = await postiz(token)
      .status(p)
      .catch(() => {
        throw new StudioError("Postiz status unavailable. No delivery change was assumed.", 502);
      });
    db.save(updated, "receipt checked");
    return;
  }
  if (op === "aside") {
    const host = field(body.host, 120);
    check(db.get<{ host: string }[]>("review")?.some((r) => r.host === host), "Unknown app.", 404);
    return setAside(db, host, body.as);
  }
  if (op === "mail-every") return setMailFrequency(db, body.every);
  if (op === "mail-send") {
    check(body.mode === "now" || body.mode === "scheduled", "Choose when to send.");
    const log = await sendReview(db, () => review(db), art, body.mode);
    check(body.mode === "scheduled" || log?.status === "sent", log?.detail ?? "The email wasn’t sent.", 502);
    return;
  }
  const current = await state(db);
  if (op.startsWith("setup-")) {
    return changeSignup(db, current.review ?? [], current.brands, body);
  }
  if (op === "links") {
    const queue = current.brands.filter(
      (b) =>
        !b.paused &&
        (!current.review || current.review.some((x) => x.host === b.id)) &&
        (!body.host || body.host === b.id),
    );
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (queue.length) await checkDestination(db, queue.shift()!);
      }),
    );
    return;
  }
  if (op === "prepare") {
    db.tx(() => {
      for (const b of current.brands) {
        if (
          (current.review && !current.review.some((x) => x.host === b.id)) ||
          b.paused ||
          db.all().some((p) => p.host === b.id)
        )
          continue;
        const row = brands()[b.id] ?? [];
        week(b, row, readPortfolio().challenges[b.id] ?? [], readPortfolio().pilots).forEach((x, i) => db.seed(b.id, slot(i + 1), x));
      }
    });
    return;
  }
  if (op === "heartbeat") {
    db.set("maintenance", now());
    db.set("maintenanceErrors", Number(body.errors) || 0);
    return;
  }
  const b = current.brands.find((x) => x.id === body.host);
  check(b, "This app isn’t in Focus. Refresh the portfolio.", 409);
  check(b.revision === body.profileRevision, "Profile changed. Refresh before continuing.", 409);
  if (op === "profile") {
    const handle = field(body.handle, 30).replace(/^@/, ""),
      link = field(body.link, 500);
    check(
      /^[\w.]{1,30}$/.test(handle) && /^https:\/\/[a-z0-9.-]+(\/[^\s]*)?$/i.test(link),
      "Use an Instagram handle and an HTTPS product URL.",
    );
    const account = current.accounts.find((a) => a.id === body.account);
    check(!body.account || account, "Recheck Postiz before mapping.");
    db.tx(() => {
      check(
        !account || !db.brands().some((x) => x.id !== b.id && x.account?.id === account.id),
        "That account belongs to a different app.",
      );
      db.profile({
        ...b,
        image: undefined,
        focused: undefined,
        handle,
        link,
        bio: field(body.bio, 150),
        audience: field(body.audience, 320),
        goal: field(body.goal, 320),
        paused: body.paused === true,
        account,
      });
    });
    return;
  }
  check(!b.paused, "Resume this brand before making changes.");
  if (op === "schedule") {
    check(
      token && body.confirm === "schedule-approved" && Array.isArray(body.items),
      "Confirm the exact approved posts and connection.",
    );
    await schedule(db, b, body.items, token);
    return;
  }
  function time(value: unknown, id?: string) {
    const ms = Date.parse(field(value, 40));
    check(Number.isFinite(ms) && ms > Date.now() + 120000, "Choose a future time at least two minutes away.");
    check(
      !db
        .all()
        .some(
          (x) =>
            x.host === b!.id &&
            x.id !== id &&
            x.state !== "Skipped" &&
            dateInDubai(Date.parse(x.when)) === dateInDubai(ms),
        ),
      "This app already has a post on that Dubai date.",
    );
    return new Date(ms).toISOString();
  }
  if (op === "write" || op === "new") {
    const previous = current.stories.filter((x) => x.host === b.id).map((x) => x.hook);
    check(b.bio, "Save a brand brief first.");
    const row =
      op === "write"
        ? await ideas(b, previous, 1).catch(() => {
            throw new StudioError(
              "Local writer unavailable or returned an invalid idea. Retry or add a draft manually.",
              503,
            );
          })
        : null;
    const hook = field(row?.[0]?.[0] ?? body.hook, 110),
      caption = field(row ? row[0][1] + " Try it with " + b.name + "." : body.caption, 2200);
    db.tx(() => {
      check(
        !db.all().some((x) => x.host === b.id && x.hook.toLowerCase() === hook.toLowerCase()),
        "This opening already exists. Try a new one.",
      );
      db.seed(b.id, time(body.when), [
        hook,
        row ? (previous.length % 3 === 1 ? "3D concept" : "Local AI idea") : "Custom Reel",
        row ? row[0][1] : field(body.shot, 1000),
        caption,
      ]);
    });
    return;
  }
  if (op === "review-week") return reviewWeek(db, root, b, body, () => checkDestination(db, b));
  if (op === "review-keep") return keepReels(db, root, b, body);
  if (op === "review-pass") return db.tx(() => passReels(db, b.id, body.ids));
  const p = selected(db, field(body.id, 64), Number(body.revision), b.id);
  if (op.startsWith("review-")) return reviewAction(db, root, b, p, body, () => checkDestination(db, b));
  if (op === "record-reel") {
    const recorded = recordReel(p, body.url);
    db.tx(() => {
      check(
        !db.all().some((x) => x.id !== p.id && x.url === recorded.url),
        "That Reel is already recorded.",
        409,
      );
      db.save(recorded, op);
    });
    return;
  }
  if (op === "result") {
    check(p.state === "Published" || p.state === "Recorded", "Add a Reel link before recording outcomes.");
    db.save({ ...p, result: field(body.result, 1000) }, op);
    return;
  }
  const draft = reset(p);
  switch (op) {
    case "edit": {
      const hook = field(body.hook, 110),
        caption = field(body.caption, 2200),
        shot = field(body.shot, 1000);
      const changed = hook !== p.hook || caption !== p.caption || shot !== p.shot;
      db.tx(() =>
        db.save(
          {
            ...draft,
            hook,
            caption,
            shot,
            when: time(body.when, p.id),
            media: changed ? undefined : p.media,
          },
          op,
        ),
      );
      return;
    }
    case "approve": {
      const report = current.destinations[b.id];
      check(!report?.issue, report?.issue ?? "Check the product link.");
      check(
        current.verified &&
          current.accounts.some((x) => x.id === b.account?.id && x.profile === b.account.profile),
        "Verify the mapped Instagram account.",
      );
      db.save(approve(p, b), op);
      return;
    }
    case "skip":
    case "revise":
    case "restore":
      db.save({ ...draft, state: op === "skip" ? "Skipped" : op === "revise" ? "Revise" : "Draft" }, op);
      return;
    case "upload":
    case "mesh":
    case "render":
    case "narrate": {
      await ensureDisk();
      check(op !== "upload" || file, "Choose a vertical MP4.");
      const media = await (
        op === "upload"
          ? ingest(root, file!, "Imported video", p.hook)
          : produce(root, b, p, op === "narrate", op === "mesh" || p.format === "3D concept", await tileFor(b))
      ).catch(() => {
        throw new StudioError(
          op === "upload"
            ? "Choose a landscape or 9:16 H.264 MP4, 3–180 seconds, 24–60 fps, AAC or silent."
            : op === "narrate"
              ? "Saved-voice render failed. Check Narrate and shorten the script. No other voice was used."
              : "Render failed. Check FFmpeg and shorten the script.",
        );
      });
      db.save({ ...draft, media }, op);
      return;
    }
    default:
      throw new StudioError("Unknown Instagram action.");
  }
}
