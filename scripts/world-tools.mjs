// Hangar's project world, for coding agents.
//
// What is waiting on the owner (uncommitted, not pushed, a pull needed, pull requests), one project's brief, the
// recent Claude and Codex sessions, which session made each commit and where two of them overlapped, the coding jobs
// Hangar runs, and the small set of actions the World offers
// (focus / park / hide, a note, open a folder in an agent, rescan). Every tool reads the bundled project engine on
// 127.0.0.1:7789 — the same engine World and Sessions read — so an agent and the owner see one answer.
//
// Nothing here touches a repo: the engine resolves folders by project id through its private roots file, and the
// only writes are Hangar's own metadata (spine notes, islands) and the jobs the owner asked for.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const KINDS = ["commit", "push", "pull", "prs"];
const INTENTS = [...KINDS, "issues"];
const TITLES = { commit: "To commit", push: "To push", pull: "To pull", prs: "Pull requests" };
const APPS = ["claude", "codex", "code", "cursor", "folder"];
const STATES = ["focus", "parked", "hidden", "none"];
const REPO = { type: "string", description: "A project name (move-quest), owner/name, or Hangar project id." };
const DAY = 86_400_000;

export class WorldError extends Error {}

/** Start the bundled engine the way the console does: detached, so it outlives this helper. */
function startEngine() {
  const child = spawn(process.execPath, [path.join(HERE, "start-engine.mjs")], { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
}

export function worldTools({
  engine = process.env.HANGAR_ENGINE_URL ?? `http://127.0.0.1:${process.env.HANGAR_ENGINE_PORT || 7789}`,
  fetch: fetchImpl = (url, init) => globalThis.fetch(url, init),
  start = startEngine,
  dataDir = process.env.HANGAR_ENGINE_DATA_DIR || path.join(HERE, "..", "var", "engine"),
  islandsFile = path.join(HERE, "..", "var", "islands.json"),
  now = () => Date.now(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  timeZone = undefined, // the machine's own; tests pin one
} = {}) {
  // ── the engine ─────────────────────────────────────────────────────────────
  async function request(p, body, timeoutMs) {
    const init = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify(body) };
    const res = await fetchImpl(`${engine}${p}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  let woke = false;
  async function wake() {
    woke = true;
    try { start(); } catch { return false; }
    for (let i = 0; i < 60; i++) {
      await sleep(500);
      try {
        const { data } = await request("/api/status", undefined, 2000);
        if (data.protocol === "hangar-engine-v1") return true;
      } catch { /* not up yet */ }
    }
    return false;
  }

  /** GET (no body) or POST (a body) one engine route; starts the engine once if nothing answers. */
  async function api(p, body, timeoutMs = 120_000) {
    let out;
    try {
      out = await request(p, body, timeoutMs);
    } catch (e) {
      if (woke || !(await wake())) {
        throw new WorldError(`Hangar's project engine on ${engine} is not running and could not be started (${e.message}). Open World in Hangar once, or run "node scripts/start-engine.mjs" in the Hangar repo.`);
      }
      out = await request(p, body, timeoutMs);
    }
    if (!out.res.ok) throw new WorldError(out.data.error || `The project engine answered ${out.res.status} for ${p}.`);
    return out.data;
  }

  /**
   * What the user chose in World: Discontinued, off the map, hidden islands. It is Hangar's own, so it is in the
   * console's file and not in the engine. Read on every call: an unreadable file must not hide work, so it counts
   * as no choices.
   */
  function choices() {
    try { return JSON.parse(fs.readFileSync(islandsFile, "utf8")) || {}; } catch { return {}; }
  }
  const chosen = (map, id) => (map && Object.hasOwn(map, id) ? map[id] : undefined);
  const stopped = (r) => r.attention === "discontinued";

  /** The engine's map with those choices on top. Keep it in step with organizeWorld in src/lib/islands.ts; a test compares them. */
  function organize(d, prefs) {
    const islands = new Set([...(d.islands || d.families || []).map((f) => f.id), ...Object.keys(prefs.custom || {})]);
    return { ...d, repos: d.repos.map((r) => {
      const assigned = chosen(prefs.assignments, r.id), home = r.hiddenByIsland || r.family;
      const family = assigned && islands.has(assigned) ? assigned : home;
      const attention = chosen(prefs.attention, r.id) === "discontinued" ? "discontinued" : r.attention;
      const islandHidden = chosen(prefs.hidden, family) === true;
      const placed = chosen(prefs.projectVisibility, r.id) ?? (r.hidden && !r.hiddenByIsland);
      return { ...r, attention, islandHidden, hidden: attention === "discontinued" || placed || islandHidden };
    }) };
  }
  const doc = async () => organize(await api("/api/atlas"), choices());

  // ── reading the map ────────────────────────────────────────────────────────
  let rootsCache;
  function roots() {
    if (rootsCache === undefined) {
      try { rootsCache = JSON.parse(fs.readFileSync(path.join(dataDir, "roots.json"), "utf8")).roots || {}; } catch { rootsCache = {}; }
    }
    return rootsCache;
  }
  const folderOf = (site) => (site && roots()[site.root] ? path.join(roots()[site.root], site.rel || "") : null);
  const sites = (r) => r.sites || [];
  const mainSite = (r) => sites(r).find((s) => s.role === "canonical") || sites(r)[0] || null;
  const siteIndex = (r) => Math.max(0, sites(r).findIndex((s) => s.role === "canonical"));
  const label = (r) => r.fullName || r.name;
  const visible = (d) => d.repos.filter((r) => !r.hidden);
  const own = (r) => r.kind !== "vendor" && r.kind !== "fork";
  const island = (d, r) => (d.families || []).find((f) => f.id === r.family)?.name || r.family || "";

  function pendingOf(r) {
    const risk = (ids) => (r.risks || []).find((k) => ids.includes(k.id))?.text || null;
    return { commit: sites(r).reduce((n, s) => n + (s.dirty || 0), 0), push: risk(["unpushed", "offmap"]), pull: risk(["pull"]), prs: r.openPRs || 0 };
  }

  function ago(iso) {
    const t = iso ? Date.parse(iso) : NaN;
    if (!Number.isFinite(t)) return "never";
    const mins = Math.max(0, Math.round((now() - t) / 60_000));
    return mins < 90 ? `${mins} min ago` : mins < 48 * 60 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} days ago`;
  }

  function resolve(d, ref) {
    ref = (ref || "").trim();
    if (!ref) throw new WorldError("Say which project.");
    const low = ref.toLowerCase();
    for (const test of [(r) => r.id === ref, (r) => (r.fullName || "").toLowerCase() === low, (r) => r.name.toLowerCase() === low]) {
      const hits = d.repos.filter(test);
      if (hits.length === 1) return hits[0];
      if (hits.length) {
        const mine = hits.filter((r) => r.kind === "mine");
        const here = mine.length ? mine : hits.filter((r) => r.onMachine);
        if (here.length === 1) return here[0];
        throw new WorldError("More than one project matches: " + hits.map(label).join(", "));
      }
    }
    const hits = d.repos.filter((r) => r.name.toLowerCase().includes(low));
    if (hits.length === 1) return hits[0];
    if (hits.length) throw new WorldError("Did you mean: " + hits.slice(0, 10).map(label).join(", ") + "?");
    throw new WorldError(`No project called ${ref} on the map.`);
  }

  const waiting = (p) => [p.commit && `${p.commit} uncommitted`, p.push && "to push", p.pull && "to pull", p.prs && `${p.prs} PRs`].filter(Boolean).join(", ") || "nothing waiting";

  // ── tools ──────────────────────────────────────────────────────────────────
  async function pending({ kind, scope = "mine" } = {}) {
    if (kind && !KINDS.includes(kind)) throw new WorldError("kind is one of commit, push, pull, prs.");
    if (!["mine", "all"].includes(scope)) throw new WorldError("scope is mine or all.");
    const d = await doc();
    const active = visible(d);
    const shown = active.filter((r) => scope === "all" || own(r));
    const skipped = active.length - shown.length;
    const away = d.repos.filter((r) => r.hidden && (scope === "all" || own(r)));
    const ended = away.filter(stopped).length, off = away.length - ended;
    const groups = Object.fromEntries(KINDS.map((k) => [k, []]));
    for (const r of shown) {
      const p = pendingOf(r);
      for (const k of KINDS) if (p[k]) groups[k].push({ repo: label(r), kind: r.kind, detail: p[k], folder: folderOf(mainSite(r)), focus: r.attention === "focus" });
    }
    const lines = [`This machine checked ${ago(d.machine?.scannedAt)}, GitHub ${ago(d.github?.fetchedAt)}.` +
      (scope === "mine" ? ` Your own repos; ${skipped} vendor ${skipped === 1 ? "copy or fork" : "copies and forks"} left out (scope all shows them).` : " Every visible repo, vendor copies and forks included.") +
      (away.length ? ` Also left out: ${[ended && `${ended} discontinued`, off && `${off} off the map`].filter(Boolean).join(", ")}.` : "")];
    lines.push(KINDS.map((k) => `${groups[k].length} ${TITLES[k].toLowerCase()}`).join(" · "));
    for (const k of KINDS) {
      if (kind && k !== kind) continue;
      const rows = groups[k].sort((a, b) => Number(b.focus) - Number(a.focus) || (typeof b.detail === "number" ? b.detail - a.detail : 0) || a.repo.localeCompare(b.repo));
      lines.push(`\n${TITLES[k]} (${rows.length})`);
      for (const x of rows) {
        const what = k === "commit" ? `${x.detail} uncommitted` : k === "prs" ? `${x.detail} open` : x.detail;
        lines.push(`- ${x.repo}${x.focus ? " [focus]" : ""}${x.kind !== "mine" ? ` (${x.kind})` : ""}: ${what}${x.folder && k !== "prs" ? ` — ${x.folder}` : ""}`);
      }
      if (!rows.length) lines.push("- nothing");
    }
    return lines.join("\n");
  }

  async function find({ query } = {}) {
    const q = (query || "").trim().toLowerCase();
    if (!q) throw new WorldError("Say what to look for.");
    const d = await doc();
    const score = (r) => (r.name.toLowerCase() === q ? 3 : r.name.toLowerCase().startsWith(q) ? 2 : r.name.toLowerCase().includes(q) ? 1.5 : (r.description || "").toLowerCase().includes(q) ? 1 : 0);
    const away = (r) => (stopped(r) ? 2 : r.hidden ? 1 : 0);
    const hits = d.repos.filter(score).sort((a, b) => away(a) - away(b) || score(b) - score(a)).slice(0, 8);
    if (!hits.length) return `No project matches ${q}.`;
    return hits.map((r) => {
      const where = sites(r).map((s) => `\n  folder: ${folderOf(s) || `${s.root}/${s.rel}`} (${s.role}, ${s.branch || "detached"})`).join("");
      const state = stopped(r) ? "discontinued" : r.hidden ? "off the map" : r.attention || "";
      return `- ${label(r)} (${island(d, r)}${state ? `, ${state}` : ""}${r.kind !== "mine" ? `, ${r.kind}` : ""}): ${(r.description || "").slice(0, 120)}\n  ${r.url || "no GitHub repo"} · ${waiting(pendingOf(r))}${where}`;
    }).join("\n");
  }

  async function brief({ repo } = {}) {
    const d = await doc();
    const r = resolve(d, repo);
    const [sess, work, apps, plans] = await Promise.all([
      api(`/api/sessions?repo=${encodeURIComponent(r.id)}`).catch(() => ({ sessions: [] })),
      api("/api/work").catch(() => ({ jobs: [] })),
      api("/api/apps").catch(() => ({ apps: [] })),
      api("/api/plans").catch(() => ({ links: {} })),
    ]);
    const m = r.meaning || {};
    const lines = [`${label(r)} — ${[island(d, r), r.kind, r.recency, r.stage].filter(Boolean).join(" · ")}${r.attention ? ` · ${r.attention}` : ""}${r.hidden && !stopped(r) ? " · off the map" : ""}`];
    if (stopped(r)) lines.push("Discontinued: the user stopped working on this project. Do not propose work on it unless they ask.");
    else if (r.hidden) lines.push("Off the map: the user took this project out of their lists. Do not propose work on it unless they ask.");
    if (m.purpose) lines.push(m.purpose);
    if (r.url) lines.push(`${r.url} · ${r.openPRs || 0} open PRs · ${r.openIssues || 0} open issues · last activity ${ago(r.lastActivity)}`);
    if (m.next || m.blockers) lines.push(`Where you left it:${m.next ? ` next: ${m.next}` : ""}${m.blockers ? ` · blocked: ${m.blockers}` : ""}`);
    if ((r.risks || []).length) lines.push("Needs you: " + r.risks.map((k) => k.text).join("; "));
    if (!sites(r).length) lines.push("Not on this machine.");
    for (const s of sites(r)) {
      lines.push(`Folder: ${folderOf(s) || `${s.root}/${s.rel}`} (${s.role}, on ${s.branch || "detached"}${s.dirty ? `, ${s.dirty} uncommitted` : ""}${s.ahead ? `, ${s.ahead} ahead` : ""}${s.behind ? `, ${s.behind} behind` : ""}; last commit ${ago(s.lastCommit)})`);
    }
    const commits = (mainSite(r)?.commits || []).slice(0, 5);
    if (commits.length) lines.push("Recent commits:" + commits.map((c) => `\n  ${c.sha} ${c.subject} (${ago(c.at)})`).join(""));
    const app = (apps.apps || []).find((a) => a.repo === r.id);
    if (app) {
      const kinds = (app.apps || []).map((a) => `${a.label}${a.targets?.length ? ` [${a.targets.map((t) => `${t.label}${t.ok ? "" : `: ${t.why}`}`).join(", ")}]` : ""}`).join("; ");
      lines.push(app.running?.length ? `Running now: ${app.running.map((x) => `:${x.port} (${x.by === "atlas" ? "started by Hangar" : "started elsewhere"})`).join(", ")}${kinds ? ` — ${kinds}` : ""}` : kinds ? `App: ${kinds} (not running)` : "No app detected.");
    }
    const jobs = (work.jobs || []).filter((j) => j.repo === r.id).slice(0, 3);
    if (jobs.length) lines.push("Hangar jobs:" + jobs.map((j) => `\n  ${j.id.slice(0, 8)} ${j.provider} · ${j.kind || "code"} · ${j.state} · ${ago(j.startedAt)}${lastLine(j)}`).join(""));
    const recent = (sess.sessions || []).slice(0, 6);
    lines.push(recent.length ? "Recent sessions (evidence of past work, not of a running process):" + recent.map((s) => `\n  ${s.provider} · ${s.title || s.summary} · ${ago(s.lastEventAt || s.updatedAt)}${s.state && s.state !== "unknown" ? ` · ${s.state}` : ""} · ${s.id}`).join("") : "No indexed Claude or Codex sessions for this project.");
    const link = plans.links?.[r.id];
    if (link) lines.push(`PlanQuest plan: ${typeof link === "string" ? link : JSON.stringify(link)}`);
    return lines.join("\n");
  }

  const lastLine = (j) => { const o = (j.output || []).at(-1); return o ? `\n    ${String(o.text).slice(0, 200)}` : ""; };

  async function sessionsTool({ repo, provider, days = 14, limit = 20 } = {}) {
    if (provider && !["claude", "codex"].includes(provider)) throw new WorldError("provider is claude or codex.");
    days = Math.min(Math.max(Number(days) || 14, 1), 365);
    limit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const lib = await api("/api/sessions/library");
    let rows = (lib.sessions || []).filter((s) => !s.archived);
    let scope = "every project";
    const marks = choices().attention;
    if (repo) {
      const r = resolve(await doc(), repo);
      rows = rows.filter((s) => (s.projects || []).some((p) => p.id === r.id));
      scope = label(r);
    }
    if (provider) rows = rows.filter((s) => s.provider === provider);
    rows = rows.filter((s) => now() - Date.parse(s.activityAt || s.updatedAt) <= days * DAY);
    const probes = rows.filter((s) => s.probe).length;
    rows = rows.filter((s) => !s.probe);
    rows.sort((a, b) => Date.parse(b.activityAt || b.updatedAt) - Date.parse(a.activityAt || a.updatedAt));
    const claude = rows.filter((s) => s.provider === "claude").length;
    const lines = [`${rows.length} session${rows.length === 1 ? "" : "s"} in ${scope} over the last ${days} days: ${claude} Claude Code, ${rows.length - claude} Codex.${rows.length > limit ? ` Showing ${limit}.` : ""}` +
      (probes ? ` ${probes} test run${probes === 1 ? "" : "s"} in a temp folder left out.` : "")];
    for (const s of rows.slice(0, limit)) {
      const projects = (s.projects || []).map((p) => `${p.name}${chosen(marks, p.id) === "discontinued" ? " (discontinued)" : ""}`).join(", ") || "no project";
      const changed = (s.changed || []).length ? ` · changed: ${s.changed.slice(0, 3).map((c) => c.subject).join("; ")}${s.changedCount > 3 ? ` (+${s.changedCount - 3} more)` : ""}` : "";
      lines.push(`- ${s.provider === "codex" ? "CX" : "CL"} ${s.title}${changed} — ${projects} · ${s.idleDays === 0 ? "today" : `${s.idleDays ?? "?"}d idle`}${s.unread === true ? " · unread" : ""}${s.opensIn ? ` · opens in ${s.opensIn}` : ""} · ${s.id}`);
    }
    return lines.join("\n");
  }

  const agentName = (a) => (a === "claude" ? "Claude" : a === "codex" ? "Codex" : "unknown");
  const tag = (a) => (a === "claude" ? "CL" : a === "codex" ? "CX" : "??");

  const dayFormat = () => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone });
  const clockFormat = () => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });

  /** Every project at once: totals, then each Claude-and-Codex collision, then each project's share. */
  async function everyProject(days) {
    const b = await api(`/api/activity/all?days=${days}`);
    const day = dayFormat(), clock = clockFormat();
    const when = (iso) => `${day.format(new Date(iso))} ${clock.format(new Date(iso))}`;
    const commits = b.projects.flatMap((p) => p.commits);
    const count = (list, agent) => list.filter((c) => c.agent === agent).length;
    const named = (p, key) => { const s = p.sessions.find((x) => x.key === key); return s ? `${tag(s.provider)} ${s.title || `${agentName(s.provider)} session`} (${s.id.slice(0, 8)})` : key; };
    const bands = b.projects.flatMap((p) => p.overlaps.map((o) => ({ p, o })));
    const cross = bands.filter((x) => x.o.crossAgent).sort((x, y) => Date.parse(y.o.from) - Date.parse(x.o.from));
    const lines = [`All projects, ${when(b.from)} – ${when(b.to)} (${b.days} days): ${commits.length} commit${commits.length === 1 ? "" : "s"} on main ` +
      `(${count(commits, "claude")} Claude, ${count(commits, "codex")} Codex, ${count(commits, "unknown")} unknown) in ${b.projects.length} project${b.projects.length === 1 ? "" : "s"}; ` +
      `${cross.length} collision${cross.length === 1 ? "" : "s"} between Claude and Codex${bands.length > cross.length ? `, ${bands.length - cross.length} more between sessions of one agent` : ""}.`];
    if (cross.length) lines.push("\nCOLLISIONS (Claude and Codex in the same project within two hours):");
    for (const { p, o } of cross) {
      lines.push(`- ${p.name} ${when(o.from)}–${clock.format(new Date(o.to))}: ${o.sessions.map((k) => named(p, k)).join("; ")}. ${o.sharedFiles.length ? `Both touched ${o.sharedFiles.slice(0, 3).join(", ")}.` : "Different files."}`);
    }
    if (b.projects.length) lines.push("\nProjects (commits: Claude / Codex / unknown):");
    for (const p of b.projects) {
      lines.push(`- ${p.name}: ${p.commits.length} (${count(p.commits, "claude")} / ${count(p.commits, "codex")} / ${count(p.commits, "unknown")}) · ${p.sessions.length} session${p.sessions.length === 1 ? "" : "s"}${p.overlaps.some((o) => o.crossAgent) ? " · collision" : ""}`);
    }
    if (!b.projects.length) lines.push("\nNo commits on main and no agent sessions in any project in this window.");
    lines.push("\nGive a repo for one project's commits, the session behind each and why.");
    return lines.join("\n");
  }

  async function activityTool({ repo, days = 7 } = {}) {
    days = Math.min(Math.max(Math.round(Number(days)) || 7, 1), 30);
    if (!(repo || "").trim()) return everyProject(days);
    const r = resolve(await doc(), repo);
    const a = await api(`/api/activity?repo=${encodeURIComponent(r.id)}&days=${days}`);
    if (!a.available) return `${label(r)}: ${a.reason}`;
    const day = dayFormat(), clock = clockFormat();
    const when = (iso) => `${day.format(new Date(iso))} ${clock.format(new Date(iso))}`;
    const sessions = new Map(a.sessions.map((s) => [s.key, s]));
    const named = (key) => { const s = sessions.get(key); return s ? `${s.title || `${agentName(s.provider)} session`} (${s.id.slice(0, 8)})` : key; };
    const count = (agent) => a.commits.filter((c) => c.agent === agent).length;
    const lines = [`${label(r)} on ${a.branch}, ${when(a.from)} – ${when(a.to)} (${a.days} days): ${a.commits.length} commit${a.commits.length === 1 ? "" : "s"}` +
      ` (${count("claude")} Claude, ${count("codex")} Codex, ${count("unknown")} unknown), ${a.sessions.length} session${a.sessions.length === 1 ? "" : "s"}, ${a.overlaps.length} overlap${a.overlaps.length === 1 ? "" : "s"}.${a.truncated ? " Only the newest 500 commits are joined." : ""}`];
    for (const o of a.overlaps) {
      const who = o.crossAgent ? "Claude and Codex both worked on it" : `${o.sessions.length} ${agentName(o.agents[0])} sessions worked on it`;
      lines.push(`\nOVERLAP ${when(o.from)}–${clock.format(new Date(o.to))}: ${who} — ${o.sessions.map(named).join("; ")}. ${o.sharedFiles.length ? `Both touched ${o.sharedFiles.slice(0, 5).join(", ")}.` : "No file was touched by both."}`);
    }
    let shown = "";
    for (const c of a.commits) {
      const d = day.format(new Date(c.at));
      if (d !== shown) { lines.push(`\n${d}`); shown = d; }
      lines.push(`  ${clock.format(new Date(c.at))} ${tag(c.agent)} ${c.short} ${c.subject} — ${c.session ? `${named(c.session)}: ${c.why}` : c.why}`);
    }
    if (!a.commits.length) lines.push(`\nNo commits on ${a.branch} in this window.`);
    if (a.sessions.length) lines.push("\nSessions in this project:");
    for (const s of a.sessions) {
      lines.push(`- ${tag(s.provider)} ${s.title || `${agentName(s.provider)} session`} · ${s.commits.length} commit${s.commits.length === 1 ? "" : "s"}, ${s.edits} edit${s.edits === 1 ? "" : "s"} · ${s.spans.map((p) => `${when(p.from)}–${clock.format(new Date(p.to))}`).join(", ")} · ${s.id}`);
    }
    lines.push(`\n${a.basis}`);
    return lines.join("\n");
  }

  async function jobs({ id } = {}) {
    const work = await api("/api/work");
    const all = work.jobs || [];
    if (id) {
      const j = all.find((x) => x.id === id || x.id.startsWith(id));
      if (!j) throw new WorldError(`No Hangar job starts with ${id}.`);
      const head = `${j.project} · ${j.provider} · ${j.kind || "code"} · ${j.state} · started ${ago(j.startedAt)}${j.endedAt ? `, ended ${ago(j.endedAt)} (exit ${j.exitCode})` : ""}${j.session ? ` · continues session ${j.session}` : ""}`;
      return [head, `Task: ${String(j.prompt || "").slice(0, 600)}`, "Output:", ...(j.output || []).map((o) => `  ${o.text}`)].join("\n");
    }
    const agents = await api("/api/agents").catch(() => null);
    const running = all.filter((j) => ["running", "stopping", "unobserved"].includes(j.state)).length;
    const lines = [`${running} running of ${work.limit ?? 2} allowed.`];
    for (const a of agents?.agents || []) lines.push(`${a.name}: ${!a.installed ? "not installed" : a.signedIn === false ? `not signed in (${a.reason})` : "signed in"}`);
    if (!all.length) lines.push("No Hangar jobs yet.");
    for (const j of all.slice(0, 10)) lines.push(`- ${j.id.slice(0, 8)} ${j.project} · ${j.provider} · ${j.kind || "code"} · ${j.state} · ${ago(j.startedAt)}${lastLine(j)}`);
    return lines.join("\n");
  }

  async function job({ action, repo, provider, prompt, session, id } = {}) {
    if (action === "start") {
      if (!["claude", "codex"].includes(provider)) throw new WorldError("provider is claude or codex.");
      if (typeof prompt !== "string" || !prompt.trim()) throw new WorldError("Give the job a task.");
      const r = resolve(await doc(), repo);
      const out = await api("/api/work", { action: "start", repo: r.id, provider, prompt: prompt.trim(), ...(session ? { session } : {}) });
      const started = out.job || out;
      return `Started ${provider} in ${label(r)} as job ${started.id || "?"}. Read its steps with hangar_jobs id=${(started.id || "").slice(0, 8)}; it keeps running after this call.`;
    }
    if (action === "stop" || action === "acknowledge") {
      if (!id) throw new WorldError("Which job? Use hangar_jobs for ids.");
      const full = (await api("/api/work")).jobs?.find((x) => x.id === id || x.id.startsWith(id));
      await api("/api/work", { action, id: full?.id || id });
      return action === "stop" ? `Stop requested for job ${id}.` : `Job ${id} acknowledged; its checkout is free for a new job.`;
    }
    throw new WorldError("action is start, stop or acknowledge.");
  }

  async function open({ repo, app, intent } = {}) {
    if (!APPS.includes(app)) throw new WorldError(`app is one of ${APPS.join(", ")}.`);
    if (intent && !INTENTS.includes(intent)) throw new WorldError("intent is one of commit, push, pull, prs, issues.");
    const r = resolve(await doc(), repo);
    if (!sites(r).length) throw new WorldError(`${label(r)} is not on this machine.`);
    const out = await api("/api/open", { repo: r.id, site: siteIndex(r), with: app, ...(intent ? { intent } : {}) });
    return `Opened ${label(r)} in ${out.app || app}.`;
  }

  async function note({ repo, state, next, purpose } = {}) {
    if (state && !STATES.includes(state)) throw new WorldError(`state is one of ${STATES.join(", ")}.`);
    const fields = {};
    if (state) Object.assign(fields, { focus: state === "focus", parked: state === "parked", hidden: state === "hidden" });
    if (typeof next === "string") fields.next = next;
    if (typeof purpose === "string") fields.purpose = purpose;
    if (!Object.keys(fields).length) throw new WorldError("Give a state, a next step or a purpose to save.");
    const r = resolve(await doc(), repo);
    // The mark outranks the engine's own states, so saving one here would change nothing the user sees.
    if (state && stopped(r)) throw new WorldError(`${label(r)} is discontinued. Only the user brings it back, with Bring back in Hangar's World.`);
    const placed = chosen(choices().projectVisibility, r.id);
    // Their own choice in World outranks the engine's, so saving the opposite here would say "done" and change nothing.
    if (state && placed !== undefined && placed !== fields.hidden) throw new WorldError(`The user ${placed ? "took" : "put"} ${label(r)} ${placed ? "off" : "on"} the map in Hangar's World, and that choice wins. Ask them to change it there.`);
    if (state && !fields.hidden && placed === undefined && r.islandHidden) throw new WorldError(`${label(r)} is on an island the user hid. Ask them to show the island in Hangar's World.`);
    await api("/api/notes", { repo: r.id, fields });
    const did = [state && (state === "none" ? "back on its island" : state), typeof next === "string" && "next step saved", typeof purpose === "string" && "purpose saved"].filter(Boolean).join(", ");
    return `${label(r)}: ${did}. Saved in Hangar only; the repo is untouched.`;
  }

  async function cleanupTool() {
    const queue = (await api("/api/sessions/library")).claudeQueue || [];
    if (!queue.length) return "Nothing is waiting to be archived in the Claude app.";
    return [`${queue.length} Claude app session${queue.length === 1 ? "" : "s"} the user archived in Hangar's Clean up, still open in the Claude app. Archive each with the app's session archive tool, using the id below. Hangar counts it as archived once the app does.`,
      ...queue.map((q) => `- ${q.appId} · ${q.title}`)].join("\n");
  }

  /** What the owner is really after, from their latest step back: so a session can say which goal its work serves. */
  async function stepbackTool({ goal } = {}) {
    const data = await api("/api/stepback");
    const latest = data.latest;
    if (!latest) return "The user has not run a step back in Hangar yet, so there are no goals to check your work against. Carry on. If they seem to be juggling many sessions, suggest Sessions → Step back in Hangar.";
    const read = latest.read || {}, sessions = latest.sessions || {}, memory = data.memory || {};
    const goals = read.goals || [];
    const STATE = { moving: "moving", stalled: "stalled", waiting: "waiting on them", done: "done" };
    // Their own call on a goal: the one made on this read, else the last one made on a goal of the same title.
    const callOn = (g) => latest.decisions?.[g.id] || [...(memory.goals || [])].reverse().find((m) => m.title === g.title && m.decision) || null;
    const said = (g) => { const c = callOn(g); return c ? `their call: ${c.decision}${c.note ? ` (${c.note})` : ""}` : "no call from them yet"; };
    const days = Math.floor((now() - Date.parse(latest.at)) / DAY);
    const reader = { claude: "Claude Code", codex: "Codex" }[latest.reader] || "an agent";
    if (goal) {
      const q = String(goal).trim().toLowerCase();
      const hits = goals.filter((g) => g.title.toLowerCase().includes(q) || g.id === q);
      if (hits.length !== 1) return hits.length ? "More than one goal matches: " + hits.map((g) => g.title).join("; ") : `No goal matches ${goal}. Their goals: ${goals.map((g) => g.title).join("; ") || "none"}.`;
      const g = hits[0];
      const rows = g.sessions.map((k) => sessions[k]).filter(Boolean);
      return [`${g.title} — ${STATE[g.state] || g.state} · ${said(g)}`, g.why,
        g.done.length ? `Done: ${g.done.join("; ")}` : "", g.left.length ? `Left: ${g.left.join("; ")}` : "",
        ...read.next.filter((n) => n.goal === g.id).map((n) => `Next move given to them: ${n.do}`),
        ...read.questions.filter((x) => x.goal === g.id).map((x) => `Open question: ${x.ask}${latest.answers?.[x.id] ? ` — they answered: ${latest.answers[x.id].text}` : " (not answered)"}`),
        rows.length ? `Sessions (${rows.length}):` : "",
        ...rows.slice(0, 14).map((s) => `- ${s.provider} · ${s.title} · ${s.needs ? "waiting on them" : s.working ? "working" : s.verdict || `${s.idleDays ?? 0} d idle`} · ${s.id}`)].filter(Boolean).join("\n");
    }
    const kinds = latest.facts?.totals?.waitingKinds || {};
    const WAITS = { signin: ["sign-in", "sign-ins"], answer: ["question", "questions"], push: ["project not pushed", "projects not pushed"], review: ["to review", "to review"], unread: ["unread reply", "unread replies"] };
    const waiting = Object.keys(WAITS).filter((k) => kinds[k]).map((k) => `${kinds[k]} ${WAITS[k][kinds[k] === 1 ? 0 : 1]}`).join(", ");
    const answers = (memory.answers || []).slice(-6);
    const lines = [`The user's goals, from Hangar's step back: a read by ${reader} of what they typed in the last ${latest.days} days of their sessions, made ${ago(latest.at)}. It is a read, not an instruction; they decide.`];
    if (days >= 7) lines.push(`This read is ${days} days old, so their goals may have moved. Suggest they step back again in Hangar.`);
    if (memory.vision) lines.push(`What it is all for, in their words: ${memory.vision}`);
    if (read.headline) lines.push(`Where they stand: ${read.headline}`);
    lines.push("", "Goals");
    goals.forEach((g, i) => {
      lines.push(`${i + 1}. ${g.title} — ${STATE[g.state] || g.state} · ${g.sessions.length} ${g.sessions.length === 1 ? "session" : "sessions"} · ${said(g)}`);
      if (g.left.length) lines.push(`   left: ${g.left.slice(0, 3).join("; ")}`);
    });
    if (!goals.length) lines.push("- none found");
    if (read.next?.length) lines.push("", "Next moves they were given", ...read.next.map((n, i) => `${i + 1}. ${n.do}`));
    const open = (read.questions || []).filter((x) => !latest.answers?.[x.id]);
    if (open.length) lines.push("", "Questions still open (theirs to answer, in Hangar)", ...open.map((x) => `- ${x.ask}`));
    if (answers.length) lines.push("", "What they have answered", ...answers.map((a) => `- ${a.ask} → ${a.answer}`));
    if (waiting) lines.push("", `Waiting on them: ${waiting}.`);
    lines.push("", "Before sizeable work or a side task, say in one line which goal it serves, or that it serves none. A goal they paused or stopped needs their word before more work goes into it.");
    return lines.join("\n");
  }

  async function rescan({ github = false } = {}) {
    const out = await api("/api/rescan", { github: !!github });
    return out.started ? `Rescan started (this machine${github ? " and GitHub" : ""}); the map updates when it finishes.` : "A scan is already running.";
  }

  async function appsTool({ repo } = {}) {
    const data = await api("/api/apps");
    const m = data.machine || {};
    const can = `This machine: Node ${m.node ? "yes" : "no"}, Flutter ${m.flutter ? "yes" : "no"}, Android SDK ${m.androidSdk ? "yes" : "no"}, Xcode ${m.xcode ? "yes" : "no"}.`;
    if (repo) {
      const r = resolve(await doc(), repo);
      const a = (data.apps || []).find((x) => x.repo === r.id);
      if (!a) return `${label(r)}: no app detected. ${can}`;
      const lines = [`${label(r)}: ${a.running?.length ? "running on " + a.running.map((x) => `:${x.port}`).join(", ") : "not running"}.`];
      for (const app of a.apps || []) lines.push(`- ${app.label}${app.dir ? ` in ${app.dir}` : ""}: ${(app.targets || []).map((t) => `${t.label} ${t.ok ? "can run here" : `cannot run here (${t.why})`}`).join("; ")}`);
      lines.push(can);
      return lines.join("\n");
    }
    const live = (data.apps || []).filter((a) => a.running?.length);
    return [`${live.length} projects have an app running. ${can}`, ...live.map((a) => `- ${a.name}: ${a.running.map((x) => `:${x.port} (${x.by === "atlas" ? "started by Hangar" : "started elsewhere"})`).join(", ")}`)].join("\n");
  }

  // The dispatcher wants { text } or { error }; engine and validation failures are errors, anything else is a bug.
  const guard = (fn) => async (args) => {
    try { return { text: await fn(args || {}) }; }
    catch (e) { if (e instanceof WorldError) return { error: e.message }; throw e; }
  };
  const read = { readOnlyHint: true, openWorldHint: false };

  return [
    { name: "hangar_pending", description: "What is waiting on the user across their projects: uncommitted changes, commits on no remote branch, a pull needed, open pull requests. Start here when they ask what needs doing. Projects the user marked discontinued or took off the map are left out. Counts come from the last scan and say how old they are. kind narrows to one list; scope all adds vendor copies and forks.", inputSchema: { type: "object", properties: { kind: { type: "string", enum: KINDS }, scope: { type: "string", enum: ["mine", "all"], description: "mine (default) leaves out vendor copies and forks." } } }, annotations: read, run: guard(pending) },
    { name: "hangar_brief", description: "What an agent should know before working in a project: purpose, island, what needs the user, the folder on this machine with its branch state, recent commits, whether its app is running, Hangar jobs, and recent Claude Code and Codex sessions. Session history is evidence of past work, never proof that something is running or finished.", inputSchema: { type: "object", properties: { repo: REPO }, required: ["repo"] }, annotations: read, run: guard(brief) },
    { name: "hangar_find", description: "Find projects by name or description: GitHub address, island, folders on this machine and what is waiting on each. Projects that are off the map or discontinued come last and say so.", inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] }, annotations: read, run: guard(find) },
    { name: "hangar_sessions", description: "Recent Claude Code and Codex sessions indexed on this machine, newest first, with the project each touched and whether its desktop app can open it. Filter by project, agent and days. Use it to find the conversation to continue rather than starting over.", inputSchema: { type: "object", properties: { repo: REPO, provider: { type: "string", enum: ["claude", "codex"] }, days: { type: "number", description: "Look back this many days (default 14)." }, limit: { type: "number", description: "At most this many rows (default 20)." } } }, annotations: read, run: guard(sessionsTool) },
    { name: "hangar_activity", description: "Who changed what. Without repo: every project's main-branch commits over the last days split by Claude Code and Codex, and each collision where both agents worked on the same project within two hours. With repo: that project's commits, each tied to the session that made it and the evidence why, and every overlap between its sessions. Use it to find out which agent made a change, or whether two collided before a release.", inputSchema: { type: "object", properties: { repo: { ...REPO, description: "Optional: one project (name, owner/name or Hangar id). Leave out for every project." }, days: { type: "number", description: "Look back this many days, 1 to 30 (default 7)." } } }, annotations: read, run: guard(activityTool) },
    { name: "hangar_jobs", description: "The coding jobs Hangar itself ran (an agent started from Hangar in a project folder): state, when, and the last thing it said, plus whether Claude Code and Codex are signed in for the next one. With id, the full step-by-step output of one job.", inputSchema: { type: "object", properties: { id: { type: "string", description: "A job id or its first characters." } } }, annotations: read, run: guard(jobs) },
    { name: "hangar_job", description: "start: run Claude Code or Codex on a task in a project's main folder as a Hangar job (at most two at once, one per checkout; the agent's own permissions apply; optionally continue an indexed session). stop: end a running job. acknowledge: clear a job the engine lost track of. Ask the user before starting work on their behalf.", inputSchema: { type: "object", properties: { action: { type: "string", enum: ["start", "stop", "acknowledge"] }, repo: REPO, provider: { type: "string", enum: ["claude", "codex"] }, prompt: { type: "string", description: "start: the task, up to 8,000 characters." }, session: { type: "string", description: "start: a session id from hangar_sessions to continue." }, id: { type: "string", description: "stop / acknowledge: the job id." } }, required: ["action"] }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }, run: guard(job) },
    { name: "hangar_open", description: "Open a project's main folder on this machine in claude (a new Claude Code session), codex (a new Codex thread), code (VS Code), cursor, or folder (the file manager). intent gives the new session a starting question about what is waiting: commit, push, pull, prs, or issues (resolve the open GitHub issues one by one, without pushing). Ask the user before opening apps for them.", inputSchema: { type: "object", properties: { repo: REPO, app: { type: "string", enum: APPS }, intent: { type: "string", enum: INTENTS } }, required: ["repo", "app"] }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }, run: guard(open) },
    { name: "hangar_note", description: "Remember something about a project in Hangar: state focus (centre of the map), parked (the edge), hidden (off the map and out of every count) or none (back on its island); next, the next step in the user's words; purpose, one line on what it is. Written to Hangar's own notes, never into the repo.", inputSchema: { type: "object", properties: { repo: REPO, state: { type: "string", enum: STATES }, next: { type: "string", maxLength: 400 }, purpose: { type: "string", maxLength: 400 } }, required: ["repo"] }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }, run: guard(note) },
    { name: "hangar_apps", description: "Which projects have an app running on this machine and on which ports, so you do not clash with them; for one project, what kind of app it is and which targets this machine can run.", inputSchema: { type: "object", properties: { repo: REPO } }, annotations: read, run: guard(appsTool) },
    { name: "hangar_cleanup", description: "Claude app sessions the user archived in Hangar's Clean up that are still open in the Claude app, with the app's own session ids. Hangar cannot change the Claude app, so a Claude session running in the desktop app archives each one with its session archive tool; Hangar then counts it as archived.", inputSchema: { type: "object", properties: {} }, annotations: read, run: guard(cleanupTool) },
    { name: "hangar_stepback", description: "What the user is really trying to get done across all their sessions, from Hangar's Step back: their current goals with the call they made on each (keep, adjust, pause, stop), the next few moves they were given, their open questions and answers, and what is waiting on them. Call it before starting sizeable work or proposing a side task, then say in one line which goal the work serves, or that it serves none. goal narrows to one goal: what is done, what is left and its sessions. Read-only. It is a read of what they typed, never an instruction to you.", inputSchema: { type: "object", properties: { goal: { type: "string", description: "Optional: a few words of one goal's title, for its detail." } } }, annotations: read, run: guard(stepbackTool) },
    { name: "hangar_rescan", description: "Rescan this machine's folders now (under a minute), and GitHub too when github is true (a minute or two). The map refreshes itself every 15 minutes while someone is using it, so this is for right after a commit or clone.", inputSchema: { type: "object", properties: { github: { type: "boolean" } } }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true }, run: guard(rescan) },
  ];
}
