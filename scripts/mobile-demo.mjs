/**
 * The phone app against a pretend Mac: real page, real encrypted link, made-up data, no agents or services touched.
 * Run `node relay/build.mjs --preview`, then `node scripts/mobile-demo.mjs`, and open the printed address.
 */
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { broker } from "../relay/broker.mjs";
import { createHost } from "../relay/host.mjs";
import { randomId } from "../relay/wire.mjs";

const at = m => new Date(Date.now() - m * 60000).toISOString();
const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(8 + body.length); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc(body), 4 + body.length); return out; };
const picture = (a, b, n = 160) => {
  const raw = Buffer.alloc((n * 3 + 1) * n), head = Buffer.alloc(13);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let i = 0; i < 3; i++) { const t = (x + y) / 2 / n; raw[y * (n * 3 + 1) + 1 + x * 3 + i] = a[i] * (1 - t) + b[i] * t; }
  head.writeUInt32BE(n); head.writeUInt32BE(n, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]).toString("base64");
};
const art = [picture([40, 60, 140], [240, 150, 90]), picture([20, 90, 90], [180, 230, 190]), picture([90, 30, 90], [250, 190, 120])];
const row = (id, agent, title, state, m, project, more = {}) => ({ id, agent, title, state, at: at(m), source: "Indexed session", repos: ["demo/" + project.toLowerCase().replace(/ /g, "-")], project, summary: "", events: [], ...more });
const rows = [
  row("claude:s1", "claude", "Choose how invoices are numbered", "needs input", 3, "Paper Trail", { events: [{ at: at(3), message: "Two numbering styles would work. Should each year start again from 1, or keep counting?", tool: "" }] }),
  row("job:j1", "codex", "Add a dark theme to the settings page", "running", 1, "Tide Clock", { source: "Hangar job", events: [{ at: at(1), message: "", tool: "Editing settings.tsx" }, { at: at(4), message: "The colours are in one file, so I am adding a second set there.", tool: "" }] }),
  row("claude:s2", "claude", "Speed up the photo import", "completed", 42, "Field Notes", { events: [{ at: at(42), message: "Import now takes 3 seconds for 200 photos. All 18 tests pass.", tool: "" }] }),
  row("codex:s3", "codex", "Fix the calendar on small screens", "completed", 130, "Tide Clock", { events: [{ at: at(130), message: "The week view fits at 320 pixels.", tool: "" }] }),
  row("antigravity:a1", "antigravity", "Sketch a landing page", "idle", 300, "Field Notes", { summary: "12 recorded steps" }),
];
const names = ["Tide Clock", "Paper Trail", "Field Notes", "Orchard", "Lantern", "Small Print", "Harbour", "Kite Weather", "Long Table", "Quiet Hours"];
const projects = names.map((name, i) => ({ id: "gh:demo/" + name.toLowerCase().replace(/ /g, "-"), name, full: "demo/" + name.toLowerCase().replace(/ /g, "-"), about: ["Tides and sunrise for sailors", "Invoices without the paper", "A field journal with photos"][i] ?? "", island: i < 4 ? "Outdoors" : "Studio",
  focus: i < 2, here: i !== 9, branch: i === 1 ? "feat/numbers" : "main", dirty: [3, 0, 1][i] ?? 0, ahead: i === 1 ? 2 : 0, behind: i === 2 ? 4 : 0, at: at(i * 700 + 5), url: "https://example.com", site: i < 3 ? "https://example.com" : null,
  commits: [{ at: at(90), subject: "Show tomorrow's first tide" }, { at: at(1500), subject: "Make the dial easier to read" }], push: i === 1 ? ["feat/numbers (2 commits)"] : [], pull: i === 2 ? ["main"] : [] }));
