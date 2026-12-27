import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import test, { mock } from "node:test";
registerHooks({ resolve: (name, context, next) => next(/^\.[\w./-]*\/[\w-]+$/.test(name) ? `${name}.ts` : name, context) });
const kit = "../kits/real-people";
const { sourceOf, isLiveSite, isSoftware } = await import(`${kit}/people-rules.ts`);
const client = await import(`${kit}/people-client.ts`);
const { createPeople, onePerPerson, accountCode } = await import(`${kit}/people-server.ts`);
const { firestorePeople } = await import(`${kit}/people-store-firestore.ts`);
const { blobPeople } = await import(`${kit}/people-store-blob.ts`);

const SITE = "https://www.notes.example";
const KEY = "k".repeat(32);
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36";
const MINUTE = 60_000, DAY = 86_400_000;
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(setImmediate); };

function fakeFirestore() {
  const docs = new Map();
  const doc = (id) => ({ ref: id, data: () => docs.get(id) && structuredClone(docs.get(id)) });
  const query = (ids) => ({
    get: async () => ({ docs: ids().map(doc) }),
    limit: (n) => query(() => ids().slice(0, n)),
  });
  return {
    docs,
    collection: () => ({
      doc: (id) => id,
      where: (field, op, value) => query(() => [...docs.keys()].filter((id) => (op === ">=" ? docs.get(id)[field] >= value : docs.get(id)[field] === value))),
      orderBy: (field) => query(() => [...docs.keys()].sort((a, b) => docs.get(a)[field] - docs.get(b)[field])),
    }),
    runTransaction: (run) => run({ get: async (id) => doc(id), set: (id, data) => docs.set(id, { ...docs.get(id), ...data }) }),
    batch: () => { const gone = []; return { delete: (id) => gone.push(id), commit: async () => gone.forEach((id) => docs.delete(id)) }; },
  };
}

/** Lists two names at a time, so paging is used. */
function fakeBlob() {
  const files = new Map();
  return {
    files,
    put: async (path) => { if (files.has(path)) throw new Error("This blob already exists"); files.set(path, new Date(Date.now())); },
    list: async ({ prefix, cursor, limit = 2 }) => {
      const names = [...files.keys()].filter((p) => p.startsWith(prefix)).sort();
      const from = cursor ? Number(cursor) : 0;
      const page = names.slice(from, from + limit);
      return { blobs: page.map((pathname) => ({ pathname, uploadedAt: files.get(pathname) })), hasMore: from + limit < names.length, cursor: String(from + limit) };
    },
    del: async (paths) => paths.forEach((p) => files.delete(p)),
  };
}

const stores = {
  firestore: () => { const db = fakeFirestore(); return { store: firestorePeople(db), size: () => db.docs.size, raw: () => JSON.stringify([...db.docs]) }; },
  blob: () => { const b = fakeBlob(); return { store: blobPeople(b), size: () => new Set([...b.files.keys()].map((p) => p.split("/")[2])).size, raw: () => [...b.files.keys()].join("\n") }; },
};

