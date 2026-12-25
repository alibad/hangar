"use client";

import { Facts, Rows, Section, useDetails, type Row } from "../../kits/admin/admin-kit";
import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, ArrowRight, Bookmark, Check, ChevronDown, ClipboardCheck, FileText, Folder, FolderInput, GitCommitHorizontal, Layers, Pin, Play, Sparkles, X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import "./session-library.css";
import HangarLoading from "./hangar-loading";
import { ProjectBadge, ProjectList } from "./project-identity";
import AgentMark from "./agent-mark";
import ClaudeHandoff from "./claude-handoff";
import SessionReviews, { NAME, reviewLabel, type Review } from "./session-reviews";

export type LibrarySession = {
  claudeLimit?: boolean; limitOrigin?: string;
  id: string; key: string; provider: string; model: string; title: string; updatedAt: string; activityAt: string;
  state: string; summary: string; canResume: boolean; idleDays: number | null; unread: boolean | null;
  reviewed: boolean; group: string | null; nativeGroup: string | null; nativeKnown: boolean; pinned: boolean;
  archived: boolean; archiveScope: "hangar" | "codex" | "claude" | null; protected: boolean; reviewDue: boolean; snoozedUntil: string | null;
  /** Archived from Hangar and waiting for a Claude session to archive it in the Claude app. */
  archivePending?: boolean;
  /** The Claude app's own id for it, when the app holds it. */
  appId?: string | null;
  /** Hangar's check-in on it (and Claude's, when asked), while nothing has happened in it since. */
  checkin?: Checkin | null;
  /** The Claude app's one-line status of the last turn (completed, blocked on you, or ready for review), when it is current. */
  status?: { category: string; detail: string; needsAction: string } | null;
  /** A Hangar job is running in it, or its app shows a turn that has not ended and is still writing. */
  working?: boolean;
  projects: { id: string; name: string; evidence: string; files: string[] }[];
  suggestion: { id: string; name: string; reason: string; confidence: string } | null;
  /** Where Open takes it: its desktop app when the app can show it, otherwise a terminal. */
  opensIn?: "app" | "terminal";
  /** A scripted run in the system temp folder that edited no project: a test, not your work. */
  probe?: boolean;
  /** What it committed, newest first, with how Hangar knows. */
  changed?: { sha: string; subject: string; repo: string; repoId?: string; at: string; evidence: string }[];
  changedCount?: number;
  /** Helper agents it started (Claude); their edits and commits count as its own. */
  helpers?: number;
};
type Group = { id: string; name: string; source: string; nativeId?: string };
type Verdict = "done" | "left" | "elsewhere" | "unclear" | "working";
type Checkin = {
  verdict: Verdict; headline: string; reasons: string[]; asked: string; answer: string; commits: number; pushed: number; unpushed: string[]; leftovers: string[];
  later: { sha: string; subject: string; at: string; project: string; session: string | null; sessionTitle: string }[]; checkedAt: string;
  claude?: { state: "running" | "done" | "failed"; verdict?: Verdict; summary?: string; left?: string[]; where?: string; message?: string };
};
const VERDICT: Record<Verdict, string> = { done: "Done", left: "Work left", elsewhere: "Done elsewhere", unclear: "Unclear", working: "Working" };
/** The verdict that counts: Claude's, once it has read the session, else Hangar's own. */
const verdictOf = (s: LibrarySession): Verdict | null => !s.checkin ? null : (s.checkin.claude?.state === "done" && s.checkin.claude.verdict) || s.checkin.verdict;
/** The Clean up filters, in the order you would clear them. */
const SHOWS = [["done", "Done"], ["elsewhere", "Done elsewhere"], ["unclear", "Unclear"], ["left", "Work left"], ["unchecked", "Not checked"]] as const;
type Show = typeof SHOWS[number][0];
const showOf = (s: LibrarySession): Show | "working" => verdictOf(s) || "unchecked";
export type SessionLibraryData = { sessions: LibrarySession[]; groups: Group[]; idleDays: number; nativeAvailable: boolean; reviewCount: number; unreadReviewCount: number; claudeApp?: boolean; truncated: boolean; observedAt: string;
  /** Archived here and still open in the Claude app: a Claude session there archives them. */
  claudeQueue?: { key: string; appId: string | null; title: string }[];
  /** A background check-in run over many sessions. */
  checking?: { running: boolean; done: number; total: number; error: string | null } };
type Props = { machine: string; data: SessionLibraryData | null; error: string; onUpdate: (data: SessionLibraryData) => void; onContinue: (session: LibrarySession) => void; onOpen?: (session: LibrarySession) => void;
  onJob: (id: string) => void; handoffs: Map<string, string>;
  /** Opened from another page for one session ("claude:<id>"): the list shows it, chosen. `at` tells two asks apart. */
  focus?: { key: string; at: number } | null };
type Mode = "active" | "projects" | "review" | "groups" | "archived";
type Agent = "all" | "claude" | "codex";
const DAY = 86400000;
const agentOf = (s: LibrarySession) => s.provider === "codex" ? "codex" : "claude";
const appOf = (s: LibrarySession) => s.provider === "codex" ? "Codex" : "Claude";
/** Where Archive takes a session: the app that holds it, or Hangar for a session no app shows. */
const homeOf = (s: LibrarySession) => s.provider === "codex" && s.nativeKnown ? "Codex" : s.provider !== "codex" && s.appId ? "the Claude app" : "Hangar";
/** Clean-up groups by how long a session has sat untouched, oldest first. */
const AGES = [{ id: "90", name: "Over 3 months", min: 90 }, { id: "60", name: "2–3 months", min: 60 }, { id: "30", name: "1–2 months", min: 30 }, { id: "14", name: "2–4 weeks", min: 14 }, { id: "7", name: "1–2 weeks", min: 0 }];
const STATUS: Record<string, string> = { completed: "Done", blocked: "Waiting on you", review_ready: "Ready for your review" };
/** Sessions to look at before any clean-up: a reply you have not opened, or a turn that stopped to ask you something. */
const held = (s: LibrarySession) => s.unread === true || s.status?.category === "blocked";
/** Never in a bulk archive: unread or waiting on you, pinned, a running job, or working now. */
const bulkable = (list: LibrarySession[]) => list.filter(s => !held(s) && !s.protected && !s.pinned && !s.working && !s.archived);
type Section = { id: string; name: string; rows: LibrarySession[]; all: LibrarySession[]; bulk?: boolean };
function cleanupSections(list: LibrarySession[], expanded: string[]): Section[] {
  const out: Section[] = [];
  const add = (id: string, name: string, all: LibrarySession[], bulk: boolean) => {
    if (all.length) out.push({ id, name, all, bulk, rows: expanded.includes(id) ? all : all.slice(0, 5) });
  };
  const rest = list.filter(s => !held(s)).sort((a, b) => (b.idleDays || 0) - (a.idleDays || 0));
  AGES.forEach((age, i) => add(age.id, age.name, rest.filter(s => (s.idleDays || 0) >= age.min && (i === 0 || (s.idleDays || 0) < AGES[i - 1].min)), true));
  // Last, and never in an Archive all: open these one by one when there is time.
  add("held", "Unread or waiting on you · open before archiving", list.filter(held).sort((a, b) => (b.idleDays || 0) - (a.idleDays || 0)), false);
  return out;
}
const lastSeen = (s: LibrarySession) => Date.parse(s.activityAt || s.updatedAt) || 0;
const ago = (t: number) => { const d = Math.floor((Date.now() - t) / DAY); return !t ? "unknown" : d <= 0 ? "today" : d === 1 ? "yesterday" : `${d}d ago`; };
/** Each project with its Claude and Codex sessions, most recently active first: where the two agents' work meets. */
function projectLanes(rows: LibrarySession[]) {
  const map = new Map<string, { id: string; name: string; sessions: LibrarySession[]; claude: number; codex: number; last: number }>();
  for (const s of rows) if (!s.archived) for (const p of s.projects) {
    const lane = map.get(p.id) || { id: p.id, name: p.name, sessions: [], claude: 0, codex: 0, last: 0 };
    lane.sessions.push(s); lane[agentOf(s)]++; lane.last = Math.max(lane.last, lastSeen(s));
    map.set(p.id, lane);
  }
  return [...map.values()].sort((a, b) => b.last - a.last);
}

async function request<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { method: body ? "POST" : "GET", cache: "no-store", signal,
    headers: body ? { "Content-Type": "application/json", "X-Hangar": "1" } : undefined,
    body: body ? JSON.stringify(body) : undefined });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Session library unavailable.");
  return result;
}

