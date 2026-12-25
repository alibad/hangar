import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:tls";
import { choices, reelBoard, reelBody, reelOperation } from "../src/lib/instagram/reels.ts";
import { buildDigest } from "../src/lib/instagram/digest.ts";
import { logoTile } from "../src/lib/instagram/logo.ts";
import { mailLog, mailPlan, mailTurn, renderDigest, saveMailSettings, sendReview, setMailFrequency, smtp } from "../src/lib/instagram/mail.ts";
import { approveWeek, openStudio } from "../src/lib/instagram/store.ts";
import { asideApps, keepReels, mergeApp, passedReels, passReels, reviewProducts, setAside, splitApp } from "../src/lib/instagram/dispatch.ts";
import { dueSteps, runSchedule } from "./instagram-schedule.mjs";

const now = Date.parse("2026-12-25T10:00:00Z"); // Friday, 14:00 in Dubai
const hash = (id) => createHash("sha256").update(id).digest("hex");
const app = (id, extra) => ({ id, name: id.toUpperCase(), handle: "app", revision: 0, link: "https://" + id, bio: "", audience: "", goal: "", ...extra });
const target = (host, extra) => ({ host, storyId: "", handle: "app", delivery: "browser", composer: "x", destination: "", ...extra });
const blocked = { delivery: "none", handle: undefined };
const reel = (host, id, format = "Reel", extra) => ({ id, host, revision: 1, hook: "Hook " + id, caption: "Caption " + id, shot: "", format,
  when: "2026-12-19T15:00:00.000Z", state: "Draft", media: { hash: hash(id), seconds: 9, kind: "" }, ...extra });
const kinds = ["Visual short", "Visual short", "Narrated short", "Walkthrough", "Demonstration"];
const five = (host) => kinds.map((k, i) => reel(host, host.replace(/\W/g, "") + i, k));
const board = (apps, stories, passed, at = now) => reelBoard({ review: apps.map(([h, t]) => target(h, t)), brands: apps.map(([h]) => app(h)), stories, destinations: {} }, at, passed);
const links = { phone: "https://page.test/go#reels", mac: "http://127.0.0.1:8003/" };

test("three choices are different kinds, and passed ones wait until the rest have been seen", () => {
  const ready = five("a.test"), ids = (passed) => choices(ready, passed).map((p) => p.id);
  assert.deepEqual(ids(), ["atest0", "atest2", "atest3"]);
  assert.deepEqual(ids(["atest0", "atest2", "atest3"]), ["atest1", "atest4", "atest0"]);
  assert.deepEqual(ids(ready.map((p) => p.id)), ["atest0", "atest1", "atest2"], "when all were passed, the oldest pass returns first");
  assert.deepEqual(ids(["gone"]), ["atest0", "atest2", "atest3"]);
  assert.deepEqual(choices(ready.slice(0, 2)).map((p) => p.id), ["atest0", "atest1"]);
});

test("an app is due until it has a pick, whether or not it can post", () => {
  const stories = [...five("a.test"), ...five("b.test")], apps = [["a.test"], ["b.test", blocked]];
  assert.deepEqual(board(apps, stories).accounts.map((a) => [a.host, a.due, a.evenings.length]), [["a.test", true, 3], ["b.test", true, 0]]);
  const chosen = stories.map((p) => p.id === "atest0" ? { ...p, state: "Approved", release: { mode: "timed", status: "queued", when: "2026-12-26T15:00:00.000Z" } }
    : p.id === "btest0" ? { ...p, state: "Approved", release: { mode: "content", status: "ready" } } : p);
  const after = board(apps, chosen);
  assert.deepEqual(after.accounts.map((a) => a.due), [false, false]);
  assert.equal(after.due, 0);
  assert.equal(board(apps, chosen, {}, now + 86400000).accounts[0].due, true, "asked again the day before the next empty evening");
});

