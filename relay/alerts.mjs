import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import webpush from "web-push";

export const messages = {
  limit: "Claude reached its usage limit.",
  folder: "Claude reached its limit. Choose the project on your Mac.",
  approval: "A Codex handoff is ready for your review.",
  both: "Claude reached its limit. Review the Codex handoff.",
  input: "An agent needs your input. Open Activity to review.",
  completed: "A job finished successfully.",
  failed: "A job failed. Open Activity for details.",
  reels: "Reels are ready for your review. Approve them or send them back.",
  test: "Notifications are working on this device.",
};
const digest = value => createHash("sha256").update(value).digest("base64url").slice(0, 24);

export function subscription(raw) {
  try {
    if (typeof raw?.endpoint !== "string" || raw.endpoint.length > 3072) return null;
    const url = new URL(raw.endpoint);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash || url.pathname === "/") return null;
    if (!["web.push.apple.com", "fcm.googleapis.com", "updates.push.services.mozilla.com"].includes(url.hostname)
      && !url.hostname.endsWith(".push.apple.com") && !url.hostname.endsWith(".notify.windows.com")) return null;
    const { p256dh, auth } = raw.keys;
    const valid = (s, size) => typeof s === "string" && Buffer.from(s, "base64url").length === size &&
      Buffer.from(s, "base64url").toString("base64url") === s;
    if (!valid(p256dh, 65) || Buffer.from(p256dh, "base64url")[0] !== 4 || !valid(auth, 16)) return null;
    return { endpoint: url.href, keys: { p256dh, auth } };
  } catch { return null; }
}

// Once a day, from 9:00 in Dubai, the studio's own time zone. A Mac that wakes later still reminds until 22:00.
export function reelDay(time) {
  const dubai = new Date(time + 14400000);
  return dubai.getUTCHours() >= 9 && dubai.getUTCHours() < 22 ? dubai.toISOString().slice(0, 10) : null;
}

export function events(rows) {
  const found = [];
  for (const row of rows) {
    if (!row.id) continue;
    const limit = row.agent === "claude" && ["limit", "needs folder"].includes(row.state);
    const review = !!row.transfer && !row.blocked && !row.continued;
    const outcome = ["Hangar job", "Antigravity summary"].includes(row.source) && ["completed", "failed"].includes(row.state);
    const key = kind => digest(JSON.stringify([row.id, kind, row.origin || row.inputAt || row.at]));
    const add = (kind, extra) => found.push({ kind, key: key(kind), at: Date.parse(row.inputAt || row.at), ...extra });
    if (limit) add(row.state === "needs folder" ? "folder" : "limit");
    if (review) add("approval", limit ? { withLimit: key("limit") } : {});
    if (row.state === "needs input" || row.state === "unobserved") add("input");
    if (outcome) add(row.state);
  }
  return found;
}

export function changes(current, seen, since) {
  const old = new Set(seen);
  const fresh = current.filter(e => !old.has(e.key) && (e.at >= since || (e.withLimit && old.has(e.withLimit))));
  const combined = new Set(fresh.map(e => e.withLimit));
  return fresh.filter(e => !combined.has(e.key)).map(e => {
    if (e.withLimit && fresh.some(l => l.key === e.withLimit)) return { ...e, kind: "both", keys: [e.withLimit, e.key] };
    return { ...e, keys: [e.key] };
  });
}