export default function SessionLibrary({ machine, data, error: loadError, focus, onUpdate, onContinue, onOpen, onJob, handoffs }: Props) {
  const [mode, setMode] = useState<Mode>("active");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<{ key: string; purpose: "archive" | "group" } | null>(null);
  const [chosenGroup, setChosenGroup] = useState("");
  const [limit, setLimit] = useState(40);
  const [selectedKey, setSelectedKey] = useState("");
  const [agent, setAgent] = useState<Agent>("all");
  const [project, setProject] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [reviewedOnly, setReviewedOnly] = useState(false);
  const [limitedOnly, setLimitedOnly] = useState(() => typeof window !== "undefined" && window.location.hash === "#sessions" && new URLSearchParams(window.location.search).get("claudeLimits") === "1");
  /** Each session's latest code review, so the list shows which sessions the other agent has checked. */
  const [latestReview, setLatestReview] = useState<Map<string, Review>>(new Map());
  const [showProbes, setShowProbes] = useState(false);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [bulk, setBulk] = useState<{ name: string; rows: LibrarySession[] } | null>(null);
  const dialog = useRef<HTMLElement>(null);
  const detail = useRef<HTMLElement>(null);
  const [inbox, setInbox] = useState<HTMLDivElement | null>(null);
  const updateRef = useRef(onUpdate); updateRef.current = onUpdate;
  const busyRef = useRef(false);
  const endpoint = `/api/world/${machine}/proxy/sessions/library`;
  const everything = data?.sessions || [];
  const probes = everything.filter(s => s.probe).length;
  const rows = useMemo(() => showProbes ? everything : everything.filter(s => !s.probe), [everything, showProbes]);
  const targetRow = rows.find(s => s.key === target?.key);

  // On a wide screen the list and the open session each scroll on their own and reach the window's bottom edge. The
  // space for them (.sl-inbox) is as tall as the window with only the app bar and the find row above it, so the page can
  // scroll exactly far enough to put them there, and the first scroll inside either one takes it there: the tabs and
  // counts give way to the sessions. Before that the two end at the window's bottom edge (--sl-cut is what is held back).
  useEffect(() => {
    if (!inbox) return;
    const wide = window.matchMedia("(min-width: 1001px)"), calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const page = document.scrollingElement || document.documentElement;
    const main = inbox.closest("main"), frame = inbox.parentElement;
    const GAP = 12, LEAST = 300;
    let moving = false, filled = false, timer = 0, touched = 0;
    const room = () => page.scrollHeight - page.clientHeight - page.scrollTop;
    /** Hold back what would hang below the window, so the list and the session end at its bottom edge. */
    const trim = () => {
      if (!wide.matches || moving) return;
      const over = inbox.getBoundingClientRect().top + inbox.offsetHeight + GAP - page.clientHeight;
      inbox.style.setProperty("--sl-cut", `${Math.max(0, Math.min(Math.round(over), inbox.offsetHeight - LEAST))}px`);
      filled = page.scrollTop > 0 && room() <= 1;
    };
    const fit = () => {
      if (!wide.matches) { inbox.style.removeProperty("height"); inbox.style.removeProperty("--sl-cut"); return; }
      // The app bar that stays at the window's top (the page holds a second, empty one).
      const top = Math.max(0, ...[...document.querySelectorAll<HTMLElement>(".console-header")]
        .filter(bar => getComputedStyle(bar).position === "sticky").map(bar => bar.offsetHeight));
      frame?.style.setProperty("--sl-bar", `${top}px`);
      // What stays above the two once the page has scrolled: the app bar and the find row, which sticks under it.
      const find = frame?.querySelector<HTMLElement>(":scope > .sl-list-heading");
      const kept = top + (find ? find.offsetHeight : 0) + parseFloat(getComputedStyle(inbox).marginTop);
      // What follows them down to the page's end, measured from the layout.
      const below = main ? main.getBoundingClientRect().bottom - inbox.getBoundingClientRect().bottom : 0;
      // One pixel spare: layout sizes are fractional and the page's height rounds up.
      const height = Math.max(LEAST, Math.floor(page.clientHeight - kept - below) - 1);
      if (Math.abs(inbox.offsetHeight - height) > 1) inbox.style.height = `${height}px`;
      // The sessions filled the window and something above them changed size (a notice, another view): keep them there.
      if (filled && !moving && room() > 1) window.scrollTo(0, page.scrollHeight);
      trim();
    };
    const settle = () => { window.clearTimeout(timer); moving = false; trim(); };
    /** Take the page to its end (the sessions fill the window) or back to its start (everything above them shows). */
    const send = (down: boolean) => {
      if (down) inbox.style.setProperty("--sl-cut", "0px");
      moving = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 700);
      window.scrollTo({ top: down ? page.scrollHeight : 0, behavior: calm.matches ? "auto" : "smooth" });
    };
    const wheel = (e: WheelEvent) => {
      if (!wide.matches || e.ctrlKey || e.shiftKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (e.deltaY > 0) {
        if (room() <= 1) return; // The sessions already fill the window: whatever is under the pointer scrolls.
        e.preventDefault();
        if (!moving) send(true);
      } else if (page.scrollTop > 0) {
        for (let el = e.target as Element | null; el && el !== frame; el = el.parentElement) if (el.scrollTop > 0) return;
        e.preventDefault();
        if (!moving) send(false);
      }
    };
    // Scrolling the list by keyboard, by its scrollbar or by touch gets the same room as the wheel does.
    const touch = () => { touched = Date.now(); };
    const follow = (e: Event) => {
      const pane = e.target as HTMLElement;
      if (wide.matches && !moving && Date.now() - touched < 1500 && pane.parentElement === inbox && pane.scrollTop > 0 && room() > 1) send(true);
    };
    fit();
    // The body keeps its size when what sits above the list shrinks (switching views), so the section is watched too.
    const watch = new ResizeObserver(fit);
    for (const el of [document.body, main, inbox.closest(".sl-library")]) if (el) watch.observe(el);
    wide.addEventListener("change", fit);
    window.addEventListener("resize", fit);
    window.addEventListener("scroll", trim, { passive: true });
    window.addEventListener("scrollend", settle);
    inbox.addEventListener("wheel", wheel, { passive: false });
    inbox.addEventListener("scroll", follow, true);
    inbox.addEventListener("pointerdown", touch);
    inbox.addEventListener("keydown", touch);
    inbox.addEventListener("touchmove", touch, { passive: true });
    return () => {
      watch.disconnect(); window.clearTimeout(timer);
      wide.removeEventListener("change", fit);
      window.removeEventListener("resize", fit);
      window.removeEventListener("scroll", trim);
      window.removeEventListener("scrollend", settle);
      inbox.removeEventListener("wheel", wheel);
      inbox.removeEventListener("scroll", follow, true);
      inbox.removeEventListener("pointerdown", touch);
      inbox.removeEventListener("keydown", touch);
      inbox.removeEventListener("touchmove", touch);
    };
  }, [inbox]);

  useEffect(() => {
    const controller = new AbortController();
    let inflight = false;
    const refresh = async () => {
      if (inflight || busyRef.current || document.hidden) return;
      inflight = true;
      try { const result = await request<SessionLibraryData>(endpoint, undefined, controller.signal); if (!controller.signal.aborted) { updateRef.current(result); setError(""); } }
      catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
      finally { inflight = false; }
    };
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [endpoint]);

  const reading = everything.some(s => s.checkin?.claude?.state === "running") || !!data?.checking?.running;
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(() => { request<SessionLibraryData>(endpoint).then(next => updateRef.current(next)).catch(() => {}); }, 4000);
    return () => clearInterval(timer);
  }, [reading, endpoint]);

  useEffect(() => {
    let live = true;
    fetch(`/api/world/${machine}/proxy/reviews`, { cache: "no-store" }).then(r => r.ok ? r.json() : null).then((data: { reviews: Review[] } | null) => {
      if (!live || !data) return;
      const latest = new Map<string, Review>();
      for (const r of data.reviews) if (!latest.has(r.session)) latest.set(r.session, r);  // newest first
      setLatestReview(latest);
    }).catch(() => { /* the list still works without review badges */ });
    return () => { live = false; };
  }, [machine]);
  const onReviews = (key: string, list: Review[]) => setLatestReview(map => {
    if (map.get(key) === list[0] || (!list[0] && !map.has(key))) return map;
    const next = new Map(map);
    if (list[0]) next.set(key, list[0]); else next.delete(key);
    return next;
  });

  useEffect(() => {
    if (!target && !bulk) return;
    const previous = document.activeElement as HTMLElement | null;
    const el = dialog.current;
    const controls = () => [...el?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),a[href]') || []];
    controls()[0]?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busyRef.current) { setTarget(null); setBulk(null); }
      if (event.key === "Tab") {
        const list = controls(), first = list[0], last = list.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    el?.addEventListener("keydown", key);
    return () => { el?.removeEventListener("keydown", key); previous?.focus(); };
  }, [target, bulk]);

  async function act(body: Record<string, unknown>, message: string | ((result: Record<string, number>) => string), url = endpoint) {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const result = await request<Record<string, number>>(url, body);
      const next = await request<SessionLibraryData>(endpoint);
      onUpdate(next); setNotice(typeof message === "function" ? message(result) : message); return true;
    } catch (e) { setError((e as Error).message); return false; }
    finally { setBusy(false); busyRef.current = false; }
  }
  const checkUrl = `/api/world/${machine}/proxy/sessions/checkin`;
  // A few sessions are checked while you wait; more run in the background and land a batch at a time.
  const checkIn = (rows: LibrarySession[]) => rows.length > 12
    ? act({ keys: rows.map(s => s.key), background: true }, `Checking ${rows.length} sessions. Their verdicts appear as each batch lands.`, checkUrl)
    : act({ keys: rows.map(s => s.key) }, "Checked in. It shows what was asked, how it ended and what is left.", checkUrl);
  const checking = !!data?.checking?.running;
  const askClaude = (row: LibrarySession) => act({ ask: row.key }, "Claude is reading the conversation, read-only. Its verdict appears here in a minute or two.", checkUrl);
  const archived = (r: Record<string, number>) => [
    r.codexArchived && `${r.codexArchived} archived in Codex`,
    r.claudeQueued && `${r.claudeQueued} queued for the Claude app`,
    r.hangarOnly && `${r.hangarOnly} archived in Hangar, the only list ${r.hangarOnly === 1 ? "it is" : "they are"} in`,
    r.codexFailed && `Codex refused ${r.codexFailed}, which stay open`,
  ].filter(Boolean).join("; ") + ".";
  function chooseMode(next: Mode, group = "") { setMode(next); setFilter(group); setLimit(40); setLimitedOnly(false); }
  const lanes = useMemo(() => projectLanes(rows), [rows]);
  const laneOf = useMemo(() => new Map(lanes.map(l => [l.id, l])), [lanes]);
  const openProject = (id: string) => { setProject(id); setMode("active"); setFilter(""); setLimit(40); setSelectedKey(""); };
  const [shows, setShows] = useState<Show[]>([]);
  /** Brings one session's row into view, clearing whatever hides it. */
  const showSession = (row: LibrarySession) => {
    setMode(row.archived ? "archived" : "active"); setFilter(""); setQuery(""); setAgent("all"); setProject("");
    setUnreadOnly(false); setReviewedOnly(false); setLimitedOnly(false); setShows([]); if (row.probe) setShowProbes(true);
    setError(""); setSelectedKey(row.key); focused.current = row.key;
  };
  const pool = useMemo(() => {
    let list = rows.filter(s => mode === "archived" ? s.archived : !s.archived && (mode !== "review" || s.reviewDue));
    if (filter) list = list.filter(s => filter.startsWith("suggestion:") ? s.suggestion?.id === filter.slice(11) : s.group === filter);
    if (query.trim()) { const q = query.toLowerCase(); list = list.filter(s => [s.title, s.provider, s.model, ...s.projects.map(p => p.name)].join(" ").toLowerCase().includes(q)); }
    if (agent !== "all") list = list.filter(s => agentOf(s) === agent);
    if (project) list = [...list.filter(s => s.projects.some(p => p.id === project))].sort((a, b) => lastSeen(b) - lastSeen(a));
    if (unreadOnly) list = list.filter(s => s.unread === true);
    if (reviewedOnly) list = list.filter(s => latestReview.has(s.key));
    if (limitedOnly) list = list.filter(s => s.claudeLimit);
    return list;
  }, [rows, mode, filter, query, agent, project, unreadOnly, reviewedOnly, latestReview, limitedOnly]);
  const showing = mode === "review" && shows.length > 0;
  const visible = useMemo(() => showing ? pool.filter(s => shows.includes(showOf(s) as Show)) : pool, [pool, shows, showing]);
  const shownName = shows.map(id => SHOWS.find(([key]) => key === id)?.[1]).join(" + ");
  /** The one-click clean-up: what the check-in found finished, here or in later work, and safe to archive together. */
  const finished = useMemo(() => mode !== "review" ? [] : bulkable(pool.filter(s => { const v = showOf(s); return v === "done" || v === "elsewhere"; }))
    .sort((a, b) => (b.idleDays || 0) - (a.idleDays || 0)).slice(0, 500), [pool, mode]);
  /** Archived here and still open in the Claude app, which only a session inside it can change. */
  const queue = data?.claudeQueue || [];
  const handOff = (before = "") => act({ action: "applyInClaude" }, `${before}${before ? " " : ""}Claude is opening with the clean-up. Each session leaves this list once the app has archived it.`);
  /** Archive, then hand the Claude app's share to a Claude session, so one confirmation finishes the job. */
  async function archiveAll(list: LibrarySession[]) {
    let summary = "";
    const done = await act({ action: "archive", keys: list.map(s => s.key), activity: Object.fromEntries(list.map(s => [s.key, s.activityAt])) }, r => (summary = archived(r)));
    if (done && list.some(s => homeOf(s) === "the Claude app")) await handOff(summary);
    return done;
  }
  // Active work reads by topic; clean-up reads by age, oldest first; the archive stays one queue.
  const sections = useMemo<Section[]>(() => {
    if (mode === "review") return cleanupSections(visible, expanded);
    const shown = visible.slice(0, limit);
    if (mode !== "active" || filter || project) return [{ id: "all", name: "", rows: shown, all: shown }];
    const topics = new Map<string, Section>();
    for (const row of shown) {
      const id = row.group ? `group:${row.group}` : row.suggestion ? `suggestion:${row.suggestion.id}` : "other";
      const name = row.group ? data?.groups.find(g => g.id === row.group)?.name || "Group"
        : row.suggestion ? `${row.suggestion.name} · suggested` : "Other sessions";
      if (!topics.has(id)) { const list: LibrarySession[] = []; topics.set(id, { id, name, rows: list, all: list }); }
      topics.get(id)!.rows.push(row);
    }
    return [...topics.values()].sort((a, b) => Number(a.id === "other") - Number(b.id === "other"));
  }, [visible, limit, mode, filter, project, data, expanded]);
  const selected = visible.find(row => row.key === selectedKey) ?? sections[0]?.rows[0] ?? null;
  const pick = (key: string) => {
    setSelectedKey(key);
    requestAnimationFrame(() => { if (window.matchMedia("(max-width: 1000px)").matches) detail.current?.scrollIntoView({ block: "start", behavior: "smooth" }); });
  };
  // Asked for one session from another page: clear whatever hides it, choose it, then bring its row into view.
  const handled = useRef(0), focused = useRef("");
  useEffect(() => {
    if (!focus || !data || handled.current === focus.at) return;
    handled.current = focus.at;
    const row = data.sessions.find(s => s.key === focus.key);
    if (!row) { setNotice(""); setError("That task is not in the session list. Its conversation may have been deleted, or it ran outside Claude Code and Codex history."); return; }
    showSession(row);
  }, [focus, data]);
  useEffect(() => {
    const key = focused.current;
    if (!key) return;
    const at = visible.findIndex(s => s.key === key);
    if (at < 0) return;
    if (at >= limit) { setLimit(at + 1); return; }
    focused.current = "";
    requestAnimationFrame(() => inbox?.querySelector(`[data-session="${CSS.escape(key)}"]`)?.scrollIntoView({ block: "center" }));
  }, [visible, limit, inbox]);
  const proposals = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number; strong: number }>();
    for (const row of rows) if (row.suggestion) {
      const s = row.suggestion;
      const group = map.get(s.id) || { id: s.id, name: s.name, count: 0, strong: 0 };
      group.count++; group.strong += Number(s.confidence === "strong"); map.set(s.id, group);
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [rows]);

  return <section className="sl-library" aria-label="Session organization">
    <div className="cw-section-title"><h2>Session history</h2>{machine === "local" && <a href="/mobile" className="sl-phone">Mobile view <ArrowRight size={14} /></a>}</div>
    <div className="sl-toolbar"><div className="cw-family-tabs" aria-label="Session view">{([['active', 'Active'], ['projects', 'By project'], ['review', 'Clean up'], ['groups', 'Groups & sections'], ['archived', 'Archived']] as const).map(([id, label]) => <button key={id} aria-pressed={mode === id} onClick={() => chooseMode(id)}>{label}{id === "review" && !!data?.reviewCount && <small>{data.reviewCount}</small>}</button>)}</div></div>
    {(loadError || error) && <p className="cw-error" role="alert">{error || loadError}</p>}
    {notice && <p className="sl-notice" role="status"><Check size={15} />{notice}</p>}
    {queue.length > 0 && <div className="sl-finish is-queue" role="status"><span><b>{queue.length} waiting to be archived in the Claude app</b><small>Hangar can’t change that app, so a Claude session archives them there. They leave this list as it does.</small></span><button className="sl-finish-go" disabled={busy} onClick={() => handOff()}>Have Claude archive them<ArrowRight size={15} aria-hidden="true" /></button></div>}
    {!data ? <HangarLoading label="Reading session history" steps={["Indexing Claude Code sessions", "Indexing Codex sessions", "Grouping them by project"]} shape="rows" /> : <>
      {!data.nativeAvailable && <p className="cw-muted">Codex section and read state are unavailable on this machine. Hangar groups still work.</p>}
      {data.truncated && <p className="cw-muted">This is a bounded index; older sessions may be outside this scan.</p>}
      {(mode === "active" || mode === "projects") && <Overview rows={rows} lanes={lanes} onProject={openProject} onSession={showSession} />}
      <div className={`sl-main ${mode === "groups" || mode === "projects" ? "is-scroll" : ""}`}>
      {mode === "groups" ? <>
        <div className="sl-group-heading"><div><h3>One set of groups. Both agents.</h3><p>Codex sections appear as they are. Claude joins the same structure through Hangar.</p></div><form onSubmit={async e => { e.preventDefault(); if (await act({ action: "createGroup", name }, "Hangar group created.")) setName(""); }}><label className="sr-only" htmlFor="sl-group-name">New group name</label><input id="sl-group-name" placeholder="New group name" value={name} maxLength={80} onChange={e => setName(e.target.value)} required /><button disabled={busy || !name.trim()}>Create group</button></form></div>
        <div className="sl-groups">{data.groups.map(group => {
          const members = rows.filter(s => s.group === group.id && !s.archived);
          return <button className="sl-group" key={group.id} onClick={() => chooseMode("active", group.id)}><div className="sl-group-top"><Folder size={20} /><span>{group.source === "codex" ? "Codex section" : "Hangar group"}</span><b>{members.length}</b></div><h3>{group.name}</h3><div className="sl-group-members">{members.slice(0, 3).map(s => <span key={s.key}><i>{s.provider === "codex" ? "CX" : "CL"}</i><span>{s.title}</span>{s.unread && <b aria-label="Unread">●</b>}</span>)}{!members.length && <span className="cw-muted">Ready for sessions</span>}</div><footer>{members.filter(s => s.provider === "claude").length} Claude · {members.filter(s => s.provider === "codex").length} Codex <ArrowRight size={15} /></footer></button>;
        })}</div>
        <div className="sl-group-heading"><div><h3>Suggested connections</h3><p>Work topics are suggested from session titles on this machine. Ambiguous titles fall back to file or folder evidence. Review each reason before accepting.</p></div></div>
        <div className="sl-suggestions">{proposals.map(p => <button key={p.id} onClick={() => chooseMode("active", `suggestion:${p.id}`)}><Layers size={19} /><span><b>{p.name}</b><small>{p.count} sessions · {p.strong} with confirmed edits</small></span><span>Review <ArrowRight size={15} /></span></button>)}</div>{!proposals.length && <p className="cw-muted">No unassigned sessions have a clear project match.</p>}
      </> : mode === "projects" ? <ProjectLanes lanes={lanes} onOpen={openProject} /> : <>
        <div className="sl-list-heading"><label><span className="sr-only">Find a session</span><input type="search" placeholder="Find a session or project…" value={query} onChange={e => { setQuery(e.target.value); setLimit(40); }} /></label><div className="sl-seg" role="group" aria-label="Agent">{([["all", "All"], ["claude", "Claude"], ["codex", "Codex"]] as const).map(([id, label]) => <button key={id} aria-pressed={agent === id} onClick={() => { setAgent(id); setLimit(40); }}>{id !== "all" && <i className={`sl-swatch is-${id}`} aria-hidden="true" />}{label}</button>)}</div>
          <button className="sl-toggle" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(v => !v)}>Unread</button>
          {mode === "active" && (limitedOnly || rows.some(s => s.claudeLimit && !s.archived)) &&
            <button className="sl-toggle" aria-pressed={limitedOnly} onClick={() => { setLimitedOnly(v => !v); setAgent("all"); setLimit(40); }}>Claude limits <small>{rows.filter(s => s.claudeLimit && !s.archived).length}</small></button>}
          {(latestReview.size > 0 || reviewedOnly) && <button className="sl-toggle" aria-pressed={reviewedOnly} title="Sessions whose work the other agent has reviewed" onClick={() => { setReviewedOnly(v => !v); setLimit(40); }}>Reviewed <small>{latestReview.size}</small></button>}
          {project && <button className="sl-chip" onClick={() => setProject("")} title="Show every project"><ProjectBadge id={project} name={laneOf.get(project)?.name || project} size="xs" /><X size={13} /></button>}
          <span>{visible.length} sessions</span>{probes > 0 && <button className="sl-toggle" aria-pressed={showProbes} title="Scripted runs in a temp folder that edited no project" onClick={() => setShowProbes(v => !v)}>{showProbes ? "Hide" : "Show"} {probes} test {probes === 1 ? "run" : "runs"}</button>}{filter && <button onClick={() => setFilter("")}>Clear group filter <X size={14} /></button>}</div>
        {data.checking?.running ? <div className="sl-progress" role="status"><span>Checking sessions… {data.checking.done} of {data.checking.total}</span><i style={{ width: `${Math.round(data.checking.done / Math.max(1, data.checking.total) * 100)}%` }} /></div>
          : data.checking?.error ? <p className="cw-error" role="alert">The check-in run stopped: {data.checking.error}</p> : null}
        {mode === "review" && !checking && visible.some(s => !s.checkin) && <button className="sl-check-every" disabled={busy} onClick={() => checkIn(visible.filter(s => !s.checkin).slice(0, 600))}><ClipboardCheck size={15} aria-hidden="true" />Check in on all {visible.filter(s => !s.checkin).length}<small>Hangar reads each one’s ask, its ending and the project, in seconds</small></button>}
        {mode === "review" && finished.length > 0 && <div className="sl-finish"><span><b>{finished.length} finished {finished.length === 1 ? "session" : "sessions"}</b><small>The check-in found them done, here or in later work. None is unread or waiting on you.</small></span><button className="sl-finish-go" disabled={busy} onClick={() => setBulk({ name: "Finished", rows: finished })}><Archive size={15} aria-hidden="true" />Archive {finished.length} finished</button></div>}
        {mode === "review" && pool.some(s => s.checkin) && <div className="sl-shows" role="group" aria-label="Show sessions the check-in found">
          <button aria-pressed={!showing} onClick={() => setShows([])}>All <small>{pool.length}</small></button>
          {SHOWS.map(([id, label]) => { const n = pool.filter(s => showOf(s) === id).length; return n > 0 && <button key={id} className={`is-${id}`} aria-pressed={shows.includes(id)} onClick={() => setShows(list => list.includes(id) ? list.filter(x => x !== id) : [...list, id])}><i aria-hidden="true" />{label} <small>{n}</small></button>; })}
          {showing && bulkable(visible).length > 0 && <button className="sl-shows-archive" disabled={busy} title="Every session these filters show, in every age group, except unread ones and ones waiting on you" onClick={() => setBulk({ name: shownName, rows: bulkable(visible).sort((a, b) => (b.idleDays || 0) - (a.idleDays || 0)) })}><Archive size={14} aria-hidden="true" />Archive all {bulkable(visible).length} {shownName.toLowerCase()}</button>}
        </div>}
        {mode === "review" && <p className="sl-help">Sessions untouched for {data.idleDays}+ days, oldest first. Pick what the check-in found to see only those, then archive them all, a whole age group, or one at a time. Unread sessions and ones waiting on you are listed last and never archived in bulk; pinned sessions and projects with a running job are left alone.</p>}
        {!!visible.length && <div className="sl-inbox" ref={setInbox}>
          <div className="sl-list" aria-label="Sessions">
            {sections.map(section => <div className="sl-section" key={section.id}>
              {section.name && <h4><span>{section.name}</span><small>{section.all.length}</small>{section.bulk && (() => {
                const checked = section.all.filter(s => s.checkin).length, these = bulkable(section.all);
                return <>{checked < section.all.length && <button className="sl-bulk is-quiet" disabled={busy || checking} title="Hangar checks each one: what was asked, how it ended, and whether anything is left" onClick={() => checkIn(section.all)}><ClipboardCheck size={12} aria-hidden="true" />Check all</button>}
                  {these.length > 0 && <button className="sl-bulk" disabled={busy} title={`Archive the ${these.length} ${showing ? shownName.toLowerCase() + " " : ""}sessions shown in this group`} onClick={() => setBulk({ name: showing ? `${section.name} · ${shownName}` : section.name, rows: these })}><Archive size={12} aria-hidden="true" />Archive all {these.length}</button>}</>;
              })()}</h4>}
              {section.rows.map(row => <div className="sl-row-line" key={row.key}><button type="button" data-session={row.key} aria-pressed={selected?.key === row.key} className={`sl-row ${row.unread ? "sl-unread" : ""}`} onClick={() => pick(row.key)}>
                <span className={`cw-session-provider is-${agentOf(row)}`}><AgentMark agent={agentOf(row)} /></span>
                <span className="sl-row-text"><b>{row.title}</b>{row.status?.detail ? <em className={`sl-changed sl-row-status is-${row.status.category}`} title={STATUS[row.status.category] || "Last turn"}><span className="sl-status-dot" aria-hidden="true" />{row.status.detail}</em> : !!row.changed?.length && <em className="sl-changed"><GitCommitHorizontal size={12} aria-hidden="true" />{row.changed[0].subject}{(row.changedCount || 0) > 1 && <i>+{(row.changedCount || 0) - 1}</i>}</em>}<small className="sl-row-meta"><ProjectList projects={row.projects} />{[row.idleDays === null ? "" : row.idleDays === 0 ? "today" : `${row.idleDays}d idle`, row.archived ? "archived" : ""].filter(Boolean).map(part => <span key={part}>{part}</span>)}</small></span>
                {(() => { const r = latestReview.get(row.key); return r && <span className={`sl-review is-${r.state === "done" ? r.verdict : r.state}`} title={`${NAME[r.reviewer]} reviewed this session’s work: ${reviewLabel(r)}`}><AgentMark agent={r.reviewer} />{reviewLabel(r)}</span>; })()}
                {row.working ? <span className="sl-flag is-live">Working</span> : row.claudeLimit ? <span className="sl-flag is-wait">{handoffs.has(row.limitOrigin || "") ? "Sent to Codex" : "Limit reached"}</span> : row.checkin && verdictOf(row) !== "working" ? <span className={`sl-verdict is-${verdictOf(row)}`} title={row.checkin.headline}>{VERDICT[verdictOf(row)!]}</span> : row.status?.category === "blocked" && <span className="sl-flag is-wait">Needs you</span>}
                {row.unread === true && <i className="sl-dot" aria-label={`Unread in ${appOf(row)}`} />}
                {row.pinned && <Pin size={13} aria-label="Pinned in Codex" />}
              </button>{mode === "review" && !row.archived && <button type="button" className="sl-row-archive" disabled={busy || row.protected || row.pinned} title={`Archive in ${homeOf(row)}`} aria-label={`Archive “${row.title}” in ${homeOf(row)}`} onClick={() => act({ action: "archive", keys: [row.key], activityAt: row.activityAt }, archived)}><Archive size={14} aria-hidden="true" /></button>}</div>)}
              {section.all.length > section.rows.length && <button className="sl-more sl-more-inline" onClick={() => setExpanded(list => [...list, section.id])}>Show all {section.all.length}</button>}
            </div>)}
            {mode !== "review" && visible.length > limit && <button className="sl-more" onClick={() => setLimit(n => n + 40)}>Show 40 more sessions</button>}
          </div>
          {selected && <article ref={detail} className={`sl-detail sl-session ${selected.unread ? "sl-unread" : ""}`} aria-label={`Session: ${selected.title}`}>
            <div className="sl-session-body"><div className="sl-session-title"><h3>{selected.title}</h3>{selected.pinned && <Pin size={14} aria-label="Pinned in Codex" />}</div>
            <div className="sl-tags">{selected.working && <span className="is-live">Working now</span>}{selected.unread === true && <span className="is-unread">{selected.provider === "codex" ? "Unread in Codex" : "New reply you haven’t opened"}</span>}{selected.unread === false && <span>Read</span>}{selected.reviewed && <span>Kept after archive check</span>}<span>{selected.idleDays === null ? "Activity unknown" : selected.idleDays === 0 ? "Active today" : `${selected.idleDays}d idle`}</span>{selected.group && <span>{data.groups.find(g => g.id === selected.group)?.name}</span>}{selected.protected && <span>Active project · protected</span>}{selected.archived && <span>{selected.archivePending ? "Waiting to be archived in the Claude app" : `Archived in ${selected.archiveScope === "codex" ? "Codex" : selected.archiveScope === "claude" ? "the Claude app" : "Hangar"}`}</span>}</div>
            {selected.claudeLimit && !selected.archived && <ClaudeHandoff key={selected.limitOrigin || selected.key} machine={machine} source={{ session: selected.id }}
              blocked={busy || selected.protected || !!selected.working} continued={handoffs.get(selected.limitOrigin || "")} onJob={onJob} />}
            {selected.status && (selected.status.detail || selected.status.needsAction) && <div className={`sl-status is-${selected.status.category}`} aria-label="Where the session stands">
              <span className="sl-status-label"><span className="sl-status-dot" aria-hidden="true" />{STATUS[selected.status.category] || "Last turn"}</span>
              {selected.status.detail && <p>{selected.status.detail}</p>}
              {selected.status.needsAction && selected.status.needsAction !== selected.status.detail && <p className="sl-needs"><b>Needs you:</b> {selected.status.needsAction}</p>}
            </div>}
            <div className="sl-session-actions">{selected.archived ? selected.archiveScope === "claude" && !selected.archivePending ? <p className="sl-actions-help">Archived in the Claude app. Restore it there; Hangar follows.</p> : <>
              <button disabled={busy || selected.protected} onClick={() => act({ action: "restore", keys: [selected.key] }, "Restored. It won’t be suggested for clean-up for seven days.")}>{selected.archivePending ? "Keep it open" : selected.archiveScope === "codex" ? "Restore in Codex" : "Restore"}</button>
              {selected.archivePending && <p className="sl-actions-help">Hangar can’t change the Claude app, so a Claude session archives it there. Ask any Claude session to apply Hangar’s clean-up.</p>}
            </> : <>
              {onOpen && <button className="sl-open" disabled={busy} title={selected.opensIn === "app" ? `Opens in the ${selected.provider === "codex" ? "Codex" : "Claude"} app` : `The ${selected.provider === "codex" ? "Codex" : "Claude"} app does not have this conversation (it was started outside the app), so it resumes in a terminal`} onClick={() => onOpen(selected)}>{selected.opensIn === "app" ? `Open in ${selected.provider === "codex" ? "Codex" : "Claude"}` : "Resume in a terminal"} <ArrowRight size={14} /></button>}
              <button className="sl-action" disabled={busy} title="Was it finished, is something left, or did later work finish it?" onClick={() => checkIn([selected])}><ClipboardCheck size={14} aria-hidden="true" />{selected.checkin ? "Check again" : "Check in"}</button>
              <button className="sl-action" disabled={busy || !selected.canResume || !selected.projects.length} title="Hangar sends this conversation a new instruction and runs it in the background, with its history" onClick={async () => { if (await act({ action: "opened", keys: [selected.key] }, "Session opened in Hangar.")) onContinue(selected); }}><Play size={14} aria-hidden="true" />Give it a task</button>
              <button className="sl-action" disabled={busy} title="Hangar groups sort Claude and Codex sessions together" onClick={() => { setChosenGroup(selected.group || ""); setTarget({ key: selected.key, purpose: "group" }); }}><FolderInput size={14} aria-hidden="true" />Move to group</button>
              {selected.reviewDue && <button className="sl-action" disabled={busy} title="Leaves it out of Clean up for seven days" onClick={() => act({ action: "snooze", keys: [selected.key] }, "Kept. It won’t be suggested for clean-up for seven days.")}><Bookmark size={14} aria-hidden="true" />Keep it</button>}
              <button className="sl-action is-archive" disabled={busy || selected.protected || selected.pinned} title={`Archive in ${homeOf(selected)}`} onClick={() => setTarget({ key: selected.key, purpose: "archive" })}><Archive size={14} aria-hidden="true" />Archive</button>
            </>}</div>
            {selected.checkin && <CheckinCard key={`checkin-${selected.key}`} checkin={selected.checkin} busy={busy} rows={rows} onPick={key => pick(key)} onAsk={() => askClaude(selected)} onArchive={() => setTarget({ key: selected.key, purpose: "archive" })} onOpen={onOpen ? () => onOpen(selected) : undefined} archivable={!selected.archived && !selected.protected && !selected.pinned} />}
            <EditedFiles key={`files-${selected.key}`} session={selected} />
            {!!selected.changed?.length && <div className="sl-commits" aria-label="What this session committed"><h4>What it changed<small>{selected.changedCount} {selected.changedCount === 1 ? "commit" : "commits"}</small></h4><ol>{selected.changed.map(c => <li key={`${c.repo}-${c.sha}`}><GitCommitHorizontal size={14} aria-hidden="true" /><span><b>{c.subject}</b><small>{c.repo} · {new Date(c.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })} {new Date(c.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} · <code>{c.sha}</code></small></span></li>)}</ol>{(selected.changedCount || 0) > selected.changed.length && <small>{(selected.changedCount || 0) - selected.changed.length} more in the last 30 days</small>}</div>}
            <SessionReviews key={selected.key} machine={machine} session={selected} onReviews={onReviews} />
            {selected.projects.length > 0 && <div className="sl-connect" aria-label="This session's projects">{selected.projects.map(p => { const lane = laneOf.get(p.id); return <button key={p.id} onClick={() => openProject(p.id)} aria-pressed={project === p.id} title={`Every session in ${p.name}`}>
              <ProjectBadge id={p.id} name={p.name} detail /><span className="sl-count"><i className="sl-swatch is-claude" aria-hidden="true" />{lane?.claude || 0}<small>Claude</small></span><span className="sl-count"><i className="sl-swatch is-codex" aria-hidden="true" />{lane?.codex || 0}<small>Codex</small></span><ArrowRight size={13} /></button>; })}</div>}
            <details><summary>Session ID</summary><code>{selected.id}</code></details>
            {selected.suggestion && <div className="sl-inline-suggestion"><span><b>Belongs with {selected.suggestion.name}?</b><small>{selected.suggestion.reason}{selected.suggestion.confidence === "tentative" ? " · a guess" : ""}</small></span><button disabled={busy} title="Files it under that group in Hangar. Claude and Codex are not changed." onClick={() => act({ action: "acceptSuggestion", keys: [selected.key] }, `Filed under ${selected.suggestion?.name} in Hangar.`)}>File under {selected.suggestion.name} <Check size={14} /></button></div>}
          </div>
          </article>}
        </div>}
        {!visible.length && <div className="sl-empty"><Check size={24} /><h3>{mode === "review" ? "Nothing to clean up." : "No sessions in this view."}</h3></div>}
      </>}
      </div>
    </>}
    {bulk && (() => {
      const n = bulk.rows.length, codex = bulk.rows.filter(s => s.provider === "codex").length;
      const home = (where: string) => bulk.rows.filter(s => homeOf(s) === where).length;
      const inCodex = home("Codex"), inApp = home("the Claude app"), inHangar = home("Hangar");
      return <div className="cw-dialog-backdrop"><section ref={dialog} className="cw-dialog sl-dialog" role="dialog" aria-modal="true" aria-labelledby="sl-dialog-title"><button className="cw-dialog-close" aria-label="Close" disabled={busy} onClick={() => setBulk(null)}><X size={20} /></button>
        <span className="cw-eyebrow">Clean up · {bulk.name}</span><h2 id="sl-dialog-title">Archive {n} {n === 1 ? "session" : "sessions"}?</h2>
        <div className="sl-bulk-split"><span><i className="sl-swatch is-claude" aria-hidden="true" />{n - codex} Claude</span><span><i className="sl-swatch is-codex" aria-hidden="true" />{codex} Codex</span></div>
        <ul className="sl-bulk-list">{bulk.rows.slice(0, 6).map(s => <li key={s.key}><span>{s.title}</span><small>{s.idleDays}d</small></li>)}{n > 6 && <li className="is-more">and {n - 6} more</li>}</ul>
        <ul className="sl-bulk-where">
          {inCodex > 0 && <li><b>{inCodex}</b> archived in Codex right away</li>}
          {inApp > 0 && <li><b>{inApp}</b> archived in the Claude app by a Claude session. Hangar can’t change that app, so it queues them and opens Claude with the instruction to archive them.</li>}
          {inHangar > 0 && <li><b>{inHangar}</b> started outside both apps, so Hangar is the only list they are in</li>}
        </ul>
        <div className="sl-dialog-actions"><button className="cw-primary" disabled={busy} onClick={async () => {
          if (await archiveAll(bulk.rows)) setBulk(null);
        }}>Archive {n} <Archive size={16} /></button><button disabled={busy} onClick={() => setBulk(null)}>Cancel</button></div>
        <p className="sl-help">Unread sessions and ones waiting on you are not in this list. Each stays restorable in its app.</p>
        {error && <p className="cw-error" role="alert">{error}</p>}</section></div>;
    })()}
    {target && targetRow && <div className="cw-dialog-backdrop"><section ref={dialog} className="cw-dialog sl-dialog" role="dialog" aria-modal="true" aria-labelledby="sl-dialog-title"><button className="cw-dialog-close" aria-label="Close session review" disabled={busy} onClick={() => setTarget(null)}><X size={20} /></button><span className="cw-eyebrow">{targetRow.provider} · {targetRow.idleDays ?? "?"} DAYS IDLE</span><h2 id="sl-dialog-title">{target.purpose === "archive" ? "Keep it, or clear the space?" : "Give this work a home."}</h2><h3>{targetRow.title}</h3>
      {target.purpose === "archive" ? <>
        <p className="sl-help">{targetRow.unread === true ? `${appOf(targetRow)} shows a reply you haven’t opened. Look at it before deciding.` : targetRow.status?.category === "blocked" ? "Its last turn stopped to ask you something. Look at it before deciding." : targetRow.unread === null ? "Hangar can’t tell whether you have read its last reply." : `You have read its last reply in ${appOf(targetRow)}.`} Archiving keeps the whole conversation, and you can restore it.</p>
        {machine === "local" && targetRow.provider === "codex" && targetRow.nativeKnown && <a className="sl-native-link" href={`codex://threads/${encodeURIComponent(targetRow.id)}`}>Read this session in Codex <ArrowRight size={15} /></a>}
        <div className="sl-dialog-actions"><button className="cw-primary" disabled={busy || targetRow.protected || targetRow.pinned} onClick={async () => { if (await act({ action: "archive", keys: [targetRow.key], activityAt: targetRow.activityAt }, archived)) setTarget(null); }}>Archive in {homeOf(targetRow)} <Archive size={16} /></button>
          <button disabled={busy} onClick={async () => { if (await act({ action: "reviewed", keys: [targetRow.key] }, "Kept. It won’t be suggested for clean-up again until it goes idle.")) setTarget(null); }}>Keep it</button>
        </div><p className="sl-help">{homeOf(targetRow) === "the Claude app" ? "Hangar can’t change the Claude app, so it queues this for a Claude session to archive there." : homeOf(targetRow) === "Hangar" ? "It was started outside both apps, so Hangar is the only list it is in." : "Codex archives it now; restore it from Codex or from Archived here."}</p>
      </> : <>
        <fieldset className="sl-group-picker"><legend>Hangar group</legend><label><input type="radio" name="session-group" value="" checked={!chosenGroup} onChange={() => setChosenGroup("")} />Ungrouped</label>{data?.groups.map(g => <label key={g.id}><input type="radio" name="session-group" value={g.id} checked={chosenGroup === g.id} onChange={() => setChosenGroup(g.id)} /><span>{g.name}<small>{g.source === "codex" ? "Codex section" : "Hangar group"}</small></span></label>)}</fieldset>
        <div className="sl-dialog-actions"><button className="cw-primary" disabled={busy} onClick={async () => { if (await act({ action: "assign", keys: [targetRow.key], group: chosenGroup || null }, "Group saved in Hangar.")) setTarget(null); }}>Save Hangar group</button>
          {targetRow.provider === "codex" && <button disabled={busy || !targetRow.nativeKnown || !data?.groups.some(g => g.id === chosenGroup && g.source === "codex")} onClick={async () => { if (await act({ action: "moveCodex", keys: [targetRow.key], group: chosenGroup }, "Codex confirmed the section move.")) setTarget(null); }}>Move in Codex too</button>}
        </div><p className="sl-help">Claude groups live in Hangar. Codex’s native section changes only when you choose “Move in Codex too”.</p>
      </>}{error && <p className="cw-error" role="alert">{error}</p>}</section></div>}
  </section>;
}