test("a paired browser can pick, save, pass and ask for pictures, only in the exact shape", () => {
  const item = { id: "one", revision: 1, hash: hash("one") }, post = { ...item, when: "2026-12-26T15:00:00.000Z" };
  const pick = { action: "pick", host: "a.test", profileRevision: 0, handle: "app", posts: [post], passed: ["two"] };
  const keep = { action: "keep", host: "a.test", profileRevision: 0, reels: [item], passed: [] };
  const good = [pick, keep, { action: "pass", host: "a.test", profileRevision: 0, ids: ["one", "two"] }, { action: "stills", shots: [{ id: "one", hash: hash("one") }] }, { action: "logos" }];
  for (const body of good) assert.deepEqual(reelBody(body), body);
  for (const bad of [{ ...pick, posts: [] }, { ...pick, posts: [post, post] }, { ...pick, posts: [item] }, { ...pick, posts: [{ ...post, mode: "now" }] }, { ...pick, posts: [null] },
    { ...pick, posts: ["1", "2", "3", "4"].map((id) => ({ ...post, id })) }, { ...pick, handle: null }, { ...pick, passed: ["../x"] }, { ...pick, mode: "now" },
    { ...keep, reels: [post] }, { ...keep, handle: "app" }, { action: "pass", host: "a.test", profileRevision: 0, ids: [] },
    { action: "logos", host: "a.test" },
    { action: "stills", shots: Array.from({ length: 19 }, (_, i) => ({ id: "x" + i, hash: hash("x") })) }])
    assert.equal(reelBody(bad), null);
  assert.equal(reelOperation(reelBody(pick)).action, "review-week");
  assert.equal(reelOperation(reelBody(keep)).action, "review-keep");
});

test("several picks fill the next free evenings, or none are approved", () => {
  const stories = five("a.test"), [account] = board([["a.test"]], stories).accounts;
  const posts = account.next.map(({ id, revision, hash }, i) => ({ id, revision, hash, when: account.evenings[i] }));
  const approve = (list) => approveWeek(stories, app("a.test"), target("a.test"), reelOperation(reelBody({ action: "pick", host: "a.test", profileRevision: 0, handle: "app", posts: list, passed: [] })), now);
  assert.deepEqual(approve(posts).map((p) => p.release.when), ["2026-12-26T15:00:00.000Z", "2026-12-27T15:00:00.000Z", "2026-12-28T15:00:00.000Z"]);
  assert.ok(approve(posts).every((p) => p.release.mode === "timed"));
  assert.throws(() => approve([posts[0], { ...posts[1], hash: hash("other") }]));
  assert.throws(() => approve([posts[0], { ...posts[1], when: posts[0].when }]));
});

async function withStudio(run) {
  const root = mkdtempSync(join(tmpdir(), "ig-picks-"));
  const db = openStudio(root);
  try { await run(db, root); } finally { db.close(); rmSync(root, { recursive: true, force: true }); }
}

test("saving for later checks every video, queues nothing, and remembers what was passed", () => withStudio(async (db, root) => {
  db.set("review", [target("b.test", blocked)]);
  const stories = five("b.test").map((p) => {
    writeFileSync(join(root, hash(p.id) + ".mp4"), p.id);
    return db.save({ ...p, revision: 0 }, "seed");
  });
  const item = (p) => ({ id: p.id, revision: p.revision, hash: p.media.hash });
  const [a, b, c] = stories;
  await assert.rejects(keepReels(db, root, app("b.test"), { items: [item(a), { ...item(b), hash: hash("x") }], passed: [] }));
  assert.ok(db.all().every((p) => p.state === "Draft"), "one bad video saves none");
  writeFileSync(join(root, hash(b.id) + ".mp4"), "changed");
  await assert.rejects(keepReels(db, root, app("b.test"), { items: [item(b)], passed: [] }), /missing or changed/);
  await keepReels(db, root, app("b.test"), { items: [item(a)], passed: [b.id, c.id] });
  const saved = db.all().find((p) => p.id === a.id);
  assert.equal(saved.release.mode, "content");
  assert.equal(saved.release.status, "ready");
  assert.deepEqual(passedReels(db), { "b.test": [b.id, c.id] });
  passReels(db, "b.test", [b.id]);
  assert.deepEqual(passedReels(db)["b.test"], [c.id, b.id]);
  assert.throws(() => passReels(db, "b.test", ["other"]), /Wrong app/);
}));