export function createAlerts({ dir, devices, persist, save, read, readReels, now = Date.now, send = webpush.sendNotification.bind(webpush) }) {
  let keys, timer, stopped = false, checking = false, reelsAfter = 0;
  const tests = new Map();
  function vapid() {
    if (!keys) {
      try { keys = JSON.parse(readFileSync(join(dir, "push-keys.json"), "utf8")); }
      catch (err) {
        if (err.code !== "ENOENT") throw err;
        const pair = webpush.generateVAPIDKeys();
        save(dir, "push-keys.json", pair);
        keys = pair;
      }
    }
    return keys;
  }
  const alive = (d, p) => !stopped && devices.get(d.id) === d && d.push === p;
  function update(d, push) {
    if (stopped || devices.get(d.id) !== d) return;
    const next = { ...d, push };
    persist(new Map(devices).set(d.id, next));
    d.push = push;
  }
  async function deliver(d, p, kind, tag, test = false) {
    if (!alive(d, p)) return false;
    try {
      const sub = subscription(p.subscription);
      if (!sub) throw { statusCode: 410 };
      await send(sub, JSON.stringify({ title: test ? "Hangar · Test" : "Hangar", body: messages[kind], tag, page: kind === "reels" ? "reels" : undefined }), {
        TTL: test ? 60 : 900, timeout: 10000, urgency: test || kind !== "completed" ? "high" : "normal",
        vapidDetails: { subject: "https://github.com/alibad/hangar", ...vapid() },
      });
    } catch (error) {
      if (alive(d, p)) {
        if ([404, 410].includes(error.statusCode)) update(d, undefined);
        else {
          p.issue = true;
          p.retryAt = now() + Math.max(60000, Math.min(900000, Number(error.headers?.["retry-after"]) * 1000 || 0));
          persist(devices);
        }
      }
      return false;
    }
    if (!alive(d, p)) return false;
    p.accepted = now();
    delete p.issue;
    delete p.retryAt;
    return true;
  }
  async function remind(targets) {
    const day = reelDay(now());
    const waiting = targets.filter(([, p]) => p.reels !== day);
    if (!readReels || !day || !waiting.length || reelsAfter > now()) return;
    reelsAfter = now() + 900000;
    if (!(await readReels() > 0)) return;
    for (const [d, p] of waiting) {
      if (!await deliver(d, p, "reels", "reels")) continue;
      p.reels = day;
      persist(devices);
    }
  }
  async function poll() {
    if (checking || stopped) return;
    const targets = [...devices.values()].filter(d => d.push && !(d.push.retryAt > now())).map(d => [d, d.push]);
    if (!targets.length) return;
    checking = true;
    try {
      await remind(targets).catch(() => {});
      const current = events(await read());
      await Promise.allSettled(targets.map(async ([d, p]) => {
        for (const e of changes(current, p.seen, p.since).slice(0, 6)) {
          if (!await deliver(d, p, e.kind, e.key)) break;
          p.seen = [...e.keys, ...p.seen].slice(0, 1024);
          persist(devices);
        }
      }));
    } finally { checking = false; }
  }
  function schedule() {
    if (timer || stopped || ![...devices.values()].some(d => d.push)) return;
    timer = setInterval(() => { poll().catch(() => {}); }, 15000);
    timer.unref();
  }
  schedule();
  async function handle(d, op, body) {
    const status = () => ({ enabled: !!d.push, publicKey: vapid().publicKey, accepted: d.push?.accepted, issue: !!d.push?.issue });
    const before = d.push;
    if (op === "push-status") return [200, { ...status(), matches: !!before && before.subscription.endpoint === body?.endpoint }];
    if (op === "push-off") {
      update(d, undefined);
      return [200, { enabled: false }];
    }
    if (op === "push-on") {
      const sub = subscription(body);
      if (!sub) return [400, { error: "This push subscription is unsupported." }];
      if ([...devices.values()].some(other => other !== d && other.push?.subscription.endpoint === sub.endpoint))
        return [409, { error: "Revoke the previous pairing for this browser on your Mac first." }];
      if (JSON.stringify(before?.subscription) !== JSON.stringify(sub)) {
        const since = Math.floor(now() / 1000) * 1000;
        const seen = events(await read()).map(e => e.key);
        if (!alive(d, before)) return [409, { error: "Pairing changed. Reopen Connect." }];
        update(d, { subscription: sub, since, seen });
        schedule();
      }
      return [200, status()];
    }
    if (op === "push-test" && before) {
      const kind = body?.kind || "test";
      if (!Object.hasOwn(messages, kind) || typeof kind !== "string") return [400, { error: "Unknown test." }];
      if (tests.get(d.id) > now()) return [429, { error: "Wait a few seconds before testing again." }];
      tests.set(d.id, now() + 3000);
      if (!await deliver(d, before, kind, "test-" + kind, true)) return [502, { ...status(), error: d.push ?
        "The push service did not accept the test. Check the Mac’s connection and retry." : "Subscription expired. Enable notifications again." }];
      persist(devices);
      return [200, status()];
    }
    return [400, { error: "Enable notifications first." }];
  }
  return { handle, poll, stop() { stopped = true; clearInterval(timer); } };
}