/** A fake browser on a fake clock, talking to the kit's real server. */
function world(kind, { accounts = {}, options = {} } = {}) {
  const held = stores[kind]();
  const people = createPeople({
    app: { id: "notes", name: "Notes", url: SITE, adminUrl: `${SITE}/admin` },
    store: () => held.store,
    features: ["note_saved", "note_shared"],
    account: async (token) => accounts[token] ?? null,
    isAdmin: async (token) => token === "admin",
    readKey: () => KEY,
    ...options,
  });
  const sent = [];
  const net = { down: false };
  const storage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  let listeners = [];
  let stop = () => {};
  const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  const browser = () => { set("localStorage", storage()); set("sessionStorage", storage()); };
  browser();
  set("navigator", { webdriver: false });
  set("fetch", async (url, init) => {
    if (net.down) throw new TypeError("offline");
    const body = JSON.parse(init.body);
    const res = await people.post(new Request(new URL(url, SITE), { ...init, keepalive: false, headers: { ...init.headers, "User-Agent": CHROME, "Sec-Fetch-Site": "same-origin" } }));
    sent.push([body.stage, body.event, res.status].filter(Boolean).join(" "));
    return res;
  });
  return {
    people, held, sent, net, browser,
    async open(path, { referrer = "", site = SITE } = {}) {
      stop();
      listeners = [];
      set("window", { location: new URL(path, site), addEventListener: (type, run) => listeners.push([type, run]), removeEventListener: () => {} });
      set("document", { referrer, visibilityState: "visible" });
      stop = client.startPeople({ siteUrl: SITE });
      await settle();
    },
    async input(type = "pointerdown", isTrusted = true) { for (const [t, run] of listeners) if (t === type) run({ isTrusted }); await settle(); },
    async wait(ms, step = 1000) { for (let t = 0; t < ms; t += step) mock.timers.tick(step); await settle(); },
    async report(token = KEY) { return people.report(new Request(`${SITE}/api/admin/funnel`, { headers: { Authorization: `Bearer ${token}` } })); },
    async counts(days = 30) { const w = (await (await this.report()).json()).windows.find((x) => x.days === days); return { steps: w.steps.map((s) => s.people), w }; },
    close: () => stop(),
  };
}

test("only an admin's report lists people, and without names or ids", async (t) => {
  mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.parse("2026-12-30T10:00:00Z") });
  t.after(() => mock.timers.reset());
  const w = world("firestore", { accounts: { tok: { uid: "u1", createdAt: Date.now(), staff: false } } });
  await w.open("/");
  await w.input();
  client.personSignedIn("u1", async () => "tok");
  await settle();
  assert.equal("people" in (await (await w.report(KEY)).json()), false, "Hangar's key gets counts only");
  const { people } = await (await w.report("admin")).json();
  assert.equal(people.length, 1);
  const raw = JSON.stringify(people);
  for (const secret of ["u1", accountCode("u1"), localStorage.getItem(client.PERSON_KEY)]) assert.equal(raw.includes(secret), false);
  w.close();
});

for (const kind of Object.keys(stores)) {
  test(`${kind}: one person from first visit to active member, each step sent once`, async (t) => {
    mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.parse("2026-12-30T10:00:00Z") });
    t.after(() => mock.timers.reset());
    const accounts = {};
    const w = world(kind, { accounts });
    await w.open("/", { referrer: "https://www.google.com/" });
    await w.wait(MINUTE);
    await w.input("pointerdown", false);
    assert.deepEqual(w.sent, [], "a page nobody touched sends nothing");
    assert.equal(localStorage.getItem(client.PERSON_KEY), null, "and makes no id");

    client.personUsed("note_saved");
    await w.input();
    assert.deepEqual(w.sent, ["visited 200", "used note_saved 200"]);
    client.personUsed("note_saved");
    await w.wait(20_000);
    assert.deepEqual((await w.counts()).steps, [1, 1, 1, 0, 0], "use implies engaged");
    await w.wait(20_000);
    assert.deepEqual(w.sent, ["visited 200", "used note_saved 200", "engaged 200"]);

    accounts.tok = { uid: "u1", createdAt: Date.now(), staff: false };
    client.personSignedIn("u1", async () => "tok");
    await settle();
    client.personSignedIn("u1", async () => "tok");
    await settle();
    assert.equal(w.sent.filter((s) => s.startsWith("member")).length, 1);
    assert.deepEqual((await w.counts()).steps, [1, 1, 1, 1, 0], "using it before signing up isn't active");

    await w.wait(MINUTE);
    client.personUsed("note_saved");
    await settle();
    const { steps, w: month } = await w.counts();
    assert.deepEqual(steps, [1, 1, 1, 1, 1]);
    assert.deepEqual(month.features, [{ name: "note_saved", people: 1 }]);
    assert.equal(month.sources[0].source, "google");
    assert.equal(month.cameBack, 0);
    assert.ok(!w.held.raw().includes("u1"), "the account id itself is not kept");

    // Three days on, in a new month.
    await w.wait(3 * DAY, DAY);
    await w.open("/");
    await w.input();
    const later = (await w.counts()).w;
    assert.equal(later.steps[0].people, 1);
    assert.equal(later.cameBack, 1);
    assert.equal((await (await w.report()).json()).countedFrom, "2026-12-30");

    await w.people.forget("someone-else");
    assert.equal(w.held.size(), 1);
    await w.people.forget("u1");
    assert.equal(w.held.size(), 0);
    w.close();
  });

  test(`${kind}: staff and existing members are left out, and two browsers are one person`, async (t) => {
    mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.parse("2026-12-10T10:00:00Z") });
    t.after(() => mock.timers.reset());
    const accounts = {
      staff: { uid: "s", createdAt: Date.now() - 90 * DAY, staff: true },
      old: { uid: "o", createdAt: Date.now() - DAY, staff: false },
      fresh: { uid: "n", createdAt: Date.now(), staff: false },
    };
    const w = world(kind, { accounts });
    for (const token of ["staff", "old", "fresh", "fresh"]) {
      w.browser();
      await w.open("/");
      await w.input("keydown");
      client.personSignedIn(accounts[token].uid, async () => token);
      await settle();
      // The second browser of the same new person signs in the next day.
      if (token === "fresh") await w.wait(DAY, DAY);
    }
    const { steps, w: month } = await w.counts();
    assert.deepEqual(steps, [1, 1, 1, 1, 1], "seen on a later day, so active");
    assert.deepEqual(month.leftOut, { staff: 1, existingMembers: 1 });
    w.close();
  });
}