test("the email shows every video, links only to the review page, and stays under Gmail’s limit", () => {
  const names = Array.from({ length: 42 }, (_, i) => `app-with-a-long-name-${i}.example.test`);
  const stories = names.flatMap((n) => five(n));
  stories[0].hook = `<script>alert("x")</script>`;
  const b = board(names.map((n, i) => [n, i < 4 ? {} : blocked]), stories);
  const digest = buildDigest(b, { now, ...links });
  assert.equal(digest.ready, 4);
  assert.equal(digest.saving, 38);
  assert.ok(Buffer.byteLength(digest.html) < 100000, String(Buffer.byteLength(digest.html)));
  for (const a of b.accounts) for (const r of a.next) assert.ok(digest.html.includes(`${links.phone}/${a.host}/${r.id}`));
  assert.ok(!digest.html.includes("<script>"));
  for (const [, href] of digest.html.matchAll(/href="([^"]+)"/g)) assert.ok(href.startsWith(links.phone) || href === links.mac.replaceAll("&", "&#38;"), href);
  assert.match(digest.subject, /^Pick Saturday’s Reels for .+ and 2 more$/);
  const brief = buildDigest(b, { now, ...links, brief: true });
  assert.match(brief.html, /38 more apps waiting/);
  assert.ok(brief.pictures.length < 17);
});

test("the email comes only when something needs a pick, and apps without an account are not repeated daily", () => {
  const stories = [...five("a.test"), ...five("b.test")];
  const both = board([["a.test"], ["b.test", blocked]], stories), later = board([["b.test", blocked]], stories), none = board([], []);
  assert.deepEqual(mailPlan(both, "day", undefined, now), { send: true, brief: false, reason: "" });
  assert.equal(mailPlan(both, "day", { shown: ["b.test"] }, now).brief, true);
  assert.equal(mailPlan(later, "day", undefined, now).send, true);
  assert.equal(mailPlan(later, "day", { shown: ["b.test"] }, now).send, false);
  const monday = now + 3 * 86400000;
  assert.deepEqual(mailPlan(later, "day", { shown: ["b.test"] }, monday), { send: true, brief: false, reason: "" });
  assert.equal(mailPlan(both, "week", undefined, now).send, false);
  assert.equal(mailPlan(both, "week", undefined, monday).send, true);
  assert.equal(mailPlan(both, "off", undefined, monday).send, false);
  assert.equal(mailPlan(none, "day", undefined, monday).send, false);
});

test("one email a day: a clear early failure is retried, an uncertain one never is", () => withStudio(async (db) => {
  const stories = five("a.test"), read = async () => ({ board: board([["a.test"]], stories), logos: {} });
  const art = async () => ({ bytes: Buffer.from("x"), type: "image/jpeg" });
  const go = (send, at = now, mode = "scheduled") => sendReview(db, read, art, mode, { send, now: at });
  await assert.rejects(go(async () => {}), /isn’t set up/);
  saveMailSettings(db, { to: "a@example.com", from: "b@example.com", host: "mail.example.com", user: "u", keychain: "k" });
  assert.throws(() => saveMailSettings(db, { to: "a@example.com\nBcc: x@example.com", from: "b@example.com", host: "mail.example.com", user: "u", keychain: "k" }));
  let sent = 0;
  const count = async (settings, digest, files) => { sent++; assert.equal(settings.to, "a@example.com"); assert.equal(files.length, digest.pictures.length); };
  const early = async () => { throw Object.assign(Error("no"), { command: "CONN", code: "ETIMEDOUT" }); };
  const late = async () => { throw Object.assign(Error("no"), { command: "DATA", code: "ETIMEDOUT" }); };
  assert.equal((await go(early)).status, "failed");
  assert.equal(mailTurn(mailLog(db), now + 60000), false, "not straight away");
  assert.equal((await go(count, now + 1900000)).status, "sent");
  await go(count, now + 3600000);
  assert.equal(sent, 1);
  await go(count, now + 3600000, "now");
  assert.equal(sent, 2, "the button always sends");
  const tomorrow = now + 86400000;
  assert.equal((await go(late, tomorrow)).status, "failed");
  await go(count, tomorrow + 3600000);
  assert.equal(sent, 2);
  assert.equal(mailTurn(undefined, Date.parse("2026-12-25T04:59:00Z")), false);
  assert.equal(mailTurn(undefined, Date.parse("2026-12-25T05:00:00Z")), true, "9:00 in Dubai");
  setMailFrequency(db, "off");
  assert.equal((await go(count, now + 2 * 86400000)).status, "nothing");
  assert.throws(() => setMailFrequency(db, "hourly"));
}));