/** The two agents at a glance: how many sessions each has, how many projects both touched, and the last two weeks. */
function Overview({ rows, lanes, onProject, onSession }: {
  rows: LibrarySession[]; lanes: ReturnType<typeof projectLanes>; onProject: (id: string) => void; onSession: (row: LibrarySession) => void;
}) {
  const { open, leave } = useDetails();
  const live = rows.filter(s => !s.archived);
  const claude = live.filter(s => agentOf(s) === "claude").length, codex = live.length - claude;
  const both = lanes.filter(l => l.claude && l.codex).length;
  const today = new Date(); today.setHours(24, 0, 0, 0);
  const days = Array.from({ length: 14 }, () => ({ claude: 0, codex: 0 }));
  for (const s of live) { const d = Math.floor((today.getTime() - lastSeen(s)) / DAY); if (d >= 0 && d < 14) days[13 - d][agentOf(s)]++; }
  const peak = Math.max(1, ...days.map(d => d.claude + d.codex));
  type Lane = (typeof lanes)[number];
  const sessionRow = (s: LibrarySession): Row => ({ key: s.key, label: s.title, sub: [agentOf(s) === "claude" ? "Claude" : "Codex", ...s.projects.map(p => p.name)].join(", "), note: ago(lastSeen(s)), onOpen: () => leave(() => onSession(s)) });
  const newest = (list: LibrarySession[]) => [...list].sort((a, b) => lastSeen(b) - lastSeen(a)).map(sessionRow);
  const openLane = (l: Lane) => open({ kicker: "Project", title: l.name, value: l.sessions.length, sub: `sessions, last worked on ${ago(l.last)}`, body: <>
    <Facts facts={[{ label: "Claude", value: l.claude }, { label: "Codex", value: l.codex }]} />
    <Rows rows={[{ key: "page", label: `Show only ${l.name}`, sub: "Filters the list to this project", onOpen: () => leave(() => onProject(l.id)) }]} />
    <Section title="Sessions"><Rows rows={newest(l.sessions)} limit={20} /></Section>
  </> });
  const laneRows = (list: Lane[]): Row[] => [...list].sort((a, b) => b.sessions.length - a.sessions.length).map((l, _, all) => ({ key: l.id, label: l.name, sub: `${l.claude} Claude, ${l.codex} Codex`, value: l.sessions.length, note: ago(l.last), part: l.sessions.length / all[0].sessions.length, onOpen: () => openLane(l) }));
  const openSessions = (title: string, list: LibrarySession[], sub: string) => {
    const keys = new Set(list.map(s => s.key));
    const inLanes = lanes.map(l => { const own = l.sessions.filter(s => keys.has(s.key)); return { ...l, sessions: own, claude: own.filter(s => agentOf(s) === "claude").length, codex: own.filter(s => agentOf(s) === "codex").length }; }).filter(l => l.sessions.length);
    open({ kicker: "Sessions", title, value: list.length, sub, body: <>
      <Section title="By project"><Rows rows={laneRows(inLanes)} limit={8} empty="No project is linked." /></Section>
      <Section title="Newest"><Rows rows={newest(list)} limit={20} empty="No sessions." /></Section>
    </> });
  };
  const openDay = (i: number) => {
    const start = today.getTime() - (14 - i) * DAY;
    openSessions(new Date(start).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" }), live.filter(s => lastSeen(s) > start && lastSeen(s) <= start + DAY), "sessions last active that day");
  };
  return <div className="sl-overview">
    <div className="sl-stats">
      <button type="button" className="stat-open" onClick={() => openSessions("All sessions", live, "not archived")}><b>{live.length}</b>sessions</button>
      <button type="button" className="stat-open" onClick={() => openSessions("Claude", live.filter(s => agentOf(s) === "claude"), "sessions, not archived")}><i className="sl-swatch is-claude" aria-hidden="true" /><b>{claude}</b>Claude</button>
      <button type="button" className="stat-open" onClick={() => openSessions("Codex", live.filter(s => agentOf(s) === "codex"), "sessions, not archived")}><i className="sl-swatch is-codex" aria-hidden="true" /><b>{codex}</b>Codex</button>
      <button type="button" className="stat-open" onClick={() => open({ kicker: "Sessions", title: "Projects", value: lanes.length, sub: "with at least one session", body: <Rows rows={laneRows(lanes)} empty="No project is linked." /> })}><b>{lanes.length}</b>projects</button>
      <button type="button" className="stat-open" onClick={() => open({ kicker: "Sessions", title: "With both agents", value: both, sub: "projects that Claude and Codex both worked on", body: <Rows rows={laneRows(lanes.filter(l => l.claude && l.codex))} empty="No project has had both." /> })}><b>{both}</b>with both agents</button>
    </div>
    <div className="sl-days" role="group" aria-label="Sessions active over the last 14 days">
      {days.map((d, i) => <button type="button" key={i} disabled={!(d.claude + d.codex)} aria-label={`${13 - i} days ago: ${d.claude} Claude, ${d.codex} Codex, open details`} title={`${d.claude} Claude · ${d.codex} Codex`} onClick={() => openDay(i)}><i className="is-codex" style={{ height: `${d.codex / peak * 100}%` }} /><i className="is-claude" style={{ height: `${d.claude / peak * 100}%` }} /></button>)}
      <small>last 14 days</small>
    </div>
  </div>;
}

/** Every project as a lane: Claude and Codex counts, a 30-day track of when each agent worked on it, and the latest session. */
function ProjectLanes({ lanes, onOpen }: { lanes: ReturnType<typeof projectLanes>; onOpen: (project: string) => void }) {
  const [scope, setScope] = useState<"all" | "both" | "claude" | "codex">("all");
  const count = { all: lanes.length, both: lanes.filter(l => l.claude && l.codex).length, claude: lanes.filter(l => l.claude && !l.codex).length, codex: lanes.filter(l => l.codex && !l.claude).length };
  const shown = lanes.filter(l => scope === "all" || (scope === "both" ? l.claude && l.codex : scope === "claude" ? l.claude && !l.codex : l.codex && !l.claude));
  const now = Date.now(), span = 30 * DAY;
  return <>
    <div className="sl-seg sl-lane-scope" role="group" aria-label="Which projects">{([["all", "All projects"], ["both", "Both agents"], ["claude", "Claude only"], ["codex", "Codex only"]] as const).map(([id, label]) => <button key={id} aria-pressed={scope === id} onClick={() => setScope(id)}>{label}<small>{count[id]}</small></button>)}</div>
    <div className="sl-lanes">{shown.map(l => {
      const latest = [...l.sessions].sort((a, b) => lastSeen(b) - lastSeen(a))[0];
      return <button key={l.id} className="sl-lane" onClick={() => onOpen(l.id)} title={`Open ${l.name}'s sessions`}>
        <span className="sl-lane-head"><ProjectBadge id={l.id} name={l.name} size="md" detail />{l.claude > 0 && l.codex > 0 && <em>Both agents</em>}<small>{ago(l.last)}</small></span>
        <span className="sl-lane-split" aria-hidden="true"><i className="is-claude" style={{ flexGrow: l.claude }} /><i className="is-codex" style={{ flexGrow: l.codex }} /></span>
        <span className="sl-lane-counts"><span><i className="sl-swatch is-claude" aria-hidden="true" />{l.claude} Claude</span><span><i className="sl-swatch is-codex" aria-hidden="true" />{l.codex} Codex</span></span>
        <span className="sl-lane-track" aria-hidden="true">{l.sessions.map(s => { const age = now - lastSeen(s); return age <= span ? <i key={s.key} className={`is-${agentOf(s)}`} style={{ left: `${Math.max(0, 100 - age / span * 100)}%` }} /> : null; })}</span>
        <span className="sl-lane-scale" aria-hidden="true"><small>30 days ago</small><small>today</small></span>
        {latest && <span className="sl-lane-latest"><i className={`sl-swatch is-${agentOf(latest)}`} aria-hidden="true" />{latest.title}</span>}
      </button>;
    })}</div>
    {!shown.length && <p className="cw-muted">No projects in this view.</p>}
  </>;
}

/** What the check-in found: the verdict in one line, what was asked and how it ended, the evidence, and the next step. */
/** What the session edited: one line until you open it, then each project's files by folder, with the ones the
 * last check-in found still uncommitted marked. */
function EditedFiles({ session }: { session: LibrarySession }) {
  const [open, setOpen] = useState(false);
  const [whole, setWhole] = useState<string[]>([]);
  const projects = session.projects.filter(p => p.evidence !== "working-directory" && p.files.length);
  const files = new Map(projects.map(p => [p.id, [...new Set(p.files)].sort()]));
  const count = projects.reduce((n, p) => n + (files.get(p.id)?.length || 0), 0);
  if (!count) return <p>{session.summary}</p>;
  const left = new Set(session.checkin?.leftovers || []);
  const where = projects.length === 1 ? `in ${projects[0].name}` : `across ${projects.length} projects`;
  return <div className="sl-files">
    <button type="button" className="sl-files-toggle" aria-expanded={open} onClick={() => setOpen(v => !v)}>
      <FileText size={14} aria-hidden="true" />Edited {count} {count === 1 ? "file" : "files"} {where}{left.size > 0 && <small>{left.size} still uncommitted</small>}<ChevronDown size={14} className="sl-files-chevron" aria-hidden="true" />
    </button>
    {open && projects.map(p => {
      const all = files.get(p.id) || [], shown = whole.includes(p.id) ? all : all.slice(0, 40);
      const folders = new Map<string, string[]>();
      for (const f of shown) { const cut = f.lastIndexOf("/"); folders.set(f.slice(0, cut + 1), [...(folders.get(f.slice(0, cut + 1)) || []), f]); }
      return <section key={p.id} aria-label={`Files it edited in ${p.name}`}>
        <h5><ProjectBadge id={p.id} name={p.name} size="xs" /><small>{all.length} {all.length === 1 ? "file" : "files"}</small></h5>
        {[...folders].sort(([a], [b]) => Number(!!a) - Number(!!b)).map(([dir, names]) => <div className="sl-files-dir" key={dir}>
          {dir && <span><Folder size={12} aria-hidden="true" />{dir}</span>}
          <ul>{names.map(f => <li key={f} className={left.has(f) ? "is-left" : ""} title={f}>{f.slice(dir.length)}{left.has(f) && <em>uncommitted</em>}</li>)}</ul>
        </div>)}
        {all.length > shown.length && <button type="button" className="sl-more sl-more-inline" onClick={() => setWhole(list => [...list, p.id])}>Show all {all.length}</button>}
      </section>;
    })}
  </div>;
}

/** The session's last reply, rendered as the Markdown it is. Links show as text: they point into the session's own
 * folder, not anywhere the console can open. A long reply is folded to its start until you ask for the rest. */
function Reply({ text }: { text: string }) {
  const [whole, setWhole] = useState(false);
  const long = text.length > 480;
  return <>
    <div className={`sl-md${long && !whole ? " is-folded" : ""}`}><ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ children }) => <span className="sl-md-link">{children}</span>, img: () => null }}>{text}</ReactMarkdown></div>
    {long && <button type="button" className="sl-md-more" onClick={() => setWhole(v => !v)}>{whole ? "Show less" : "Show the whole reply"}</button>}
  </>;
}