test("a second page counts as engaged on full page loads, and only after an input", async (t) => {
  mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.parse("2026-12-10T10:00:00Z") });
  t.after(() => mock.timers.reset());
  const w = world("blob");
  await w.open("/start");
  await w.open("/home");
  assert.deepEqual(w.sent, []);
  await w.input("wheel");
  await w.open("/about");
  assert.deepEqual(w.sent, ["visited 200", "engaged 200"]);
  w.close();
});

test("what failed is sent again, in order, and a refused step doesn't block the rest", async (t) => {
  mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.parse("2026-12-10T10:00:00Z") });
  t.after(() => mock.timers.reset());
  const w = world("blob");
  await w.open("/");
  w.net.down = true;
  await w.input();
  client.personUsed("unknown_feature");
  client.personUsed("note_shared");
  await settle();
  assert.deepEqual(w.sent, []);
  w.net.down = false;
  client.personSignedIn("anonymous", async () => "not-an-account");
  await settle();
  assert.deepEqual(w.sent, ["visited 200", "member 401", "used unknown_feature 400", "used note_shared 200"]);
  w.close();
});

test("previews and local servers count nobody, and clearing storage doesn't loop", async () => {
  const w = world("blob");
  await w.open("/", { site: "https://notes-git-x.vercel.app" });
  await w.input();
  assert.deepEqual(w.sent, []);
  assert.ok(isLiveSite("notes.example", SITE) && isLiveSite("www.notes.example", SITE));
  assert.ok(!isLiveSite("localhost", "http://localhost:3000") && !isLiveSite("evilnotes.example", SITE));
  globalThis.localStorage = { getItem: () => null, setItem: () => { throw new Error("full"); } };
  await w.open("/");
  await w.input();
  assert.deepEqual(w.sent, []);
  w.close();
});

test("the server refuses other sites, bad ids and months, and leaves no trace of software", async () => {
  const w = world("blob");
  const id = crypto.randomUUID();
  const post = async (body, headers = {}) => (await w.people.post(new Request(`${SITE}/api/people`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "User-Agent": CHROME, ...headers } }))).status;
  assert.equal(await post({ id, stage: "visited" }, { "Sec-Fetch-Site": "cross-site" }), 403);
  assert.equal(await post("nope"), 400);
  assert.equal(await post("null"), 400);
  assert.equal(await post("x".repeat(3000)), 413);
  assert.equal(await post({ id: "../../x", stage: "visited" }), 400);
  assert.equal(await post({ id, stage: "visited", since: "2999-01" }), 400);
  assert.equal(await post({ id, stage: "visited", since: "../.." }), 400);
  assert.equal(await post({ id, stage: "admin" }), 400);
  assert.equal(await post({ id, stage: "used", event: "a/b" }), 400);
  assert.equal(await post({ id, stage: "member" }), 401);
  assert.equal(await post({ id, stage: "visited", automated: true }), 200);
  assert.equal(await post({ id, stage: "visited" }, { "User-Agent": "Mozilla/5.0 HeadlessChrome/143" }), 200);
  assert.equal(w.held.size(), 0);
  assert.ok(isSoftware("curl/8") && isSoftware(null) && !isSoftware(CHROME));
});