/** A tiny mail server with its own certificate, so nothing leaves this computer. */
async function mailServer(root, { refuse } = {}) {
  const key = join(root, "key.pem"), cert = join(root, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"], { stdio: "ignore" });
  const got = { commands: [], messages: [] };
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (socket) => {
    let text = "", body = false;
    socket.on("error", () => {});
    socket.write("220 test\r\n");
    socket.on("data", (chunk) => {
      text += chunk.toString("latin1");
      for (;;) {
        const end = text.indexOf(body ? "\r\n.\r\n" : "\r\n");
        if (end < 0) return;
        const part = text.slice(0, end);
        text = text.slice(end + (body ? 5 : 2));
        if (body) { got.messages.push(part); body = false; socket.write("250 ok\r\n"); continue; }
        got.commands.push(part);
        if (/^EHLO/.test(part)) socket.write("250-test\r\n250 AUTH PLAIN\r\n");
        else if (/^AUTH/.test(part)) socket.write(Buffer.from(part.split(" ")[2], "base64").toString() === "\0u\0right" ? "235 ok\r\n" : "535 no\r\n");
        else if (/^DATA/.test(part)) { if (refuse) socket.write("552 too big\r\n"); else { body = true; socket.write("354 go\r\n"); } }
        else if (/^QUIT/.test(part)) socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { got, ca: readFileSync(cert, "utf8"), port: server.address().port, close: () => server.close() };
}

test("the real sender signs in over TLS and delivers one message with its pictures inside", () => withStudio(async (db, root) => {
  const stories = five("a.test"), read = async () => ({ board: board([["a.test"]], stories), logos: {} });
  const art = async () => ({ bytes: Buffer.from("picture"), type: "image/jpeg" });
  const day = (n) => now + n * 86400000;
  for (const [n, server, password, status, detail] of [[0, {}, "right", "sent", /^Pick/], [1, {}, "wrong", "failed", /sign in/], [2, { refuse: true }, "right", "failed", /refused the email \(552\)/]]) {
    const box = await mailServer(root, server);
    try {
      saveMailSettings(db, { to: "a@example.com", from: "b@example.com", host: "localhost", port: box.port, user: "u", keychain: "k" });
      const log = await sendReview(db, read, art, "scheduled", { send: smtp(async () => password, box.ca), now: day(n) });
      assert.equal(log.status, status);
      assert.match(log.detail, detail);
      assert.ok(!JSON.stringify(log).includes(password === "wrong" ? "wrong" : "right\u0000"));
      assert.equal(box.got.messages.length, status === "sent" ? 1 : 0);
      if (status !== "sent") continue;
      const [message] = box.got.messages;
      assert.deepEqual(box.got.commands.filter((c) => /^RCPT/.test(c)), ["RCPT TO:<a@example.com>"]);
      assert.match(message, /From: Hangar <b@example.com>/);
      assert.equal(message.match(/^Content-ID: </gim).length, 3);
      assert.match(message, /multipart\/alternative/);
    } finally { box.close(); }
  }
  const untrusted = await mailServer(root);
  try {
    saveMailSettings(db, { to: "a@example.com", from: "b@example.com", host: "localhost", port: untrusted.port, user: "u", keychain: "k" });
    assert.equal((await sendReview(db, read, art, "scheduled", { send: smtp(async () => "right"), now: day(3) })).status, "failed");
    assert.ok(!untrusted.got.commands.some((c) => /^AUTH/.test(c)), "the password never goes to a server that cannot prove who it is");
  } finally { untrusted.close(); }
}));

test("a missing picture never blocks the email", async () => {
  const b = board([["a.test"]], five("a.test"));
  const { digest, files } = await renderDigest(b, async (p) => { if (p.kind === "logo") throw Error("gone"); return { bytes: Buffer.from("x"), type: "image/gif" }; }, { logos: { "a.test": "logo" }, now });
  assert.ok(!digest.pictures.some((p) => p.kind === "logo"));
  assert.equal(files.length, 3);
});

test("every logo becomes a rounded tile: icons keep their colour to the edge, loose marks are centred on white", async () => {
  const sharp = (await import("sharp")).default;
  const svg = (inner) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">${inner}</svg>`)).png().toBuffer();
  const pixels = async (input) => {
    const { data, info } = await sharp(await logoTile(await svg(input))).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height, info.channels], [144, 144, 4]);
    return (x, y) => [...data.subarray((y * 144 + x) * 4, (y * 144 + x) * 4 + 4)];
  };
  const near = (got, want) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) < 12), `${got} is not ${want}`);
  const icon = await pixels('<rect width="200" height="200" rx="60" fill="#2040c0"/>');
  assert.equal(icon(0, 0)[3], 0, "the corner is see-through, so it suits a light or a dark email");
  near(icon(13, 13), [32, 64, 192, 255]);
  for (const ground of ["", '<rect width="200" height="200" fill="#fff"/>']) {
    const loose = await pixels(ground + '<rect x="90" y="90" width="20" height="20" fill="#c02020"/>');
    near(loose(72, 8), [255, 255, 255, 255]);
    near(loose(30, 72), [192, 32, 32, 255]);
  }
});