function CheckinCard({ checkin: c, busy, rows, onPick, onAsk, onArchive, onOpen, archivable }: {
  checkin: Checkin; busy: boolean; rows: LibrarySession[]; onPick: (key: string) => void; onAsk: () => void; onArchive: () => void; onOpen?: () => void; archivable: boolean;
}) {
  const verdict = c.claude?.state === "done" && c.claude.verdict ? c.claude.verdict : c.verdict;
  // Later commits by the session that made them, latest session first; a commit no session claims stands alone.
  const later = new Map<string, { key: string | null; title: string; at: string; commits: Checkin["later"] }>();
  for (const l of c.later) {
    const id = l.session || `commit:${l.sha}`, group = later.get(id) || { key: l.session, title: l.sessionTitle, at: l.at, commits: [] };
    group.commits.push(l); group.at = l.at > group.at ? l.at : group.at; later.set(id, group);
  }
  const day = (at: string) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return <section className={`sl-checkin is-${verdict}`} aria-label="Check-in">
    <header><span className={`sl-verdict is-${verdict}`}>{VERDICT[verdict]}</span><b>{c.claude?.state === "done" && c.claude.summary ? c.claude.summary : c.headline}</b></header>
    <dl>
      {c.asked && <><dt>Asked</dt><dd>{c.asked}</dd></>}
      {c.answer && <><dt>Last reply</dt><dd><Reply text={c.answer} /></dd></>}
    </dl>
    {c.reasons.length > 0 && <ul className="sl-reasons">{c.reasons.map(r => <li key={r}>{r}</li>)}</ul>}
    {c.claude?.state === "done" && (c.claude.left?.length || c.claude.where) && <div className="sl-claude-says"><Sparkles size={13} aria-hidden="true" /><span>{c.claude.where && <>Finished in: {c.claude.where}. </>}{!!c.claude.left?.length && <>Left: {c.claude.left.join("; ")}</>}</span></div>}
    {c.leftovers.length > 0 && <details><summary>{c.leftovers.length} uncommitted {c.leftovers.length === 1 ? "file" : "files"}</summary><ul>{c.leftovers.map(f => <li key={f}><code>{f}</code></li>)}</ul></details>}
    {later.size > 0 && <div className="sl-later"><h5>Later work on its files</h5><ul>{[...later.values()].sort((a, b) => b.at.localeCompare(a.at)).map(g => {
      const agent = g.key?.startsWith("codex") ? "codex" : "claude", open = !!g.key && rows.some(r => r.key === g.key);
      const head = g.key ? <><span className={`cw-session-provider is-${agent}`}><AgentMark agent={agent} /></span><b>{g.title || "Untitled session"}</b><small>{agent === "codex" ? "Codex" : "Claude"} session · {day(g.at)}</small>{open && <ArrowRight size={13} aria-hidden="true" />}</>
        : <><GitCommitHorizontal size={14} aria-hidden="true" /><b>A commit no session claims</b><small>{day(g.at)}</small></>;
      return <li key={g.key || g.commits[0].sha}>
        {open ? <button type="button" title="Open that session" onClick={() => onPick(g.key!)}>{head}</button> : <span className="sl-later-head">{head}</span>}
        <ol>{g.commits.slice(-3).reverse().map(x => <li key={x.sha}><code>{x.sha}</code>{x.subject}<small>{x.project}</small></li>)}{g.commits.length > 3 && <li className="is-more">and {g.commits.length - 3} more</li>}</ol>
      </li>;
    })}</ul></div>}
    {c.claude?.state === "running" && <p className="sl-claude-reading"><Sparkles size={13} aria-hidden="true" />Claude is reading the conversation…</p>}
    {c.claude?.state === "failed" && <p className="sl-claude-reading is-failed">{c.claude.message || "Claude could not finish the check-in."}</p>}
    <footer>
      {(verdict === "done" || verdict === "elsewhere") && archivable && <button className="sl-action is-archive" disabled={busy} onClick={onArchive}><Archive size={14} aria-hidden="true" />Archive it</button>}
      {verdict === "left" && onOpen && <button className="sl-action" disabled={busy} onClick={onOpen}><ArrowRight size={14} aria-hidden="true" />Pick it up</button>}
      {c.claude?.state !== "running" && <button className="sl-action is-quiet" disabled={busy} title="A read-only Claude Code job reads the whole conversation and the project, then gives its own verdict" onClick={onAsk}><Sparkles size={14} aria-hidden="true" />{c.claude?.state === "done" ? "Ask Claude again" : "Ask Claude to check"}</button>}
    </footer>
  </section>;
}