test("only an admin or the full key reads the report, and it says when an app has no accounts", async () => {
  const w = world("blob");
  assert.equal((await w.report("")).status, 401);
  assert.equal((await w.report("visitor")).status, 401);
  assert.equal((await w.report("admin")).status, 200);
  assert.equal((await w.report()).status, 200);
  assert.equal((await world("blob", { options: { readKey: () => "short" } }).report("short")).status, 401);
  assert.equal((await world("blob", { options: { readKey: () => undefined } }).report("")).status, 401);
  assert.equal((await world("blob", { options: { store: () => null } }).report()).status, 503);
  assert.equal((await (await w.report()).json()).noAccounts, undefined);
  assert.equal((await (await world("blob", { options: { account: undefined } }).report()).json()).noAccounts, true);
});

test("a storage failure is reported, not taken for a file that is already there", async () => {
  const blob = { ...fakeBlob(), put: async () => { throw new Error("storage is down"); } };
  await assert.rejects(blobPeople(blob).record("id", "2026-12", { stage: "engaged" }, Date.now()), /storage is down/);
});

test("merging browsers keeps the first visit and drops the account", () => {
  const account = accountCode("u");
  const [p, ...rest] = onePerPerson([
    { firstSeenAt: 2 * DAY, account, existingMember: true, days: ["1970-01-03"], usedAt: 5 },
    { firstSeenAt: DAY, account, signedUpAt: DAY, days: ["1970-01-02"] },
  ]);
  assert.equal(rest.length, 0);
  assert.deepEqual([p.firstSeenAt, p.usedAt, p.active, p.existingMember, p.account], [DAY, 5, true, undefined, undefined]);
});

test("where a visit came from", () => {
  for (const [href, referrer, want] of [
    [`${SITE}/`, "", "direct"], [`${SITE}/`, "https://notes.example/x", "direct"], [`${SITE}/`, "https://t.co/a", "twitter"],
    [`${SITE}/`, "https://pinterest.co/", "other"], [`${SITE}/`, "https://www.reddit.com/r/x", "reddit"], [`${SITE}/?utm_source=ig`, "https://google.com", "instagram"],
    [`${SITE}/?utm_source=big_launch`, "", "other"], [`${SITE}/`, "https://netflix.com/", "other"],
  ]) assert.equal(sourceOf(href, referrer), want, `${href} from ${referrer}`);
});

test("installs into an app, notices edits, and the plain JavaScript copy runs", async () => {
  const dir = await mkdtemp(join(tmpdir(), "real-people-"));
  const run = (...args) => { try { return execFileSync(process.execPath, ["kits/real-people/install.mjs", dir, ...args], { encoding: "utf8", stdio: "pipe" }); } catch (e) { return e.stdout + e.stderr; } };
  assert.match(run(), /--store/);
  assert.match(run("--store", "blob", "--js"), /people-store-blob\.js/);
  assert.match(run("--check"), /^Current/);
  await writeFile(join(dir, "package.json"), '{"type":"module"}');
  const server = await import(pathToFileURL(join(dir, "people-server.js")));
  assert.equal(typeof server.createPeople, "function");
  await writeFile(join(dir, "people-rules.js"), "// edited\n");
  assert.match(run("--check"), /Not current: people-rules\.js/);
  assert.match(run(), /Wrote people-rules\.js/);
  assert.match(await readFile(join(dir, "people-rules.js"), "utf8"), /VISITOR_ID/);
});