test("a new video shows the app's logo before its name, and only the name without one", async () => {
  const { poster } = await import("./instagram-render.mjs");
  const plain = poster("Common Mystery Studio", "What is it?", 0, 0), marked = poster("Common Mystery Studio", "What is it?", 0, 0, false, "bG9nbw==");
  assert.ok(!plain.includes("<image") && plain.includes('<text x="106" y="225"'));
  const [, x, width] = marked.match(/<image x="(\d+)" y="\d+" width="(\d+)"[^>]*href="data:image\/png;base64,bG9nbw=="/).map(Number);
  assert.ok(marked.includes(`<text x="${x + width + 16}" y="225"`), "the name starts after the logo");
});

test("two apps whose logo addresses start alike keep their own logo", () => {
  const b = board([["a.test"], ["b.test"]], [...five("a.test"), ...five("b.test")]);
  const { pictures } = buildDigest(b, { ...links, logos: { "a.test": "https://www.example.com/a.png", "b.test": "https://www.example.com/b.png" }, now });
  assert.equal(new Set(pictures.filter((p) => p.kind === "logo").map((p) => p.cid)).size, 2);
});

test("the schedule runs each step once a day in Dubai time, and one failure does not stop the rest", async () => {
  const mail = { every: "day" }, at = (t) => Date.parse(`2026-12-25T${t}:00+04:00`), today = "2026-12-25T02:20:00Z";
  assert.deepEqual(dueSteps({ mail }, at("06:10")), { prepare: false, email: false });
  assert.deepEqual(dueSteps({ mail }, at("06:20")), { prepare: true, email: false });
  assert.deepEqual(dueSteps({ mail, maintenance: today }, at("09:05")), { prepare: false, email: true });
  assert.deepEqual(dueSteps({ mail, maintenance: today, log: { day: "2026-12-25", status: "sent", tries: 1 } }, at("12:00")), { prepare: false, email: false });
  assert.equal(dueSteps({ maintenance: today }, at("12:00")).email, false, "no email until it is set up");
  const ran = [];
  const done = await runSchedule({ stories: [], mail }, { post: async () => { ran.push("post"); return []; }, prepare: async () => { ran.push("prepare"); throw Error("down"); }, email: async () => { ran.push("email"); return { ok: true }; } }, at("09:05"));
  assert.deepEqual(ran, ["post", "prepare", "email"]);
  assert.deepEqual(done.map((x) => [x.step, x.ok]), [["prepare", false], ["email", true]]);
});