const services = [["project-engine", "Project engine", true], ["ollama", "Chat models", true], ["qwen", "Local AI Toolkit", false], ["whisper", "Dictation", false]].map(([id, name, on]) => ({ id, name, status: on ? "running" : "stopped", healthy: on, category: "", does: [], core: id === "project-engine" }));
let made = [{ id: "m1", kind: "image", prompt: "A lighthouse at dusk in soft mist", state: "done", at: Date.now() - 4e6, type: "image/png" }, { id: "m2", kind: "voice", prompt: "Welcome aboard. The next ferry leaves at noon.", state: "failed", at: Date.now() - 9e6, error: "The model stopped answering. Check it in Mac." }];
const product = (name, i) => ({ id: name, name, domain: "example.com", hosts: [name.toLowerCase().replace(/ /g, "") + ".example"], repos: ["demo/" + name.toLowerCase().replace(/ /g, "-")], open: 2, island: "Outdoors", focused: !i, starred: !i, fresh: i, previous: 0, last: { at: at(400), state: "ready" }, releases: 3, failed: i === 1 ? 1 : 0, users: 120 * (i + 1) });
const day = n => { const d = new Date(); d.setDate(d.getDate() - 6 + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

const ops = {
  mac: () => ({ name: "Demo Mac", memory: { total: 128, free: 74, unified: true }, services, jobs: { running: 1, limit: 2 }, agents: [{ id: "claude", name: "Claude Code", installed: true, signedIn: process.env.DEMO_SIGNED_OUT !== "1" }, { id: "codex", name: "Codex", installed: true, signedIn: true }] }),
  service: a => { const s = services.find(x => x.id === a.id); s.healthy = a.action !== "stop"; s.status = s.healthy ? "running" : "stopped"; return { ok: true }; },
  logs: () => ({ lines: ["10:02:11 ready", "10:02:14 loaded model in 2.9 s", "10:05:40 answered in 1.2 s"] }),
  machines: () => ({ machines: [{ id: "desk", name: "Desk PC", online: true, memory: 64, platform: "win32" }, { id: "old", name: "Studio Mini", online: false, memory: null, platform: null }] }),
  storage: () => ({ drives: [{ id: "/", label: "Macintosh HD", kind: "disk", total: 2e12, free: 6.1e11 }, { id: "/v", label: "Archive", kind: "disk", total: 4e12, free: 2.4e11 }] }),
  usage: () => ({ days: [4, 7, 3, 9, 6, 2, 5].map((n, i) => ({ day: day(i), codex: n * 3.1e6, claude: ((n * 7) % 9) * 2.2e6 })), tokens: { codex: 1.12e8, claude: 6.4e7 }, cost: 212, at: at(1), projects: [{ name: "tide-clock", tokens: 9e7, share: .51 }, { name: "paper-trail", tokens: 4e7, share: .23 }] }),
  projects: () => ({ projects }), git: a => ({ results: [{ status: "done", message: a.action === "push" ? "Pushed 2 commits on feat/numbers." : "main moved forward 4 commits." }] }),
  task: a => { rows.unshift(row("job:n" + rows.length, a.provider, a.prompt, "running", 0, projects.find(p => p.id === a.repo).name, { source: "Hangar job", events: [{ at: at(0), message: "", tool: "Reading the project" }] })); return { id: "n" + (rows.length - 1) }; },
  reply: a => ops.task({ provider: "claude", repo: projects[1].id, prompt: a.prompt }),
  job: a => { const j = rows.find(r => r.id === "job:" + a.id); if (j) j.state = "stopped"; return { ok: true }; },
  upload: a => ({ done: a.part === a.parts - 1 }),
  studio: () => ({ tools: ["chat", "image", "voice", "video"].map(id => { const s = services[id === "chat" ? 1 : 2]; return { id, ready: s.healthy, service: s.id, serviceName: s.name, model: id === "chat" ? "Private model" : id === "image" ? "Picture model" : null }; }), voices: services[2].healthy ? [{ id: "warm", name: "Warm" }, { id: "bright", name: "Bright" }, { id: "low", name: "Low" }] : [] }),
  make: a => { const m = { id: "m" + Date.now(), kind: a.kind, prompt: a.prompt, state: "working", at: Date.now() }; made.unshift(m); setTimeout(() => Object.assign(m, { state: "done", type: "image/png" }), 5000); return { id: m.id }; },
  makes: () => ({ makes: made }), forget: a => { made = made.filter(m => m.id !== a.id); return { ok: true }; },
  library: () => ({ items: ["Harbour morning", "Tide dial", "Orchard rows", "Kite study"].map((name, i) => ({ id: "l" + i, kind: "image", name, project: names[i], at: Date.now() - i * 9e6, size: 1e6, poster: true })), next: null, total: 4 }),
  posters: a => ({ posters: Object.fromEntries(a.ids.map((id, i) => [id, "data:image/png;base64," + art[i % 3]])) }), media: () => ({ type: "image/png", parts: 1, data: art[0] }),
};
const reports = {
  "/api/mobile": () => ({ rows, observedAt: at(0), antigravityError: null, host: "Demo Mac" }),
  "/api/mobile/portfolio": () => ({ totals: { fresh: 4, users: 860, releases: 9, failed: 1 }, products: names.slice(0, 4).map(product), marketing: [{ host: "tideclock.example", campaign: [{ title: "Launch week", goal: "100 sailors try it", channel: "Instagram", stage: "live", reached: 1200, outcomes: 18 }], drafts: 3, scheduled: 2, published: 11 }], at: at(2), errors: [], connection: {} }),
  "/api/mobile/reels": () => ({ accounts: [], waiting: 3, due: 1 }),
};
const upstream = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  if (req.url !== "/api/mobile/op") return res.setHeader("content-type", "application/json").end(JSON.stringify(reports[req.url]?.() ?? {}));
  const { name, args } = JSON.parse(raw);
  if (name === "chat") {
    res.setHeader("content-type", "application/x-ndjson");
    res.write('{"thinking":true}\n');
    await new Promise(done => setTimeout(done, 900));
    for (const w of "Spring tides happen around new and full moons, when the sun and moon pull in line. Expect the highest water about a day or two later.".split(/(?<= )/)) { if (res.destroyed) return; res.write(JSON.stringify({ text: w }) + "\n"); await new Promise(done => setTimeout(done, 60)); }
    return res.end();
  }
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(ops[name](args)));
});
await new Promise(done => upstream.listen(0, "127.0.0.1", done));
let origin;
const token = randomId(), server = broker({ token, dir: "var/relay-preview/web", origin: () => origin });
await new Promise(done => server.listen(Number(process.env.DEMO_PORT) || 0, "127.0.0.1", done));
origin = "http://127.0.0.1:" + server.address().port;
const host = createHost({ dir: mkdtempSync(join(tmpdir(), "hangar-demo-")), port: upstream.address().port, validate: () => null, settings: { origin, token } });
setInterval(() => { const { request, ready, offer } = host.manage("status"); if (request) host.manage("approve", request.ref); else if (ready && !offer && process.env.DEMO_PORT) host.manage("offer"); }, 200);
while (!host.manage("status").ready) await new Promise(done => setTimeout(done, 50));
const link = () => { const s = host.manage("status"); return (s.offer ?? host.manage("offer").offer).url; };
console.log(link());
process.on("message", () => process.send(link()));