const studio = (t, hosts, stories) => {
  const root = mkdtempSync(join(tmpdir(), "ig-aside-")), db = openStudio(root);
  t.after(() => { db.close(); rmSync(root, { recursive: true, force: true }); });
  db.set("review", hosts.map((h) => target(h, blocked)));
  for (const p of stories) db.save({ ...p, revision: 0 }, "test");
  return db;
};

test("an app off the posting list keeps its Reels and picks, and comes back as it was", (t) => {
  const picked = { state: "Approved", release: { mode: "content", status: "ready", hash: hash("a1") } };
  const db = studio(t, ["a.test", "b.test"], [reel("a.test", "a0"), reel("a.test", "a1", "Reel", picked), reel("b.test", "b0")]);
  passReels(db, "a.test", ["a0"]);
  const rows = db.get("review"), cards = db.all();
  setAside(db, "a.test", "tool");
  assert.deepEqual(reviewProducts(db).map((r) => r.host), ["b.test"]);
  assert.equal(asideApps(db)["a.test"].as, "tool");
  assert.deepEqual([db.get("review"), db.all()], [rows, cards], "only the note is new");
  setAside(db, "a.test", "on");
  assert.deepEqual(reviewProducts(db).map((r) => r.host), ["a.test", "b.test"]);
  assert.deepEqual(passedReels(db)["a.test"], ["a0"]);
  assert.throws(() => setAside(db, "a.test", "merged"), /Choose/);
});

test("an app with a post lined up can’t be taken out", (t) => {
  const db = studio(t, ["a.test"], [reel("a.test", "a0", "Reel", { state: "Approved", release: { mode: "timed", status: "queued", when: "2026-12-26T15:00:00.000Z", hash: hash("a0") } })]);
  assert.throws(() => setAside(db, "a.test", "off"), /lined up/);
  assert.deepEqual(reviewProducts(db).map((r) => r.host), ["a.test"]);
});

test("two names for one app become one entry with every Reel, and can be taken apart again", (t) => {
  const part = (host, id, volume) => reel(host, id, "Illustrated series", { series: { title: id, episode: 1, size: 5, ...(volume ? { volume } : {}) } });
  const db = studio(t, ["a.test", "b.test"], [part("a.test", "a0"), part("a.test", "a1", 2), part("b.test", "b0"), part("b.test", "b1", 2), reel("b.test", "b2")]);
  passReels(db, "b.test", ["b2"]);
  assert.equal(mergeApp(db, "b.test", "a.test"), 3);
  assert.deepEqual(reviewProducts(db).map((r) => r.host), ["a.test"]);
  assert.ok(db.all().every((p) => p.host === "a.test"));
  assert.deepEqual(db.all().filter((p) => p.series).map((p) => p.series.volume ?? 1).sort(), [1, 2, 3, 4], "each story keeps its own number");
  assert.deepEqual(passedReels(db)["a.test"], ["b2"]);
  assert.throws(() => setAside(db, "b.test", "on"), /part of another/);
  assert.throws(() => mergeApp(db, "b.test", "a.test"), /off the list/);
  assert.equal(splitApp(db, "b.test"), 3);
  assert.deepEqual(reviewProducts(db).map((r) => r.host), ["a.test", "b.test"]);
  assert.deepEqual(db.all().filter((p) => p.host === "b.test").map((p) => [p.id, p.series?.volume, p.series?.merged]), [["b0", 1, undefined], ["b1", 2, undefined], ["b2", undefined, undefined]]);
  assert.deepEqual(asideApps(db), {});
});

test("an app with a picked Reel is not merged", (t) => {
  const db = studio(t, ["a.test", "b.test"], [reel("b.test", "b0", "Reel", { state: "Approved", release: { mode: "content", status: "ready", hash: hash("b0") } })]);
  assert.throws(() => mergeApp(db, "b.test", "a.test"), /picked/);
  assert.equal(db.all()[0].host, "b.test");
});
