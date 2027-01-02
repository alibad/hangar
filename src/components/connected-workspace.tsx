"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import SidePane, { SIDE } from "./side-pane";
import MachinesConnect from "./machines-connect";
import ProjectInsights from "./project-insights";
import ProjectActivity from "./project-activity";
import ActivityBoard, { prefetchBoard, type BoardFocus } from "./activity-board";
import { JobDetail, JobsList, JobTop, jobRunning, type HangarJob } from "./hangar-jobs";
import AutopilotPanel from "./autopilot-panel";
import SessionPane, { SessionPaneTop, type SessionPick } from "./session-pane";
import type { BoardData } from "@/lib/project-activity";
import ProjectArchitecture from "./project-architecture";
import { mapPalette } from "@/lib/map-palette";
import ProjectReview from "./project-review";
import ProjectPriorityPicker from "./project-priority-picker";
import FocusProjects from "./focus-projects";
import { inScope } from "@/lib/explore";
import { notifyPriorityChange, savePriority, watchPriorityChanges } from "@/lib/project-priorities";
import ProjectCategory from "./project-category";
import { SearchPicker } from "./ui/search-picker";
import HangarLoading from "./hangar-loading";
import { SignInNotice } from "./agent-sign-in";
import { Activity, AppWindow, ArrowRight, Check, ChevronRight, Cpu, Flag, Globe2, Laptop, Layers as LayersIcon, Play, Plus, RefreshCw, Search, Server, Square, Star, TriangleAlert, Terminal, X, Maximize2, Minimize2, Home, MoreHorizontal, ArrowDownUp, Combine, FileDiff, FolderTree, LayoutGrid, ListChecks, SlidersHorizontal, FolderDown, GitCommitHorizontal, History, Undo2 } from "lucide-react";
import { useTheme } from "./theme-provider";
import WorldStylePicker from "./world-style-picker";
import { bindWorldPinch } from "../../engine/world/js/world-pinch.js";
import { projectMeasurement, projectMeasurementText } from "../../engine/world/js/project-size.js";
import { worldStyleById } from "../../engine/world/js/world-styles.js";
import type { ConsoleTab } from "@/lib/labs";
import type { Peer } from "@/lib/fleet-policy";
import "./connected-workspace.css";
import PlanQuestLink from "./planquest-link";
import ProjectMedia from "./library/project-media";
import TaskComposer from "./task-composer";
import { WorkspaceOperations, type OperationPanel, type Island } from "./workspace-operations";
import { ProjectContextMenu, RepositoryPane, RemoveProjectDialog, type ProjectChoice, type ProjectMenuTarget } from "./project-controls";
import SessionLibrary, { type LibrarySession, type SessionLibraryData } from "./session-library";
import { ProjectDirectoryProvider, ProjectEmblem, projectDirectory } from "./project-identity";
import { MenuAction, MenuButton, MenuGroup } from "./menu-action";
import ProjectCombine from "./project-combine";
import SyncDialog from "./sync-dialog";
import YourTurn, { IslandSuggestions } from "./your-turn";
import ExplorePanel from "./explore-panel";
import { OPEN_PROJECT_EVENT, OPEN_PROJECT_KEY, OPEN_SESSION_EVENT, OPEN_SESSION_KEY } from "@/lib/project-nav";
import StepBack from "./step-back";
import { leftOff, mainCheckoutIndex, suggestIslands, yourTurn, type LeftOff } from "@/lib/project-signals";
import { flatRepos, projectIds, siteTarget, underProject } from "@/lib/project-groups";
import "./workspace-focus.css";

/** `repo`, `repoName` and `index` say which repository a folder is in when the project has several. */
type Site = { repo?: string; repoName?: string; index?: number; role: string; branch?: string; dirty?: number; ahead?: number; behind?: number; rel: string; root?: string; logo?: { hash: string } };
type MapSize = "commits" | "megabytes";
type Repo = { members?: Repo[]; commitCount?: number | null; sizeKB?: number | null; empty?: boolean; homepage?: string | null; onMachine?: boolean; recency?: string; lastActivity?: string; url?: string; openPRs?: number; organizationReviewed?: boolean; removalReview?: boolean; fullName?: string; hiddenByIsland?: string; hidden?: boolean; attention?: string | null; id: string; name: string; family: string; description?: string; purpose?: string; sites: Site[]; meaning?: { purpose?: string; next?: string }; risks?: { id: string; text: string }[] };
type LaunchApp = { id: string; name: string; kind: string; how: string };
type AtlasDoc = { islands?: Island[]; generatedAt: string; repos: Repo[]; families: { id: string; name: string; repos: number }[]; apps: LaunchApp[] };
type Session = LibrarySession;
type Job = HangarJob;
type Apps = { repo: string; running: { port: number; by: string }[]; apps: { label: string; dir: string; targets: { id: string; label: string; ok: boolean; why: string; port?: number; type?: string }[] }[]; jobs?: Record<string, { state?: string; port?: number; message?: string }> };
type Model = { id: string; target: string; provider: string; mode: string; status: string; local: boolean; detail?: string; resident?: boolean };
type Machine = { id: string; name: string; port?: number; sshAlias?: string; tailnet?: string };
type MachineStatus = { machine: string; name: string; atlas: boolean; platform: string; observedAt: string; error?: string; memory?: { kind: string; vramTotalGb?: number; ramTotalGb?: number } };
type View = "world" | "projects" | "sessions" | "machines" | "models";
type SessionsTab = "stepback" | "activity" | "history" | "jobs" | "autopilot";
export const WORLD_TABS = new Set<string>(["world", "projects", "sessions", "machines", "models"]);
const running = jobRunning;
/** What finds a project: its name, what it is, and every repository in it. */
const searchText = (r: Repo) => [r.name, r.description, ...(r.members ?? []).map(m => m.name)].join(" ").toLowerCase();
/** The side panel's width as a share of the workspace; the CSS floor keeps it at least as wide as its content needs. */
/** A project's own working copy here: its main clone, a local-only repo, or a clone of someone else's repo (same rule as the engine). */
const MAIN_ROLES = ["canonical", "orphan", "vendor"];
/** Waiting on you: uncommitted work, commits not on GitHub, a pull to make or pull requests to review (the map's Needs attention lens). */
const needsYou = (r: Repo) => r.sites.some(s => s.dirty) || !!r.risks?.some(k => ["unpushed", "offmap", "pull"].includes(k.id)) || !!r.openPRs;
/** How a card and a project pane name where you left a project. */
const LEFT_LABEL: Record<LeftOff["tone"], string> = { next: "Next", ask: "Needs you", status: "Last", title: "Last" };
/** The map is one view; these are the things it can show on top, each with its own switch. */
type LayerId = "attention" | "apps" | "work" | "where" | "activity" | "websites";
type MapLayers = Record<LayerId, boolean>;
const DEFAULT_LAYERS: MapLayers = { attention: true, apps: true, work: true, where: true, activity: false, websites: false };
type GridStatus = "all" | "attention" | "running" | "here" | "github";
const LAYER_OPTIONS: { id: LayerId; label: string; hint: string; colors?: string[] }[] = [
  { id: "attention", label: "What needs you", hint: "Uncommitted, to push, to pull, pull requests", colors: ["#ffb03b", "#ff5f52", "#4aa3ff", "#c084fc"] },
  { id: "apps", label: "Running apps", hint: "Port tags; click a port to open the app", colors: ["#2fbf71"] },
  { id: "work", label: "Agents working", hint: "Claude or Codex jobs Hangar is running", colors: ["#ffb85c"] },
  { id: "where", label: "Not on this machine", hint: "See-through when only on GitHub" },
  { id: "activity", label: "Last activity", hint: "Colour by month, quarter, year, dormant", colors: ["#ffad4d", "#f4d35e", "#78c6a3", "#8399b3"] },
  { id: "websites", label: "Websites", hint: "A beam over projects with a website", colors: ["#e8962c"] },
];
function since(value?: string) {
  if (!value) return "Not observed";
  const min = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000));
  return min < 1 ? "just now" : min < 60 ? `${min}m ago` : min < 1440 ? `${Math.floor(min / 60)}h ago` : `${Math.floor(min / 1440)}d ago`;
}
async function json<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { method: body === undefined ? "GET" : "POST", signal, cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json", "X-Hangar": "1" }, body: body === undefined ? undefined : JSON.stringify(body) });
  // Never show a JSON parser message: an error page here means a Hangar that is restarting or stuck.
  let data;
  try { data = await response.json(); }
  catch { throw new Error(response.ok ? "Hangar sent an answer it could not read. Try again." : `Hangar answered with an error page (HTTP ${response.status}). Try again in a moment.`); }
  if (!response.ok) throw new Error(typeof data?.error === "string" ? data.error : `Request failed (${response.status})`);
  return data;
}

export default function ConnectedWorkspace({ view, active, onSelect }: { view: View; active: boolean; onSelect: (tab: ConsoleTab) => void }) {
  const { theme, palette, worldStyle } = useTheme();
  const [machines, setMachines] = useState<Machine[]>([]);
  const [machine, setMachine] = useState("local");
  const [statuses, setStatuses] = useState<Record<string, MachineStatus>>({});
  const [doc, setDoc] = useState<AtlasDoc | null>(null);
  const [docMachine, setDocMachine] = useState("");
  const [repoSessions, setSessions] = useState<Session[]>([]);
  const [sessionsError, setSessionsError] = useState("");
  const [library, setLibrary] = useState<SessionLibraryData | null>(null);
  const receiveLibrary = useCallback((data: SessionLibraryData) => { setLibrary(data); setSessions(data.sessions); }, []);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [apps, setApps] = useState<Apps[]>([]);
  const [appsChecked, setAppsChecked] = useState(false);
  const [liveError, setLiveError] = useState("");
  const [error, setError] = useState("");
  const [fleetError, setFleetError] = useState("");
  const [message, setMessage] = useState("");
  const [projectTab, setProjectTab] = useState<"work" | "repository" | "architecture" | "timeline">("work");
  const [reviewing, setReviewing] = useState<"categories" | "removal" | null>(null);
  const [pickingPriorities, setPickingPriorities] = useState(false);
  const [projectFilter, setProjectFilter] = useState("visible");
  const [menu, setMenu] = useState<ProjectMenuTarget | null>(null);
  const [removing, setRemoving] = useState<ProjectChoice | null>(null);
  // Pull and push: every project on the map, or the one it was opened for. Combine: from the menu, or from a project.
  const [syncing, setSyncing] = useState<{ project?: ProjectChoice } | null>(null);
  const [combining, setCombining] = useState<{ project?: string } | null>(null);
  const [removeError, setRemoveError] = useState("");
  const [toolsView, setToolsView] = useState<string | null>(null);
  const [mapControls, setMapControls] = useState(false);
  const [worldRevision, setWorldRevision] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState("");
  const [layers, setLayersState] = useState<MapLayers>(DEFAULT_LAYERS);
  const [ready, setReady] = useState(false);
  const [worldError, setWorldError] = useState("");
  const [worldSlow, setWorldSlow] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // One side panel beside the map: the island list, a project and the repository tools share its width, and it
  // starts as narrow as its content allows. Dragging any of them resizes all of them; the width is kept per browser.
  const [paneWidth, setPaneWidthState] = useState(SIDE.reset);
  useEffect(() => {
    try { const saved = Number(localStorage.getItem("hangar-side-width")); if (saved >= SIDE.min && saved <= SIDE.max) setPaneWidthState(saved); } catch { /* the default width */ }
  }, []);
  const setPaneWidth = (width: number) => { setPaneWidthState(width); try { localStorage.setItem("hangar-side-width", String(width)); } catch { /* kept for this visit */ } };
  // Sessions shows one thing at a time: who changed what, the session list, Hangar's own jobs. It opens on the session
  // list, the quickest to show, while who changed what (seconds to read when cold) loads behind it. Starting a task
  // opens it on Hangar jobs instead (`enterTab`).
  const [selectedSessionsTab, setSessionsTab] = useState<SessionsTab>("history");
  const sessionsTab = machine !== "local" && selectedSessionsTab === "autopilot" ? "history" : selectedSessionsTab;
  const [autopilotAttention, setAutopilotAttention] = useState(0);
  // Back from PlanQuest after allowing work records: Step back asked, so Sessions opens on it.
  const entry = typeof window !== "undefined" && window.location.hash === "#sessions" ? new URLSearchParams(window.location.search) : null;
  const enterTab = useRef<SessionsTab>(entry?.has("autopilot") ? "autopilot" : entry?.has("planquest") ? "stepback" : "history");
  const onSessions = active && view === "sessions";
  useEffect(() => { if (!onSessions) return; setSessionsTab(enterTab.current); enterTab.current = "history"; }, [onSessions]);
  useEffect(() => { if (onSessions) prefetchBoard(machine); }, [onSessions, machine]);
  // A job picked on the Hangar jobs tab opens in the side pane; a reply or a rerun picks the job it starts once it shows.
  const [pickedJob, setPickedJob] = useState<string | null>(null);
  const awaitJob = useRef<{ id: string; machine: string } | null>(null);
  // A session (or a lone commit) picked on the who-changed-what board opens in the side pane, with the board's data.
  const [sessionPick, setSessionPick] = useState<SessionPick | null>(null), [board, setBoard] = useState<BoardData | null>(null);
  // A project opened from the board shows the board's week and day.
  const [activityFocus, setActivityFocus] = useState<(BoardFocus & { repo: string }) | null>(null);
  const [gridStatus, setGridStatus] = useState<GridStatus>("all");
  const [gridSort, setGridSort] = useState<"attention" | "recent" | "name">("attention");
  const [paneExpanded, setPaneExpanded] = useState(false);
  // The project list over the whole window. A project picked there opens beside it, so the list keeps its place.
  const [exploreFull, setExploreFull] = useState(false);
  const exploring = exploreFull && view === "world";
  const [narrow, setNarrow] = useState(false);
  const [revision, setRevision] = useState(0);
  const [composer, setComposer] = useState(false);
  const [operation, setOperation] = useState<OperationPanel | null>(null);
  const [provider, setProvider] = useState("codex");
  const [resume, setResume] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [inspectJob, setInspectJob] = useState<string | null>(null);
  const iframe = useRef<HTMLIFrameElement>(null);
  const workspace = useRef<HTMLElement>(null);
  const inspector = useRef<HTMLElement>(null);
  /** Where the project grid was scrolled, so it comes back there after another page. */
  const gridScroll = useRef(0);
  const exitWorld = useRef<HTMLButtonElement>(null);
  const prefix = `/api/world/${machine}/proxy`;
  const projectView = view === "projects" || view === "world";
  const catalogReady = doc && docMachine === machine;
  const machineName = machines.find(m => m.id === machine)?.name || "This machine";
  // A project can hold several repositories. Lists show it once, under its first repository's id, so sessions, jobs and
  // running apps move there with it; `selected` is one repository, the one the pane acts on.
  const leads = useMemo(() => projectIds(doc?.repos ?? []), [doc]);
  const findProject = useCallback((id?: string | null) => id ? doc?.repos.find(r => r.id === (leads.get(id) ?? id)) : undefined, [doc, leads]);
  const project = findProject(selected);
  const repository = project?.members?.find(r => r.id === selected) ?? project;
  const sessions = useMemo(() => {
    const names = new Map((doc?.repos ?? []).filter(r => r.members).map(r => [r.id, r.name]));
    return names.size ? repoSessions.map(s => underProject(s, leads, names)) : repoSessions;
  }, [repoSessions, doc, leads]);
  const projectLibrary = useMemo(() => library && sessions !== repoSessions ? { ...library, sessions } : library, [library, sessions, repoSessions]);
  const projectJobs = useMemo(() => jobs.map(j => leads.has(j.repo) && leads.get(j.repo) !== j.repo ? { ...j, repo: leads.get(j.repo)! } : j), [jobs, leads]);
  const projectApps = useMemo(() => {
    const byProject = new Map<string, Pick<Apps, "repo" | "running">>();
    for (const app of apps) { const id = leads.get(app.repo) ?? app.repo; byProject.set(id, { repo: id, running: [...(byProject.get(id)?.running ?? []), ...app.running] }); }
    return [...byProject.values()];
  }, [apps, leads]);
  const appsOf = (repo: Repo) => (repo.members ?? [repo]).flatMap(r => apps.find(a => a.repo === r.id) ?? []);
  const projectSessions = sessions.filter(s => !s.archived && s.projects.some(p => p.id === project?.id));
  const codexLauncher = doc?.apps?.find(app => app.id === "codex")?.how;
  const liveJobs = jobs.filter(running);
  const worldSurface = useRef<HTMLDivElement>(null);
  const send = useCallback((type: string, data: Record<string, unknown> = {}) => iframe.current?.contentWindow?.postMessage({ source: "hangar", type, ...data }, window.location.origin), []);
  const reload = () => setRevision(v => v + 1);
  useEffect(() => {
    const surface = worldSurface.current;
    if (!active || view !== "world" || !surface) return;
    // Wheel events inside the iframe are handled by its viewer. Claim pinches
    // over Hangar's map overlays too, which live in the parent document.
    return bindWorldPinch(surface, pinch => {
      const rect = iframe.current?.getBoundingClientRect();
      if (!rect) return;
      send("pinch", { ...pinch,
        clientX: Number.isFinite(pinch.clientX) ? pinch.clientX! - rect.left : rect.width / 2,
        clientY: Number.isFinite(pinch.clientY) ? pinch.clientY! - rect.top : rect.height / 2,
      });
    });
  }, [active, view, send]);

  useEffect(() => { if (inspector.current) inspector.current.scrollTop = 0; }, [selected, machine, view]);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 850px)");
    const update = () => setNarrow(query.matches);
    update(); query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const fullPage = active && ((view === "world" && (expanded || exploreFull)) || (!!project && ["world", "projects"].includes(view) && (paneExpanded || narrow)));
  useEffect(() => {
    if (!fullPage) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [fullPage]);
  useEffect(() => {
    if (active && view === "world" && expanded) exitWorld.current?.focus({ preventScroll: true });
  }, [active, expanded, view]);
  useEffect(() => {
    if (!fullPage) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || reviewing || composer || operation || menu || toolsView || removing || inspectJob || syncing || combining) return;
      if (paneExpanded) setPaneExpanded(false);
      else if ((narrow || exploring) && project) { setSelected(null); send("select", { repo: null }); }
      else if (exploring) setExploreFull(false);
      else setExpanded(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [fullPage, paneExpanded, exploring, narrow, project, reviewing, composer, operation, menu, toolsView, removing, inspectJob, syncing, combining, send]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let loading = false;
    const refreshMachines = async () => {
      if (loading || document.hidden || controller.signal.aborted) return;
      loading = true;
      try {
        const data = await json<{ local: Machine; peers: Peer[] }>("/api/fleet", undefined, controller.signal);
        if (controller.signal.aborted) return;
        setFleetError("");
        const nodes = [data.local, ...data.peers];
        setMachines(previous => JSON.stringify(previous) === JSON.stringify(nodes) ? previous : nodes);
        // Removed connections must disappear from already-open tabs too. An offline
        // machine that is still configured remains selected and shows its status.
        setMachine(current => nodes.some(n => n.id === current) ? current : "local");
      } catch (e) { if (!controller.signal.aborted) setFleetError((e as Error).message); }
      finally { loading = false; }
    };
    void refreshMachines();
    const timer = setInterval(refreshMachines, 30000);
    window.addEventListener("focus", refreshMachines);
    document.addEventListener("visibilitychange", refreshMachines);
    return () => {
      controller.abort(); clearInterval(timer);
      window.removeEventListener("focus", refreshMachines);
      document.removeEventListener("visibilitychange", refreshMachines);
    };
  }, [active, revision]);
  useEffect(() => {
    if (!active || !machines.length) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (document.hidden) { timer = setTimeout(poll, 15000); return; }
      await Promise.all(machines.map(async node => {
        try {
          const data = await json<MachineStatus>(`/api/fleet/${node.id}/status`, undefined, controller.signal);
          if (!controller.signal.aborted) setStatuses(s => ({ ...s, [node.id]: data }));
        } catch (e) { if (!controller.signal.aborted) setStatuses(s => ({ ...s, [node.id]: { ...s[node.id], error: (e as Error).message } })); }
      }));
      if (!controller.signal.aborted) timer = setTimeout(poll, 15000);
    };
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, machines, revision]);
  useEffect(() => {
    const controller = new AbortController();
    setDoc(null); setError(""); setReady(false); setWorldError(""); setJobs([]); setApps([]); setAppsChecked(false); setSessions([]); setLibrary(null); setSessionsError("");
    json<AtlasDoc>(`${prefix}/atlas`, undefined, controller.signal).then(data => { if (!controller.signal.aborted) { setDoc(data); setDocMachine(machine); } }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    json<SessionLibraryData>(`${prefix}/sessions/library`, undefined, controller.signal).then(receiveLibrary).catch(e => { if (!controller.signal.aborted) setSessionsError(e.message); });
    return () => controller.abort();
  }, [prefix, machine, revision, receiveLibrary]);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (document.hidden) { timer = setTimeout(poll, 5000); return; }
      try {
        const [work, appData] = await Promise.all([json<{ jobs: Job[] }>(`${prefix}/work`, undefined, controller.signal), json<{ apps: Apps[] }>(`${prefix}/apps`, undefined, controller.signal)]);
        if (!controller.signal.aborted) { setJobs(work.jobs); setApps(appData.apps); setAppsChecked(true); setLiveError(""); }
      } catch (e) { if (!controller.signal.aborted) setLiveError((e as Error).message); }
      if (!controller.signal.aborted) timer = setTimeout(poll, 5000);
    };
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [prefix, active, revision]);
  useEffect(() => {
    const wait = awaitJob.current, job = wait && wait.machine === machine && jobs.find(j => j.id === wait.id);
    if (!job) return;
    awaitJob.current = null; setPickedJob(job.id); setInspectJob(current => current ? job.id : current);
    if (job.handoff) setMessage(current => current === "Codex started. Opening the job…" ? "" : current);
  }, [jobs, machine]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== iframe.current?.contentWindow || event.data?.source !== "atlas") return;
      if (event.data.type === "ready") { setReady(true); setWorldError(""); setWorldSlow(false); }
      if (event.data.type === "context") {
        const repo = findProject(event.data.repo);
        const rect = iframe.current?.getBoundingClientRect();
        if (repo && rect && Number.isFinite(event.data.x) && Number.isFinite(event.data.y)) setMenu({ project: repo, x: rect.left + event.data.x, y: rect.top + event.data.y });
      }
      if (event.data.type === "island-context" && doc?.families.some(f => f.id === event.data.family)) setOperation({ kind: "islands", island: event.data.family });
      if (event.data.type === "error") { setReady(false); setWorldError(String(event.data.message || "The world could not be drawn.")); }
      if (event.data.type === "district") { setFamily(event.data.family || ""); if (!event.data.family) setQuery(""); }
      if (event.data.type === "search") workspace.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
      if (event.data.type === "job") setInspectJob(event.data.id);
      // The map knows the project; keep the repository you are on in it.
      if (event.data.type === "select") { setSelected(current => current && event.data.repo && leads.get(current) === event.data.repo ? current : event.data.repo); setComposer(false); setResume(null); }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [doc, findProject, leads]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("hangar-map-layers") || "null");
      if (saved && typeof saved === "object") setLayersState(current => ({ ...current, ...Object.fromEntries(Object.entries(saved).filter(([id, on]) => id in DEFAULT_LAYERS && typeof on === "boolean")) }));
    } catch { /* the default view */ }
  }, []);
  const setLayers = (next: MapLayers) => { setLayersState(next); try { localStorage.setItem("hangar-map-layers", JSON.stringify(next)); } catch { /* kept for this visit */ } };
  useEffect(() => { if (ready) { send("layers", { layers }); send("lens", { lens: "default" }); } }, [ready, layers, send]);
  useEffect(() => { if (ready) send("style", { style: worldStyle }); }, [ready, worldStyle, send]);
  // Building size: commits (how much work went in) by default, or megabytes on GitHub. Kept per browser.
  const [sizeBy, setSizeByState] = useState<MapSize>("commits");
  useEffect(() => { try { const saved = localStorage.getItem("hangar-map-size"); if (saved === "commits" || saved === "megabytes") setSizeByState(saved); } catch { /* default */ } }, []);
  const setSizeBy = (next: MapSize) => { setSizeByState(next); try { localStorage.setItem("hangar-map-size", next); } catch { /* kept for this visit */ } };
  useEffect(() => { if (ready) send("size", { by: sizeBy }); }, [ready, sizeBy, send]);
  useEffect(() => {
    if (!ready) return;
    // Read the colours after the theme provider has applied the new palette and mode to the document.
    const frame = requestAnimationFrame(() => send("theme", { night: theme === "dark", palette: mapPalette() }));
    return () => cancelAnimationFrame(frame);
  }, [ready, theme, palette, send]);
  useEffect(() => { if (ready && doc && docMachine === machine) send("catalog", { doc }); }, [ready, doc, docMachine, machine, send]);
  useEffect(() => {
    if (!doc || ready || !active || view !== "world") return;
    // The iframe's first ready event can arrive during a host remount/update.
    // Ask it to confirm instead of declaring a healthy map broken after a timer.
    setWorldSlow(false);
    send("status");
    const probe = setInterval(() => send("status"), 2000);
    const timer = setTimeout(() => setWorldSlow(true), 15000);
    return () => { clearInterval(probe); clearTimeout(timer); };
  }, [!!doc, ready, active, view, machine, worldRevision, send]);
  useEffect(() => { if (ready) send("visibility", { visible: active && view === "world" && !exploreFull }); }, [active, view, exploreFull, ready, send]);
  useEffect(() => { if (ready) send("work", { jobs: liveError ? [] : projectJobs.filter(running).map(j => ({ id: j.id, repo: j.repo, provider: j.provider, state: j.state })) }); }, [ready, projectJobs, liveError, send]);
  useEffect(() => { setComposer(false); setResume(null); setMessage(""); setInspectJob(null); setSelected(null); setFamily(""); setQuery(""); }, [machine]);

  // Off the map and Discontinued list what is not on the map.
  const away = projectFilter === "hidden" || projectFilter === "discontinued";
  const repos = useMemo(() => (doc?.repos ?? []).filter(r => inScope(r, projectFilter) && (!family || r.family === family) && searchText(r).includes(query.toLowerCase())).sort((a, b) => {
    const score = (r: Repo) => projectJobs.some(j => j.repo === r.id && running(j)) ? 3 : projectApps.some(a => a.repo === r.id && a.running.length) ? 2 : needsYou(r) ? 1 : 0;
    return score(b) - score(a) || a.name.localeCompare(b.name);
  }), [doc, query, family, projectFilter, projectJobs, projectApps]);
  const searchResults = useMemo(() => query.trim() ? (doc?.repos ?? []).filter(r => !r.hidden && searchText(r).includes(query.trim().toLowerCase()))
    .map(r => { const name = r.name.toLowerCase(), q = query.trim().toLowerCase(); return { r, rank: name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : 3 }; })
    .sort((a, b) => a.rank - b.rank || a.r.name.length - b.r.name.length).map(x => x.r).slice(0, 8).map(repo => ({ repo, island: (doc?.islands || doc?.families)?.find(f => f.id === repo.family)?.name || repo.family })) : [], [doc, query]);
  const listFamilies = useMemo(() => {
    if (!away) return doc?.families || [];
    const counts = new Map<string, number>();
    for (const repo of doc?.repos || []) if (inScope(repo, projectFilter)) counts.set(repo.family, (counts.get(repo.family) || 0) + 1);
    return (doc?.islands || doc?.families || []).filter(f => counts.has(f.id)).map(f => ({ ...f, repos: counts.get(f.id)! }));
  }, [doc, projectFilter, away]);
  useEffect(() => {
    if (ready) send("filter", { repos: query || family || projectFilter !== "visible" ? repos.map(r => r.id) : null });
  }, [ready, query, family, projectFilter, repos, send]);
  // Another page asked for a project (back from PlanQuest, or a product's project in Products): open its pane.
  const [openAsked, setOpenAsked] = useState(0);
  useEffect(() => {
    const ask = () => setOpenAsked(n => n + 1);
    window.addEventListener(OPEN_PROJECT_EVENT, ask);
    return () => window.removeEventListener(OPEN_PROJECT_EVENT, ask);
  }, []);
  useEffect(() => {
    if (!machines.length || !doc || docMachine !== machine) return;
    for (const key of ["hangar-planquest-return", OPEN_PROJECT_KEY]) {
      try {
        const saved = sessionStorage.getItem(key);
        if (!saved) continue;
        const target = JSON.parse(saved);
        if (!machines.some(m => m.id === target.machine)) { sessionStorage.removeItem(key); continue; }
        if (machine !== target.machine) { setMachine(target.machine); return; }
        if (findProject(target.repo)) { setSelected(target.repo); setProjectTab("work"); setComposer(false); setResume(null); setActivityFocus(null); }
        sessionStorage.removeItem(key);
      } catch { sessionStorage.removeItem(key); }
    }
  }, [doc, docMachine, machine, machines, openAsked, findProject]);
  // Another page asked for one session (a task in AI usage): the session list opens with it chosen.
  const [sessionAsked, setSessionAsked] = useState(0);
  const [sessionFocus, setSessionFocus] = useState<{ key: string; at: number } | null>(null);
  useEffect(() => {
    const ask = () => setSessionAsked(n => n + 1);
    window.addEventListener(OPEN_SESSION_EVENT, ask);
    return () => window.removeEventListener(OPEN_SESSION_EVENT, ask);
  }, []);
  useEffect(() => {
    if (!onSessions || !machines.length) return;
    try {
      const saved = sessionStorage.getItem(OPEN_SESSION_KEY);
      if (!saved) return;
      const target = JSON.parse(saved);
      if (!machines.some(m => m.id === target.machine)) { sessionStorage.removeItem(OPEN_SESSION_KEY); return; }
      if (machine !== target.machine) { setMachine(target.machine); return; }
      setSessionsTab("history"); setSessionFocus({ key: String(target.key), at: Date.now() });
      sessionStorage.removeItem(OPEN_SESSION_KEY);
    } catch { sessionStorage.removeItem(OPEN_SESSION_KEY); }
  }, [onSessions, machine, machines, sessionAsked]);

  const home = () => { setSelected(null); setFamily(""); setQuery(""); send("district", { family: null }); };
  const choose = (repo: Repo, tab: "work" | "repository" = "work", id = repo.id) => { setSelected(id); setProjectTab(tab); setComposer(false); setResume(null); setActivityFocus(null); if (!repo.hidden) send("select", { repo: repo.id }); };
  // Logo, name and purpose for every project, so any view that names one shows it the same way and can open it.
  const directory = useMemo(() => projectDirectory(doc, machine), [doc, machine]);
  const openProject = (id: string, focus?: BoardFocus) => { const repo = findProject(id); if (!repo) return; choose(repo, "work", id); if (focus) setActivityFocus({ ...focus, repo: id }); if (view !== "world" && view !== "projects") onSelect("projects"); };
  const refreshProjects = useCallback(async () => {
    try {
      const fresh = await json<AtlasDoc>(`${prefix}/atlas`);
      setDoc(fresh); setDocMachine(machine); setError(""); setFamily(current => fresh.families.some(f => f.id === current) ? current : "");
      // The empty first-run viewer has never booted. Ordinary edits stay in place.
      if (!doc?.repos.length && fresh.repos.length) { setReady(false); setWorldError(""); setWorldRevision(v => v + 1); }
    }
    catch (e) { setMessage((e as Error).message); }
  }, [prefix, machine, doc?.repos.length]);
  useEffect(() => {
    if (!active) return;
    return watchPriorityChanges(machine, () => { void refreshProjects(); });
  }, [active, machine, refreshProjects]);
  // First-run discovery is asynchronous. Replace the empty initial catalog as
  // soon as the bundled engine finishes; later scans update the host pane too.
  useEffect(() => {
    if (!active || !doc) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const status = await json<{ scanning: boolean; generatedAt?: string }>(`${prefix}/status`, undefined, controller.signal);
        if (!controller.signal.aborted && !status.scanning && status.generatedAt && status.generatedAt !== doc.generatedAt) await refreshProjects();
      } catch { /* Existing catalog stays usable while the engine reconnects. */ }
      if (!controller.signal.aborted) timer = setTimeout(poll, 5000);
    };
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, doc, prefix, refreshProjects]);
  async function attention(repo: ProjectChoice, value: "focus" | "parked" | "hidden" | "discontinued" | null) {
    if (repo.hiddenByIsland) { setOperation({ kind: "islands", island: repo.hiddenByIsland }); return false; }
    if (value === "hidden" && !removing) { setRemoveError(""); setRemoving(repo); return false; }
    setBusy(true); setRemoveError("");
    try {
      if (value === "discontinued" || (value === null && repo.attention === "discontinued")) {
        await savePriority(machine, [repo.id], [], value);
        if (value) setSelected(null);
        setMessage(value ? `${repo.name} is discontinued. Find it under Discontinued.` : `${repo.name} is back on the map.`);
        return true;
      }
      const fields = value === "hidden" ? { hidden: true } : value === null && repo.hidden ? { hidden: false } : { focus: value === "focus", parked: value === "parked" };
      await json(`${prefix}/notes`, { repo: repo.id, fields });
      if (value === "hidden") setSelected(null);
      notifyPriorityChange(machine); setRemoving(null);
      setMessage(value === "hidden" ? `${repo.name} moved off the map. Restore it from Off the map.` : `${repo.name}: ${value === "focus" ? "marked important in Focus" : value === "parked" ? "parked for later; category unchanged" : repo.attention === "focus" ? "removed from Focus; category unchanged" : "updated; category preserved"}.`);
      return true;
    } catch (e) { setRemoveError((e as Error).message); setMessage((e as Error).message); return false; }
    finally { setBusy(false); }
  }
  // What waits on you, and an island for each unsorted project, from the catalog and the session library already loaded.
  const turn = useMemo(() => yourTurn(doc?.repos ?? [], sessions), [doc, sessions]);
  const turnCount = turn.ask.length + turn.review.length + turn.push.length + turn.unread.length;
  const placements = useMemo(() => suggestIslands(doc?.repos ?? [], doc?.islands || doc?.families || []), [doc]);
  const projectNames = useMemo(() => new Map((doc?.repos ?? []).map(r => [r.id, r.name])), [doc]);
  const openFromTurn = (id: string, tab?: "work" | "repository") => { const repo = findProject(id); if (repo) choose(repo, tab, id); };
  async function moveToIsland(island: string, ids: string[]) {
    setBusy(true); setMessage("");
    try {
      await json(`${prefix}/islands`, { action: "assign-island", island, repos: ids });
      await refreshProjects();
      setMessage(`${ids.length} ${ids.length === 1 ? "project" : "projects"} moved to ${(doc?.islands || doc?.families)?.find(f => f.id === island)?.name || island}. Change one back from its category menu.`);
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (ready) send("map-controls", { visible: mapControls }); }, [ready, mapControls, send]);
  useEffect(() => {
    if (!active || view !== "world") return;
    // "/" finds a project from anywhere on the World page, as it does inside the map.
    const key = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable=true]")) return;
      e.preventDefault(); workspace.current?.querySelector<HTMLInputElement>(`${exploreFull ? ".ex-search" : ".cw-map-left"} input[type="search"]`)?.focus();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [active, view, exploreFull]);
  useEffect(() => {
    if (!toolsView) return;
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !operation && !menu) setToolsView(null); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [toolsView, operation, menu]);
  const shownProject = project?.id;
  useEffect(() => { if (ready && shownProject) send("select", { repo: shownProject }); }, [ready, shownProject, send]);

  async function act(path: string, body: unknown, success = "Request accepted.") {
    setBusy(true); setMessage("");
    try { await json(`${prefix}/${path}`, body); setMessage(success); return true; }
    catch (e) { setMessage((e as Error).message); return false; }
    finally { setBusy(false); }
  }
  async function openSession(provider: string, id: string) {
    setBusy(true); setMessage("");
    try {
      const result = await json<{ where?: string }>(`${prefix}/sessions/resume`, { provider, id });
      setMessage(result.where === "app" ? `Opened in the ${provider === "codex" ? "Codex" : "Claude"} app.` : `The ${provider === "codex" ? "Codex" : "Claude"} app does not have this conversation, so it opened in a terminal with ${provider === "codex" ? "codex resume" : "claude --resume"}.`);
      return true;
    } catch (e) { setMessage((e as Error).message); return false; }
    finally { setBusy(false); }
  }
  const continueSession = (listed: Session) => {
    // The task runs in the repository the session worked in, not in the project's first one.
    const session = repoSessions.find(s => s.key === listed.key) ?? listed;
    const repo = session.projects.find(p => p.id === selected) || session.projects.find(p => leads.get(p.id) === project?.id) || session.projects.find(p => leads.has(p.id));
    if (!repo) return;
    setSelected(repo.id); setProvider(session.provider); setResume(session.id); setComposer(true);
  };

  const projectPane = project && <SidePane paneRef={inspector} className={projectTab === "repository" ? "has-repository-pane" : ""} label={`${project.name} details`} closeLabel="Close project pane" resizeLabel="Resize project pane"
    width={paneWidth} onWidth={setPaneWidth} expanded={paneExpanded} onExpand={() => setPaneExpanded(v => !v)} onClose={() => { setPaneExpanded(false); setSelected(null); send("select", { repo: null }); }}
    top={<ProjectCategory key={`category-${machine}-${project.id}`} machine={machine} project={project} islands={doc?.islands || doc?.families || []} onChanged={refreshProjects} />}
    actions={<button aria-label={`More actions for ${project.name}`} title="Project actions" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ project, x: r.left, y: r.bottom + 4, inPane: true }); }}><MoreHorizontal size={17} /></button>}
    below={<nav className="cw-pane-tabs" aria-label="Project views"><button aria-pressed={projectTab === "work"} onClick={() => setProjectTab("work")}>Work</button><button aria-pressed={projectTab === "repository"} onClick={() => setProjectTab("repository")} title="Changes, folders, apps and notes">Repo</button><button aria-pressed={projectTab === "architecture"} onClick={() => setProjectTab("architecture")}>Architecture</button><button aria-pressed={projectTab === "timeline"} onClick={() => setProjectTab("timeline")}>Timeline</button></nav>}>
    {project.members && repository && <div className="cw-repos" role="group" aria-label={`Repositories in ${project.name}`}>{project.members.map(r => <button key={r.id} aria-pressed={r.id === repository.id} title={r.fullName || r.name} onClick={() => setSelected(r.id)}>{r.name}</button>)}</div>}
    {view === "world" && <p className="cw-world-size-note">
      {projectMeasurementText(project, sizeBy)}
      {projectMeasurement(project, sizeBy).value === null && <span> · reference size</span>}
    </p>}
    {project.hidden && <p className="cw-project-state">{project.attention === "discontinued" ? "Discontinued · bring it back from the actions menu." : project.hiddenByIsland ? "This island is hidden. Restore it in Edit islands." : "Hidden from the world · restore from the actions menu."}</p>}
    {projectTab === "repository" ? <RepositoryPane key={`repository-${machine}-${repository!.id}`} machine={machine} repo={repository!.id} onClose={() => setSelected(null)} onSelect={setSelected} onChanged={refreshProjects} /> : projectTab === "architecture" ? <ProjectArchitecture key={`architecture-${machine}-${repository!.id}`} machine={machine} repo={repository!.id} onJob={setInspectJob} /> : projectTab === "timeline" ? <ProjectInsights key={`timeline-${machine}-${repository!.id}`} machine={machine} repo={repository!.id} repoUrl={repository!.url} /> : <ProjectDetail key={`${machine}-${project.id}`} project={project} repository={repository!} machine={machine} machineName={machineName} launchApps={doc?.apps || []} sessions={projectSessions} jobs={jobs.filter(j => leads.get(j.repo) === project.id)} apps={appsOf(project)} appsChecked={appsChecked} busy={busy} onStart={() => { setComposer(true); setResume(null); }} onClone={() => setOperation({ kind: "clone", repo: repository! })} onContinue={continueSession} onAction={act} onJob={setInspectJob} onSelect={onSelect} activityFocus={activityFocus?.repo === repository!.id ? activityFocus : undefined} />}
  </SidePane>;
  const filters = <div className="cw-project-controls" aria-label="Project visibility">{[["visible", "On the map"], ["focus", "Focus"], ["parked", "Parked"], ["hidden", "Off the map"], ["discontinued", "Discontinued"]].map(([id, label]) => <button key={id} aria-pressed={projectFilter === id} className={projectFilter === id ? "is-active" : ""} onClick={() => { setProjectFilter(id); setFamily(""); setSelected(null); setToolsView(null); send("select", { repo: null }); }}>{label}{id === "hidden" || id === "discontinued" ? ` (${doc?.repos.filter(r => inScope(r, id)).length || 0})` : ""}</button>)}</div>;
  const visibleProjects = doc?.repos.filter(r => !r.hidden) || [];
  const noun = worldStyle === "buildings" ? "island" : "group";
  const uncommitted = visibleProjects.filter(r => r.sites.some(s => s.dirty)).length, unsorted = visibleProjects.filter(r => !r.organizationReviewed).length;
  // Each line says what it does and what it is about right now, so nothing here has to be tried to be understood.
  const toolsItems = <>
    <MenuGroup name="GitHub">
      <MenuAction icon={<ArrowDownUp size={16} />} label="Pull and push everything" hint="Look at the whole list first, then sync" onClick={() => setSyncing({})} />
      <MenuAction icon={<FileDiff size={16} />} label="Uncommitted work" hint={uncommitted ? `Files to commit in ${uncommitted} ${uncommitted === 1 ? "project" : "projects"}` : "Everything is committed"} count={uncommitted} onClick={() => openTools("commit")} />
    </MenuGroup>
    <MenuGroup name="Organize">
      <MenuAction icon={<FolderTree size={16} />} label={`Sort projects into ${noun}s`} hint={unsorted ? `${unsorted} you haven’t checked yet` : "Every project has been checked"} count={unsorted} onClick={() => setReviewing("categories")} />
      <MenuAction icon={<SlidersHorizontal size={16} />} label={`Edit ${noun}s`} hint={`Rename, add or hide ${noun}s and move projects`} onClick={() => setOperation({ kind: "islands" })} />
      <MenuAction icon={<Combine size={16} />} label="Combine repositories" hint="Show several as the one project they are" onClick={() => setCombining({})} />
    </MenuGroup>
    <MenuGroup name="Look around">
      <MenuAction icon={<ListChecks size={16} />} label="Everything waiting" hint="To commit, push, pull and review, as one list" onClick={() => openTools("changes")} />
      {view === "world" && <MenuAction icon={<LayoutGrid size={16} />} label="Project grid" hint="Every project as a card, with filters and sorting" onClick={() => onSelect("projects")} />}
    </MenuGroup>
  </>;
  const toolsMenu = <MenuButton label="More for Projects" trigger={<><SlidersHorizontal size={14} />Tools</>}>{toolsItems}</MenuButton>;

  // On this machine's World, the Focus panel holds the priorities; elsewhere the top bar does.
  const focusPanel = view === "world" && machine === "local";
  const flaggedRepos = doc?.repos.filter(r => r.removalReview).length ?? 0;
  // Repository tools open in the side pane beside the map, like a project, not in a dialog over everything.
  const openTools = (view: string) => { setSelected(null); send("select", { repo: null }); setToolsView(view); };
  const toolsPane = toolsView && <SidePane className="has-repository-pane cw-tools-pane" label="Repository tools" resizeLabel="Resize side panel" width={paneWidth} onWidth={setPaneWidth}>
    <div className="cw-tools-pane-head"><h2>Repository tools</h2><button aria-label="Close repository tools" onClick={() => setToolsView(null)}><X size={18} /></button></div>
    <RepositoryPane key={`tools-${machine}-${toolsView}`} machine={machine} view={toolsView} onClose={() => setToolsView(null)} onSelect={id => { setToolsView(null); setSelected(id); }} onChanged={refreshProjects} />
  </SidePane>;
  // A reply continues the job's conversation as a new job; a rerun starts the same task fresh. Either opens once it shows.
  const runJob = async (job: Job, prompt: string, session: string | null) => {
    setBusy(true); setMessage("");
    try {
      const started = await json<{ id: string }>(`${prefix}/work`, { action: "start", repo: job.repo, provider: job.provider, prompt, session });
      awaitJob.current = { id: started.id, machine };
      setMessage("Request accepted.");
      return true;
    } catch (e) { setMessage((e as Error).message); return false; }
    finally { setBusy(false); }
  };
  const openHandoff = (id: string) => {
    setMessage("");
    if (onSessions) setSessionsTab("jobs");
    if (jobs.some(j => j.id === id)) {
      setPickedJob(id);
      if (inspectJob) setInspectJob(id);
    } else {
      awaitJob.current = { id, machine };
      setMessage("Codex started. Opening the job…");
    }
  };
  const handoffs = new Map(jobs.flatMap(j => j.handoff ? [[j.handoff.origin, j.id] as const] : []));
  const jobDetail = (job: Job) => <JobDetail key={job.id} job={job} machine={machine} machineName={machineName} local={machine === "local"} busy={busy} message={message} live={running(job) && !liveError}
    onJob={openHandoff} continued={jobs.find(j => j.handoff?.job === job.id)?.id}
    blocked={jobs.some(j => j.repo === job.repo && j.id !== job.id && (running(j) || j.state === "unobserved"))}
    onStop={() => void act("work", { action: "stop", id: job.id })} onAcknowledge={() => void act("work", { action: "acknowledge", id: job.id })}
    onOpen={() => job.session && void openSession(job.provider, job.session)} onRun={(prompt, session) => runJob(job, prompt, session)}
    onDrawing={() => { setInspectJob(null); openProject(job.repo); setProjectTab("architecture"); }} />;
  const pickedJobRow = jobs.find(j => j.id === pickedJob);
  const actionCounts = <nav className="cw-action-counts" aria-label="Repository actions">{[
    { id: "push", label: "to push", count: visibleProjects.filter(r => r.risks?.some(k => ["unpushed", "offmap"].includes(k.id))).length, color: "var(--hangar-secondary)" },
    { id: "pull", label: "to pull", count: visibleProjects.filter(r => r.risks?.some(k => k.id === "pull")).length, color: "var(--hangar-primary)" },
    { id: "commit", label: "to commit", count: visibleProjects.filter(r => r.sites.some(s => s.dirty)).length, color: "var(--warn-400)" },
    { id: "prs", label: "PRs", count: visibleProjects.reduce((n,r) => n + (r.openPRs || 0), 0), color: "var(--catA-400)" },
    { id: "apps", label: "running", count: projectApps.filter(a => a.running.length && visibleProjects.some(r => r.id === a.repo)).length, color: "var(--ok-400)" },
  ].map(item => <button key={item.id} style={{ "--chip-color": item.color } as CSSProperties} disabled={!doc} onClick={() => openTools(item.id)}><i aria-hidden="true" /><b>{item.count}</b>{item.label}</button>)}<button className="cw-sync-all" disabled={!doc} title="Pull what’s new and push your commits in every project. You see the list first." onClick={() => setSyncing({})}><ArrowDownUp size={13} aria-hidden="true" />Sync all</button></nav>;

  return <ProjectDirectoryProvider projects={directory} open={openProject}><section ref={workspace} style={{ "--cw-pane-width": `${paneWidth}%` } as CSSProperties} className={`connected-workspace ${expanded ? "is-expanded" : ""} ${project || toolsView ? "has-project" : ""} ${(project || (view === "sessions" && ((sessionsTab === "activity" && sessionPick) || (sessionsTab === "jobs" && pickedJobRow)))) && paneExpanded ? "is-pane-expanded" : ""} ${exploring ? "is-exploring" : ""}`} aria-label="Connected workspace" hidden={!active}>
    <div className="cw-topbar"><h1>{{ world: "World", projects: "Projects", sessions: "Sessions", machines: "Machines", models: "Models" }[view]}</h1>
    {view === "world" && doc && <span className="cw-topbar-count">{doc.families.length} {worldStyle === "buildings" ? "islands" : "groups"} · {doc.repos.filter(r => !r.hidden).length} projects</span>}
    <div className="cw-machine-rail" aria-label="Machine scope">
      {machines.map(node => { const status = statuses[node.id]; const online = status && !status.error; return <button key={node.id} className={`cw-machine ${machine === node.id ? "is-selected" : ""}`} aria-pressed={machine === node.id} title={status?.error ? `${node.name}: connection lost` : online ? `${node.name}: connected` : `${node.name}: checking the connection`} onClick={() => setMachine(node.id)}><span className={`cw-led ${online ? "is-live" : status?.error ? "is-offline" : ""}`} />{node.id === "local" ? <Server size={18} /> : <Laptop size={18} />}<span><b>{node.name}</b><small>{status?.error ? "Connection lost" : online ? node.id === "local" ? "Hangar host" : "SSH connected" : "Checking connection"}</small></span><ChevronRight size={14} /></button>; })}
      <button className="cw-connect" aria-label="Connect a machine" onClick={() => onSelect("machines")}><Plus size={14} /><span>Connect a machine</span></button>
    </div>
    {view === "world" && <button className="cw-live-chip" onClick={() => onSelect("sessions")} title="Coding jobs Hangar is running"><span className={`cw-led ${!liveError ? (liveJobs.length ? "is-live" : "") : "is-offline"}`} />{liveError ? "Live connection lost" : liveJobs.length ? `${liveJobs.length} coding ${liveJobs.length === 1 ? "job" : "jobs"}` : "No coding jobs"}</button>}
    {view === "world" && turnCount > 0 && <button className="cw-live-chip" onClick={() => onSelect("projects")} title="Questions, reviews, unread replies and commits waiting on you"><span className="cw-led is-wait" />Your turn · {turnCount}</button>}
    {view === "world" && !!library?.reviewCount && <button className="cw-live-chip" onClick={() => onSelect("sessions")} title={`Sessions idle for ${library.idleDays}+ days`}>{library.reviewCount} idle sessions</button>}
    {projectView && catalogReady && <>
      <button className="cw-live-chip" onClick={() => { enterTab.current = "stepback"; onSelect("sessions"); }} title="What you are really after across your sessions, where you drifted, and what to do next"><Undo2 size={14} />Step back</button>
      {!focusPanel && <button type="button" className="cw-live-chip" onClick={() => setPickingPriorities(true)}><Star size={15} aria-hidden="true" />Pick priorities</button>}
      <button type="button" className="cw-live-chip" onClick={() => setReviewing("removal")}>
        <Flag size={15} aria-hidden="true" />Review repositories{flaggedRepos > 0 && ` · ${flaggedRepos}`}
      </button>
      {view === "projects" && toolsMenu}
    </>}
    <button className="cw-icon" onClick={reload} aria-label="Refresh connected workspace"><RefreshCw size={16} /></button></div>
    {active && focusPanel && !expanded && !error && <FocusProjects
      projects={docMachine === "local" ? doc?.repos : undefined}
      sessions={sessions}
      sessionStatus={sessionsError ? "error" : library ? "ready" : "loading"}
      codex={codexLauncher === "app" || codexLauncher === "cli" ? codexLauncher : undefined}
      busy={busy}
      onOpen={id => openProject(id)}
      onNew={(id, site) => { const target = findProject(id); if (target) void act("open", { ...siteTarget(target, site), with: "codex" },
        codexLauncher === "cli" ? "Opening Codex in a terminal." : "Opening a new Codex session."); }}
      onResume={session => void openSession(session.provider, session.id)}
      onRemove={project => void attention(project, null)}
      onEdit={() => setPickingPriorities(true)} />}
    {view === "world" && !error && <div className="cw-toolbar cw-world-bar">{actionCounts}</div>}
    {fleetError && <p className="cw-error" role="status">Couldn’t refresh machines. {fleetError}</p>}
    {liveError && doc && !["models", "machines"].includes(view) && <p className="cw-error" role="status">Live updates unavailable. App and job state below is the last observation.</p>}
    {message && <div className="cw-message" role="status">{message}<button aria-label="Dismiss message" onClick={() => setMessage("")}><X size={15} /></button></div>}
    <>
      {view === "machines" && <Machines machines={machines} statuses={statuses} onSaved={reload} onSelect={onSelect} />}
      {view === "models" && <FleetModels machine={machine} name={machineName} onSelect={onSelect} />}
      {projectView && error && <div className="cw-catalog-error">
        <div role="alert">
          {machine === "local" ? <Server size={28} aria-hidden="true" /> : <Laptop size={28} aria-hidden="true" />}
          <h2>Couldn’t load projects from {machineName}</h2>
          <p>{error}</p>
          <div className="cw-recovery-actions">
            <button className="cw-live-chip" onClick={reload}><RefreshCw size={15} />Try again</button>
            {machine === "local"
              ? <button className="cw-primary" onClick={() => onSelect("services")}>Open service controls <ArrowRight size={16} /></button>
              : <button className="cw-primary" onClick={() => onSelect("machines")}>Open Machines <ArrowRight size={16} /></button>}
          </div>
        </div>
      </div>}
      {view === "projects" && !catalogReady && !error && <HangarLoading label={`Loading projects from ${machineName}…`} />}
      <div className="cw-world-layout" hidden={view !== "world" || !!error}>
        <div className="cw-focus-bar"><span><img src="/brand/foundry.png" alt="" width="28" height="24" />World <span className="cw-muted">/ {machineName}</span></span>{actionCounts}<button ref={exitWorld} onClick={() => setExpanded(false)} aria-label="Exit expanded world"><Minimize2 size={16} />Exit expanded view</button></div>
        <div ref={worldSurface} className="cw-world">
          <div className="cw-map-left"><button className="cw-map-home" aria-label="Show whole world" title="Show whole world" onClick={home}><Home size={16} /></button><ProjectSearch query={query} setQuery={setQuery} results={searchResults} onChoose={repo => { setQuery(""); choose(repo); }} onPick={() => repos[0] && choose(repos[0])} shortcut /></div>
          <div className="cw-world-tools"><WorldStylePicker /><div className="cw-size-switch" role="group" aria-label="Project size"><span>Size</span>{([["commits", "Commits", "Project size follows how many commits the project has"], ["megabytes", "MB", "Project size follows the repository's size on GitHub"]] as const).map(([id, label, title]) => <button key={id} aria-pressed={sizeBy === id} title={title} onClick={() => setSizeBy(id)}>{label}</button>)}</div><MapMenu style={worldStyle} sizeBy={sizeBy} layers={layers} setLayers={setLayers} history={mapControls} setHistory={setMapControls} island={family ? doc?.families.find(f => f.id === family)?.name || "" : ""} onIslands={() => setOperation(family ? { kind: "islands", island: family } : { kind: "islands" })} /><button aria-label={expanded ? "Restore world layout" : "Expand world"} onClick={() => setExpanded(v => !v)}>{expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button></div>
          {doc && <iframe key={`${machine}-${worldRevision}`} ref={iframe} title={`Hangar project world on ${machineName}`} src={`/api/world/${machine}/view/index.html?embed=hangar&lens=default`} onLoad={() => send("status")} allow="clipboard-write" />}
          {!ready && <div className="cw-world-status" role="status" aria-label="Map loading status">
            {worldError ? <><TriangleAlert size={15} /><span>Map unavailable</span></> : <HangarLoading compact announce={false} label={worldSlow ? "Still loading the map…" : doc ? "Loading map…" : "Reading projects…"} steps={doc ? ["Laying out the islands", "Shaping the projects", "Adding the scenery", "Lighting the sky"] : ["Scanning project folders", "Asking GitHub what is yours"]} />}
            {(worldSlow || worldError) && <><button onClick={() => { setWorldError(""); setWorldSlow(false); setReady(false); setWorldRevision(v => v + 1); }}>Retry map</button><button onClick={() => onSelect("projects")}>Projects <ArrowRight size={14} /></button></>}
            {worldError && <details><summary>Details</summary><p>{worldError}</p></details>}
          </div>}
          <div className="cw-map-hint" hidden={!ready || mapControls}>{["galaxy", "constellation", "neural", "fleet"].includes(worldStyle) ? "Drag to orbit · Scroll to zoom · Right-click for actions" : "Drag to pan · Scroll to zoom · Right-click for actions"}</div>
        </div>
        {view === "world" && (exploring || (!project && !toolsPane)) && <ExplorePanel repos={catalogReady ? doc.repos : undefined} islands={doc?.islands || doc?.families || []} noun={noun}
          scope={projectFilter} onScope={setProjectFilter} island={family} onIsland={id => { setFamily(id); send("district", { family: id || null }); }} query={query} onQuery={setQuery}
          sessions={sessions} turn={turn} jobs={projectJobs} apps={projectApps} local={machine === "local"} busy={busy} selected={project?.id ?? null}
          full={exploring} onFull={setExploreFull} message={message} onDismiss={() => setMessage("")} menu={toolsItems} width={paneWidth} onWidth={setPaneWidth}
          onOpen={repo => { setToolsView(null); choose(repo); }} onMenu={(repo, x, y) => setMenu({ project: repo, x, y })} onContinue={session => openSession(session.provider, session.id)}
          onApp={(repo, port) => act("apps", { action: "open", repo: appsOf(repo).find(a => a.running.some(x => x.port === port))?.repo ?? repo.id, port, how: "window" }, `Opening ${repo.name} on :${port}.`)} onAttention={attention}
          onEditIslands={island => setOperation(island ? { kind: "islands", island } : { kind: "islands" })} onGrid={() => onSelect("projects")} />}
        {view === "world" && (project ? projectPane : toolsPane)}
      </div>
      {view === "projects" && catalogReady && <div className={`cw-projects${project || toolsView ? " cw-project-list-layout" : ""}`}><div className="cw-project-browser" ref={el => { if (el && el.scrollTop !== gridScroll.current) el.scrollTop = gridScroll.current; }} onScroll={e => { gridScroll.current = e.currentTarget.scrollTop; }}><div className="cw-toolbar">{filters}{actionCounts}</div>{!away && <YourTurn turn={turn} onSession={machine === "local" ? s => void openSession(s.provider, s.id) : undefined} onProject={openFromTurn} />}<div className="cw-browser-toolbar"><ProjectSearch query={query} setQuery={setQuery} onPick={() => repos[0] && choose(repos[0])} /><span className="cw-muted">{repos.length} {projectFilter === "discontinued" ? "discontinued projects" : projectFilter === "hidden" ? "projects off the map" : "projects on this map"}</span></div><div className="cw-family-tabs"><button aria-pressed={!family} onClick={() => setFamily("")}>All islands</button>{listFamilies.map(f => <button key={f.id} aria-pressed={family === f.id} onContextMenu={e => { e.preventDefault(); setOperation({ kind: "islands", island: f.id }); }} onClick={() => setFamily(f.id)}>{f.name}<small>{f.repos}</small>{f.id === "uncategorized" && !away && placements.length > 0 && <i className="cw-tab-dot" title="Hangar can suggest an island for some of these" />}</button>)}</div>{family === "uncategorized" && !away && <IslandSuggestions groups={placements} names={projectNames} busy={busy} onMove={(island, ids) => void moveToIsland(island, ids)} />}<ProjectGrid repos={repos} islands={doc?.islands || doc?.families || []} machine={machine} jobs={projectJobs} apps={projectApps} sessions={sessions} selected={project?.id ?? null} status={gridStatus} setStatus={setGridStatus} sort={gridSort} setSort={setGridSort} onOpen={repo => choose(repo)} onMenu={(repo, x, y) => setMenu({ project: repo, x, y })} />{doc && !repos.length && <p className="cw-empty">No projects match that search.</p>}</div>{project ? projectPane : toolsPane}</div>}
      {view === "sessions" && <div className="cw-sessions">
        <nav className="cw-family-tabs cw-sessions-tabs" aria-label="Sessions views">
          <button aria-pressed={sessionsTab === "stepback"} onClick={() => setSessionsTab("stepback")}><Undo2 size={15} />Step back</button>
          <button aria-pressed={sessionsTab === "activity"} onClick={() => setSessionsTab("activity")}><GitCommitHorizontal size={15} />Who changed what</button>
          <button aria-pressed={sessionsTab === "history"} onClick={() => setSessionsTab("history")}><Terminal size={15} />Sessions{library && <small>{library.sessions.filter(s => !s.archived && !s.probe).length}</small>}</button>
          <button aria-pressed={sessionsTab === "jobs"} onClick={() => setSessionsTab("jobs")}><Activity size={15} />Hangar jobs{jobs.some(job => running(job) || job.state === "unobserved") && <small className="is-live">{jobs.filter(job => running(job) || job.state === "unobserved").length} running</small>}</button>
          {machine === "local" && <button aria-pressed={sessionsTab === "autopilot"} onClick={() => setSessionsTab("autopilot")}><Play size={15} />Autopilot{autopilotAttention > 0 && <small className="is-live">{autopilotAttention} {autopilotAttention === 1 ? "decision" : "decisions"}</small>}</button>}
        </nav>
        {active && machine === "local" && <AutopilotPanel visible={sessionsTab === "autopilot"} onAttention={setAutopilotAttention} />}
        {sessionsTab === "activity" && <div className={`cw-split ${sessionPick ? "has-pane" : ""}`}>
          <div className="cw-sessions-pane"><ActivityBoard key={`activity-${machine}`} machine={machine} onOpenProject={openProject} picked={sessionPick} onPick={setSessionPick} onLoad={setBoard} /></div>
          {sessionPick && <SidePane className="cw-session-pane" label={sessionPick.session ? "Session details" : "Commit details"} width={paneWidth} onWidth={setPaneWidth}
            expanded={paneExpanded} onExpand={() => setPaneExpanded(v => !v)} onClose={() => { setPaneExpanded(false); setSessionPick(null); }} top={<SessionPaneTop pick={sessionPick} />}>
            <SessionPane key={sessionPick.session || sessionPick.sha || ""} machine={machine} pick={sessionPick} board={board} library={library?.sessions.find(s => s.key === sessionPick.session)}
              repoUrls={Object.fromEntries(flatRepos(doc?.repos || []).map(r => [r.id, r.url]))} busy={busy} onPick={setSessionPick}
              onOpen={machine === "local" ? s => void openSession(s.provider, s.id) : undefined} onContinue={continueSession} />
          </SidePane>}
        </div>}
        {sessionsTab === "jobs" && <div className={`cw-split ${pickedJobRow ? "has-pane" : ""}`}>
          <div className="cw-sessions-pane"><JobsList jobs={jobs} machine={machine} machineName={machineName} liveError={liveError} picked={pickedJobRow?.id || null} onPick={id => { setMessage(""); setPickedJob(id); }} onStart={() => onSelect("projects")} /></div>
          {pickedJobRow && <SidePane className="cw-session-pane jv-pane" label="Job details" width={paneWidth} onWidth={setPaneWidth}
            expanded={paneExpanded} onExpand={() => setPaneExpanded(v => !v)} onClose={() => { setPaneExpanded(false); setPickedJob(null); }} top={<JobTop job={pickedJobRow} />}>
            {jobDetail(pickedJobRow)}
          </SidePane>}
        </div>}
        {sessionsTab === "stepback" && <StepBack key={`stepback-${machine}`} machine={machine} onOpen={machine === "local" ? s => void openSession(s.provider, s.id) : undefined}
          onSessionsChanged={() => { json<SessionLibraryData>(`${prefix}/sessions/library`).then(receiveLibrary).catch(() => { /* the list refreshes on its next visit */ }); }} onCleanUp={() => setSessionsTab("history")} />}
        {sessionsTab === "history" && <SessionLibrary key={machine} machine={machine} data={projectLibrary} error={sessionsError} focus={sessionFocus} onUpdate={receiveLibrary} onContinue={continueSession} onJob={openHandoff} handoffs={handoffs} onOpen={machine === "local" ? s => void openSession(s.provider, s.id) : undefined} />}
      </div>}
    </>
    {menu && <ProjectContextMenu target={menu} local={machine === "local"} apps={(menu.project.members ?? [menu.project]).flatMap(r => apps.find(a => a.repo === r.id) ?? [])} onApp={(repo, body) => void act("apps", { repo, ...body })} onClose={() => setMenu(null)} onOpen={(id, tab) => { const repo = findProject(id); if (repo) choose(repo, tab, id); }} onAttention={(repo, value) => void attention(repo, value)} onFolder={repo => void act("open", { repo, with: "folder" })}
      onSync={project => setSyncing({ project })} onCombine={project => setCombining({ project: project.id })} />}
    {syncing && <SyncDialog key={`${machine}-${syncing.project?.id ?? ""}`} machine={machine} machineName={machineName} only={syncing.project?.name}
      repos={flatRepos(syncing.project ? doc?.repos.filter(r => r.id === syncing.project!.id) ?? [] : visibleProjects).filter(r => r.sites.length).map(r => r.id)}
      onClose={() => setSyncing(null)} onChanged={() => void refreshProjects()} onOpen={id => openFromTurn(id, "repository")} onUncommitted={() => openTools("commit")} />}
    {combining && <ProjectCombine key={`${machine}-${combining.project ?? ""}`} machine={machine} projects={doc?.repos || []} start={combining.project} onClose={() => setCombining(null)}
      onSaved={async (done, id) => { await refreshProjects(); notifyPriorityChange(machine); if (project) setSelected(id); setMessage(done); }} />}
    {removing && <RemoveProjectDialog project={removing} busy={busy} error={removeError} onClose={() => setRemoving(null)} onConfirm={() => void attention(removing, "hidden")} />}
    {reviewing && <ProjectReview key={machine} mode={reviewing} projects={doc?.repos || []} islands={doc?.islands || []}
      machine={machine} onClose={() => setReviewing(null)} onChanged={refreshProjects} onInspect={id => { const repo = findProject(id); if (repo) choose(repo); }} />}
    {pickingPriorities && <ProjectPriorityPicker key={machine} machine={machine} initialScope="projects" onClose={() => setPickingPriorities(false)} />}
    {operation && <WorkspaceOperations key={`${machine}-${operation.kind}-${operation.repo?.id || operation.island || ""}`} panel={operation} machine={machine} machineName={machineName} projects={doc?.repos || []} onClose={() => setOperation(null)} onChanged={refreshProjects} />}
    {composer && repository && <TaskComposer project={repository} machine={machine} machineName={machineName} sessions={repoSessions.filter(s => !s.archived && s.projects.some(p => p.id === repository.id))} initialSession={resume} initialProvider={provider} blocked={jobs.some(j => j.repo === repository.id && (running(j) || j.state === "unobserved"))} onClose={() => setComposer(false)} onSubmit={async body => { const ok = await act("work", { action: "start", repo: repository.id, ...body }); if (ok) { setComposer(false); if (onSessions) setSessionsTab("jobs"); else { enterTab.current = "jobs"; onSelect("sessions"); } } return ok; }} />}
    {inspectJob && (() => { const job = jobs.find(j => j.id === inspectJob); if (!job) return null; return <JobView job={job} machineName={machineName} onClose={() => setInspectJob(null)}>{jobDetail(job)}</JobView>; })()}
  </section></ProjectDirectoryProvider>;
}

/** A job over another view (the map, a project): the same detail as on the Hangar jobs tab, in a dialog. */
function JobView({ job, machineName, onClose, children }: { job: Job; machineName: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="cw-dialog-backdrop"><section className="cw-dialog jv" role="dialog" aria-modal="true" aria-label="Job details"><DialogFocus onClose={onClose} />
    <button className="cw-dialog-close" aria-label="Close job" onClick={onClose}><X size={20} /></button>
    <span className="cw-eyebrow">{machineName} · {job.kind === "architecture" ? "Architecture drawing" : "Coding task"}</span>
    {children}
  </section></div>;
}
function DialogFocus({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current?.parentElement;
    const elements = () => [...(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled),textarea,input,a[href],[tabindex="0"]') ?? [])];
    (dialog?.querySelector<HTMLElement>("textarea,input") || elements()[0])?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close.current(); }
      if (e.key === "Tab") { const list = elements(); const first = list[0], last = list.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } }
    };
    dialog?.addEventListener("keydown", key);
    return () => { dialog?.removeEventListener("keydown", key); previous?.focus(); };
  }, []);
  return <span ref={ref} hidden />;
}
/** What can run in a project and what runs now: open or stop what is running, run what is not. */
const hasApp = (app: Apps) => app.running.length > 0 || app.apps.some(a => a.targets.some(t => t.ok));
function AppSection({ app, name, checked, repo, local, busy, onAction }: { app?: Apps; name?: string; checked: boolean; repo: string; local: boolean; busy: boolean; onAction: (p: string, b: unknown) => Promise<boolean> }) {
  const [sure, setSure] = useState<number | null>(null);
  const live = app?.running || [];
  const targets = (app?.apps || []).flatMap(a => a.targets.filter(t => t.ok).map(t => {
    const job = app?.jobs?.[`${a.dir}:${t.id}`] || {};
    // A target with no known port counts as running while the project has any app listening: never start a second copy.
    const on = (job.state === "running" && !!job.port && live.some(p => p.port === job.port)) || (t.port ? live.some(p => p.port === t.port) : live.length > 0);
    return { a, t, job, on };
  })).filter(x => !x.on);
  const blocked = (app?.apps || []).flatMap(a => a.targets.filter(t => !t.ok).map(t => `${t.label}: ${t.why}`));
  return <><h3>App{name && ` · ${name}`}</h3>
    {live.map(x => <div className="cw-app-line" key={x.port}><span className="cw-led is-live" /><b>:{x.port}</b><small>{x.by === "atlas" ? "Started here" : "Started elsewhere"}</small>{local && <span className="cw-app-acts">
      <button className="cw-pill" disabled={busy} onClick={() => onAction("apps", { action: "open", repo, port: x.port, how: "window" })}><AppWindow size={14} />Open</button>
      <button className="cw-pill is-quiet" disabled={busy} title={x.by === "atlas" ? "Stop it" : "Started outside Hangar, maybe by an agent: press again to stop it"} onClick={() => { if (x.by !== "atlas" && sure !== x.port) { setSure(x.port); return; } setSure(null); void onAction("apps", { action: "stop", repo, port: x.port }); }}><Square size={12} />{sure === x.port ? "Stop it?" : "Stop"}</button></span>}</div>)}
    {targets.map(({ a, t, job }) => <div className="cw-app-line" key={`${a.dir}:${t.id}`}><span className="cw-led" /><b>{t.label}</b><small>{job.state === "starting" ? "Starting…" : job.state === "failed" ? job.message || "Did not start" : a.label}</small>{local && job.state !== "starting" && <span className="cw-app-acts"><button className="cw-pill" disabled={busy} title={t.type === "server" ? "Start it and open it in its own window" : "Start it in a terminal window"} onClick={() => onAction("apps", { action: "start", repo, target: t.id })}><Play size={13} />Run</button></span>}</div>)}
    {!live.length && !targets.length && (app || checked ? <p className="cw-muted">{blocked[0] || "No app found in this project."}</p> : <HangarLoading compact label="Checking what runs here" steps={["Looking for a web or mobile app", "Checking listening ports"]} />)}
    {!local && (live.length > 0 || targets.length > 0) && <p className="cw-tiny">Run and open apps on the machine that has them.</p>}</>;
}
/** One entry point for the map: what it shows on top, history and replay, and island actions. */
function MapMenu({ style, sizeBy, layers, setLayers, history, setHistory, island, onIslands }: { style: string; sizeBy: MapSize; layers: MapLayers; setLayers: (layers: MapLayers) => void; history: boolean; setHistory: (on: boolean) => void; island: string; onIslands: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); setOpen(false); } };
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); window.removeEventListener("keydown", key); };
  }, [open]);
  const changed = LAYER_OPTIONS.some(o => layers[o.id] !== DEFAULT_LAYERS[o.id]);
  const model = worldStyleById(style);
  const relation = style === "constellation" ? "Lines connect projects in the same group."
    : style === "neural" ? "Lines show a shared group or an observed shared topic." : "";
  return <div className="cw-map-menu" ref={ref}>
    <button aria-label="Map options" aria-expanded={open} title="Read this view, show map layers or replay history" aria-pressed={open || history} onClick={() => setOpen(v => !v)}><LayersIcon size={16} />{changed && <i className="cw-map-menu-dot" aria-hidden="true" />}</button>
    {open && <div className="cw-map-menu-panel" role="region" aria-label="Map options">
      <section className="cw-map-key" aria-label="How to read this view">
        <b>{model.name}</b>
        <small>{model.growth}. Size uses {sizeBy === "commits" ? "observed commits" : "repository MB"}. A hollow dot marks a reference size when the measurement is missing.</small>
        {relation && <small>{relation}</small>}
      </section>
      <p>Show on the map</p>
      {LAYER_OPTIONS.map(o => <button key={o.id} aria-pressed={layers[o.id]} onClick={() => setLayers({ ...layers, [o.id]: !layers[o.id] })}><span className="cw-check" aria-hidden="true">{layers[o.id] && <Check size={12} />}</span><span><b>{o.label}</b><small>{o.colors && <span className="cw-swatches">{o.colors.map(c => <i key={c} style={{ background: c }} />)}</span>}{o.hint}</small></span></button>)}
      <hr />
      <button aria-pressed={history} onClick={() => { setHistory(!history); setOpen(false); }}><span className="cw-check" aria-hidden="true">{history ? <Check size={12} /> : <History size={12} />}</span><span><b>History and replay</b><small>Watch projects arrive over time</small></span></button>
      <button onClick={() => { setOpen(false); onIslands(); }}><span className="cw-check" aria-hidden="true"><SlidersHorizontal size={12} /></span><span><b>{island ? `${island} group…` : "Manage groups…"}</b><small>{island ? "Rename, hide or tidy this group" : "Rename, hide, merge or add groups"}</small></span></button>
      {changed && <button className="cw-map-menu-reset" onClick={() => setLayers(DEFAULT_LAYERS)}>Back to the default view</button>}
    </div>}
  </div>;
}
function ProjectSearch({ query, setQuery, onPick, results, onChoose, shortcut }: { query: string; setQuery: (value: string) => void; onPick?: () => void; results?: { repo: Repo; island: string }[]; onChoose?: (repo: Repo) => void; shortcut?: boolean }) {
  // Enter opens the best match, the way a search box is expected to finish; with results, a short list opens under the box.
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = results && query.trim() ? results : [];
  const pick = (repo: Repo) => { onChoose?.(repo); setOpen(false); };
  return <div className="cw-search-wrap"><label className="cw-search"><Search size={16} /><input type="search" value={query} onChange={e => { setQuery(e.target.value); setActive(0); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
    onKeyDown={e => {
      if (list.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); setOpen(true); setActive(i => Math.max(0, Math.min(list.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))); }
      else if (e.key === "Enter" && query.trim()) { e.preventDefault(); if (list[active] && onChoose) pick(list[active].repo); else onPick?.(); }
      else if (e.key === "Escape" && results) { e.preventDefault(); setQuery(""); e.currentTarget.blur(); }
    }} placeholder="Find a project…" aria-label="Find a project" role={results ? "combobox" : undefined} aria-expanded={results ? open && list.length > 0 : undefined} aria-controls={results ? "cw-search-results" : undefined} aria-autocomplete={results ? "list" : undefined} />{shortcut && !query && <kbd aria-hidden="true">/</kbd>}</label>
    {open && list.length > 0 && <ul id="cw-search-results" className="cw-search-results" role="listbox" aria-label="Matching projects">{list.map(({ repo, island }, i) => <li key={repo.id} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onMouseDown={e => { e.preventDefault(); pick(repo); }}><ProjectEmblem id={repo.id} name={repo.name} size={22} /><span><b>{repo.name}</b><small>{island}</small></span></li>)}</ul>}</div>;
}
/** The Projects page: a filter by what is going on, a sort, and cards that show what waits, what runs and who worked on it. */
function ProjectGrid({ repos, islands, machine, jobs, apps, sessions, selected, status, setStatus, sort, setSort, onOpen, onMenu }: {
  repos: Repo[]; islands: { id: string; name: string }[]; machine: string; jobs: Job[]; apps: Pick<Apps, "repo" | "running">[]; sessions: Session[]; selected: string | null;
  status: GridStatus; setStatus: (s: GridStatus) => void; sort: "attention" | "recent" | "name"; setSort: (s: "attention" | "recent" | "name") => void;
  onOpen: (repo: Repo) => void; onMenu: (repo: Repo, x: number, y: number) => void;
}) {
  const agents = useMemo(() => {
    const map = new Map<string, { claude: number; codex: number }>();
    for (const s of sessions) if (!s.archived) for (const p of s.projects) { const a = map.get(p.id) || { claude: 0, codex: 0 }; a[s.provider === "codex" ? "codex" : "claude"]++; map.set(p.id, a); }
    return map;
  }, [sessions]);
  const lefts = useMemo(() => new Map(repos.map(r => [r.id, leftOff(r, sessions)])), [repos, sessions]);
  const runningApp = (r: Repo) => apps.find(a => a.repo === r.id && a.running.length);
  const working = (r: Repo) => jobs.find(j => j.repo === r.id && running(j));
  const test: Record<GridStatus, (r: Repo) => boolean> = { all: () => true, attention: needsYou, running: r => !!runningApp(r) || !!working(r), here: r => !!r.onMachine, github: r => !r.onMachine };
  const counts = Object.fromEntries((Object.keys(test) as GridStatus[]).map(k => [k, repos.filter(test[k]).length])) as Record<GridStatus, number>;
  const seen = (r: Repo) => Date.parse(r.lastActivity || "") || 0;
  const shown = repos.filter(test[status]);
  if (sort === "recent") shown.sort((a, b) => seen(b) - seen(a));
  if (sort === "name") shown.sort((a, b) => a.name.localeCompare(b.name));
  const ago = (t: number) => { if (!t) return "no activity"; const d = Math.floor((Date.now() - t) / 86400000); return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 60 ? `${d}d ago` : `${Math.round(d / 30)} mo ago`; };
  const about = (r: Repo) => (r.meaning?.purpose || r.description || "").replace(/&nbsp;|&#160;/g, " ").trim() || "No description yet.";
  return <>
    <div className="pg-bar">
      <div className="pg-status" role="group" aria-label="Show projects">{([["all", "All"], ["attention", "Needs you"], ["running", "Running"], ["here", "On this machine"], ["github", "GitHub only"]] as const).map(([id, label]) => <button key={id} aria-pressed={status === id} onClick={() => setStatus(id)}>{label}<small>{counts[id]}</small></button>)}</div>
      <SearchPicker compact label="Sort projects" value={sort}
        options={[{ id: "attention", label: "Needs you first", icon: <TriangleAlert size={14} /> },
          { id: "recent", label: "Recently active", icon: <History size={14} /> },
          { id: "name", label: "Name", keywords: "alphabetical" }]}
        onChange={(value) => setSort(value as typeof sort)} />
    </div>
    <div className="pg-grid">{shown.map(repo => {
      const dirty = repo.sites.reduce((n, x) => n + (x.dirty || 0), 0), push = repo.risks?.some(k => k.id === "unpushed" || k.id === "offmap"), pull = repo.risks?.some(k => k.id === "pull");
      const app = runningApp(repo), job = working(repo), a = agents.get(repo.id), left = lefts.get(repo.id);
      const quiet = !dirty && !push && !pull && !repo.openPRs && !app && !job;
      return <div className="pg-wrap" key={repo.id}><button className={`pg-card ${repo.id === selected ? "is-selected" : ""}`} onClick={() => onOpen(repo)} onContextMenu={e => { e.preventDefault(); onMenu(repo, e.clientX, e.clientY); }}>
        <span className="pg-head"><ProjectEmblem id={repo.id} name={repo.name} /><span className="pg-title"><b>{repo.name}</b><small>{islands.find(f => f.id === repo.family)?.name || repo.family}</small></span></span>
        <span className="pg-desc">{about(repo)}</span>
        {left && <span className={`pg-left is-${left.tone}`} title={`${LEFT_LABEL[left.tone]}: ${left.text}`}><b>{LEFT_LABEL[left.tone]}</b><span>{left.text}</span></span>}
        <span className="pg-status-row">
          {job && <span className="pg-pill is-agent">{job.provider === "codex" ? "Codex" : "Claude"} working</span>}
          {app?.running.map(x => <span key={x.port} className="pg-pill is-app">:{x.port}</span>)}
          {dirty > 0 && <span className="pg-pill" style={{ "--c": "#ffb03b" } as CSSProperties}>{dirty} uncommitted</span>}
          {push && <span className="pg-pill" style={{ "--c": "#ff5f52" } as CSSProperties}>to push</span>}
          {pull && <span className="pg-pill" style={{ "--c": "#4aa3ff" } as CSSProperties}>to pull</span>}
          {!!repo.openPRs && <span className="pg-pill" style={{ "--c": "#c084fc" } as CSSProperties}>{repo.openPRs} {repo.openPRs === 1 ? "PR" : "PRs"}</span>}
          {quiet && <span className="pg-quiet">Nothing waiting</span>}
        </span>
        <span className="pg-foot"><span className={`pg-where ${repo.onMachine ? "is-here" : ""}`} title={repo.onMachine ? "On this machine" : "Only on GitHub"}>{repo.onMachine ? "Here" : "GitHub"}</span><span title="Last activity">{ago(seen(repo))}</span>
          {a && <span className="pg-agents" title={`${a.claude} Claude and ${a.codex} Codex sessions`}><i className="is-claude" />{a.claude}<i className="is-codex" />{a.codex}</span>}</span>
      </button><button className="cw-tile-more" aria-label={`More actions for ${repo.name}`} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onMenu(repo, r.left, r.bottom + 4); }}><MoreHorizontal size={17} /></button></div>;
    })}</div>
    {!shown.length && !!repos.length && <p className="cw-empty">No projects here. <button className="cw-text-button" onClick={() => setStatus("all")}>Show all</button></p>}
  </>;
}
/** The Work tab: the whole project first (where you left it, its folders, what runs), with new work, commits and links in
 *  the repository chosen above it when the project has several. */
function ProjectDetail({ project, repository, machine, machineName, launchApps, sessions, jobs, apps, appsChecked, busy, onStart, onClone, onContinue, onAction, onJob, onSelect, activityFocus }: {
  project: Repo; repository: Repo; machine: string; machineName: string; launchApps: LaunchApp[]; sessions: Session[]; jobs: Job[];
  apps: Apps[]; appsChecked: boolean; busy: boolean; onStart: () => void; onClone: () => void;
  onContinue: (session: Session) => void; onAction: (path: string, body: unknown) => Promise<boolean>;
  onJob: (id: string) => void; onSelect: (tab: ConsoleTab) => void; activityFocus?: BoardFocus;
}) {
  const [handoffPending, setHandoffPending] = useState(false);
  const [handoffNotice, setHandoffNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const mainSite = mainCheckoutIndex(repository.sites);
  const local = mainSite >= 0;
  const several = !!project.members;
  const agents = launchApps.filter(app => app.kind === "agent");
  const agent = machine === "local" && local
    ? agents.find(app => app.id === "codex") ?? agents.find(app => app.id === "claude")
    : undefined;
  const left = leftOff(project, sessions);
  const session = machine === "local" && left?.session?.canResume ? left.session : undefined;
  const folderMatch = left?.session?.projects.some(match => match.id === project.id && match.evidence === "working-directory");
  const jobInProgress = jobs.some(job => job.repo === repository.id && (running(job) || job.state === "unobserved"));

  async function handoff(path: "open" | "sessions/resume", body: unknown, label: string) {
    setHandoffPending(true);
    setHandoffNotice(null);
    try {
      await json(`/api/world/local/proxy/${path}`, body);
      setHandoffNotice({ text: label });
    } catch (error) {
      setHandoffNotice({ text: (error as Error).message, error: true });
    } finally {
      setHandoffPending(false);
    }
  }

  return <>
    <div className="cw-inspector-top"><span className="cw-eyebrow">PROJECT / {machineName}</span></div>
    <h2 className="cw-pane-name"><ProjectEmblem id={project.id} name={project.name} size={36} />{project.name}</h2>
    <p className="cw-muted">{project.meaning?.purpose || project.description || "Your project, its code and its recent work."}</p>
    {left && <div className={`cw-left-off is-${left.tone}`}>
      <span>{left.tone === "next" ? "Your next step" : folderMatch ? "Recent session in this folder" : left.tone === "ask" ? "Waiting on you" : "Where you left off"}{left.at && <small>{since(left.at)}</small>}</span>
      <p>{left.text}</p>
      {session && <button className="cw-pill cw-resume-session" disabled={busy || handoffPending} onClick={() => void handoff(
        "sessions/resume", { provider: session.provider, id: session.id }, "Opening the saved session."
      )}>Resume this session <ArrowRight size={13} aria-hidden="true" /></button>}
    </div>}
    {local ? <div className="cw-session-actions">
      {agent && <button className="cw-primary cw-new-session" disabled={busy || handoffPending}
        title={`Open ${agent.name} ${agent.how === "cli" ? "in a terminal " : ""}in ${several ? `${repository.name}’s` : "the project’s"} main folder`}
        onClick={() => void handoff("open", { repo: repository.id, site: mainSite, with: agent.id },
          agent.how === "cli" ? `Opening ${agent.name} in a terminal.` : `Opening a new ${agent.name} session.`
        )}><Plus size={16} aria-hidden="true" /><span>New {agent.name} session{several && <small>{repository.name}</small>}</span></button>}
      <button className="cw-background-task" disabled={busy || handoffPending || jobInProgress}
        title={jobInProgress ? "A Hangar job is already running in this project" : undefined}
        onClick={onStart}>Run background task</button>
    </div> : <div className="cw-clone-prompt"><FolderDown size={18} aria-hidden="true" /><div><b>{several ? `${repository.name} is not` : "Not"} on {machineName} yet</b><small>{repository.sites.length ? "Only secondary checkouts are here. Open the machine with the main checkout." : "Clone it to start coding here."}</small></div>{!repository.sites.length && repository.fullName && <button className="cw-primary" disabled={busy} onClick={onClone}>Clone</button>}</div>}
    {handoffNotice && <p className={`cw-session-notice${handoffNotice.error ? " cw-error" : ""}`} role={handoffNotice.error ? "alert" : "status"}>{handoffNotice.text}</p>}
    {(project.members ?? [project]).map(r => <Checkouts key={r.id} name={several ? r.name : undefined} sites={r.sites} />)}{jobs.filter(running).map(j => <button key={j.id} className="cw-project-row" onClick={() => onJob(j.id)}><Activity size={16} /><span><b>{j.provider} working</b><small>Inspect output</small></span><ArrowRight size={14} /></button>)}{several && apps.some(hasApp) ? apps.filter(hasApp).map(app => <AppSection key={app.repo} app={app} name={project.members!.find(r => r.id === app.repo)?.name} checked={appsChecked} repo={app.repo} local={machine === "local"} busy={busy} onAction={onAction} />)
      : <AppSection key={project.id} app={apps[0]} checked={appsChecked} repo={repository.id} local={machine === "local"} busy={busy} onAction={onAction} />}<PlanQuestLink key={`${machine}-${repository.id}`} machine={machine} repo={repository.id} projectName={project.name} />{machine === "local" && <ProjectMedia key={`media-${repository.id}`} repo={repository.fullName || repository.name} />}{local && <ProjectActivity key={`activity-${machine}-${repository.id}-${activityFocus?.end ?? ""}-${activityFocus?.day ?? ""}`} machine={machine} repo={repository.id} repoUrl={repository.url} end={activityFocus?.end} day={activityFocus?.day} />}<h3>Recent sessions</h3>{sessions.slice(0, 3).map(s => <button className="cw-project-row" key={`${s.provider}-${s.id}`} disabled={!s.canResume || !local || busy} onClick={() => onContinue(s)}><Terminal size={15} /><span><b>{s.provider} · {since(s.updatedAt)}</b><small>{s.summary}</small></span><ArrowRight size={14} /></button>)}{!sessions.length && <p className="cw-muted">No indexed session evidence for this project yet.</p>}<button className="cw-text-button" onClick={() => onSelect("sessions")}>All session history <ArrowRight size={14} /></button>{machine === "local" && local && <button className="cw-text-button" disabled={busy} onClick={() => onAction("open", { repo: repository.id, with: "folder" })}>Open {several ? `the ${repository.name}` : "project"} folder <ArrowRight size={14} /></button>}</>;
}

/** Where the project's code sits on this machine, in plain words: the main folder first, spare worktrees folded together. */
function Checkouts({ sites, name }: { sites: Site[]; name?: string }) {
  if (!sites.length) return name ? <><h3>{name}</h3><p className="cw-muted">Only on GitHub.</p></> : null;
  const state = (s: Site) => [s.dirty ? `${s.dirty} ${s.dirty === 1 ? "file" : "files"} changed` : "", s.ahead ? `${s.ahead} ${s.ahead === 1 ? "commit" : "commits"} not on GitHub` : "", s.behind ? `${s.behind} new on GitHub` : ""].filter(Boolean).join(" · ") || "Up to date";
  const folder = (s: Site) => s.rel.split(/[\\/]/).filter(Boolean).pop() || s.rel;
  const kind: Record<string, string> = { canonical: "Main folder", orphan: "Local-only folder", vendor: "Your clone of their repo", worktree: "Worktree", copy: "Copy", release: "Release folder", derived: "Derived folder", submodule: "Submodule" };
  const isMain = (s: Site) => MAIN_ROLES.includes(s.role);
  const row = (s: Site, i: number) => <div key={i}><b>{isMain(s) ? s.branch || "No branch" : folder(s)}<small>{kind[s.role] || s.role}{isMain(s) ? "" : ` · ${s.branch || "no branch"}`}</small></b><span className={s.dirty || s.ahead ? "has-work" : ""}>{state(s)}</span></div>;
  const main = sites.filter(isMain), busy = sites.filter(s => !isMain(s) && (s.dirty || s.ahead)), spare = sites.filter(s => !isMain(s) && !s.dirty && !s.ahead);
  const spareLabel = spare.every(s => s.role === "worktree") ? `${spare.length} spare ${spare.length === 1 ? "worktree" : "worktrees"} · nothing in ${spare.length === 1 ? "it" : "them"}` : `${spare.length} other ${spare.length === 1 ? "folder" : "folders"} · nothing new in ${spare.length === 1 ? "it" : "them"}`;
  return <>{name && <h3>{name}</h3>}<div className="cw-facts">{main.map(row)}{busy.map(row)}</div>
    {spare.length > 0 && <details className="cw-spare-worktrees"><summary>{spareLabel}</summary><div className="cw-facts">{spare.map(row)}</div></details>}
    {sites.some(s => s.ahead || s.behind) && <p className="cw-tiny">Compared with GitHub at the last fetch.</p>}</>;
}

function Machines({ machines, statuses, onSaved, onSelect }: { machines: Machine[]; statuses: Record<string, MachineStatus>; onSaved: () => void; onSelect: (t: ConsoleTab) => void }) {
  const [name, setName] = useState(""); const [alias, setAlias] = useState(""); const [port, setPort] = useState("18003");
  const [feedback, setFeedback] = useState(""); const [saving, setSaving] = useState(false);
  return <div className="cw-machines"><div className="cw-topology"><div className="cw-topology-center"><Globe2 size={35} /><strong>Your world</strong><small>Projects stay where they live</small></div>{machines.map(node => { const status = statuses[node.id]; return <article className={`cw-machine-node ${status?.error ? "is-offline" : ""}`} key={node.id}><div className="cw-node-line" /><Server size={32} /><h2>{node.name}</h2><span className="cw-status">{status?.error ? "Disconnected" : status ? "Connected" : "Checking"}</span><p>{status?.platform || "Platform not observed"} · {node.id === "local" ? "Local" : node.tailnet ? "Tailscale" : "SSH tunnel"}</p>{status?.error && <p className="cw-tiny" role="status">{status.error}</p>}<div className="cw-node-facts"><span>Project engine<b>{status?.error ? "Unknown" : status?.atlas ? "Online" : "Not responding"}</b></span><span>Last observed<b>{since(status?.observedAt)}</b></span></div>{node.id === "local" ? <button onClick={() => onSelect("services")}>Manage services <ArrowRight size={15} /></button> : <button onClick={async () => { try { await json("/api/fleet", { action: "remove", id: node.id }); onSaved(); } catch (e) { setFeedback((e as Error).message); } }}>Disconnect this entry</button>}</article>; })}</div><MachinesConnect onSaved={onSaved} /><details className="mc-ssh"><summary>Use an SSH tunnel instead</summary><div className="cw-connect-form"><div><span className="cw-eyebrow">WITHOUT TAILSCALE</span><h2>Connect through SSH.</h2><p>Run Hangar on the other machine. Its project engine is included. Open an SSH tunnel using an existing, trusted SSH host alias, then add the forwarded port here.</p><code>ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:{Number(port) || 18003}:127.0.0.1:8003 {alias.replace(/[^a-zA-Z0-9._-]/g, "") || "your-host"}</code><p className="cw-tiny">The SSH client verifies the remote host key. This form does not install software, open firewall ports, or change SSH settings.</p></div><form onSubmit={async e => { e.preventDefault(); setSaving(true); setFeedback(""); try { await json("/api/fleet", { id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), name, port: Number(port), ...(alias ? { sshAlias: alias } : {}) }); setFeedback("Machine connected."); onSaved(); } catch (error) { setFeedback((error as Error).message); } finally { setSaving(false); } }}><label>Machine name<input required value={name} onChange={e => setName(e.target.value)} placeholder="My laptop" maxLength={60} /></label><label>SSH host alias<input value={alias} onChange={e => setAlias(e.target.value)} placeholder="laptop" maxLength={64} /></label><label>Forwarded local port<input type="number" min={1024} max={65535} required value={port} onChange={e => setPort(e.target.value)} /></label><button className="cw-primary" disabled={saving}>{saving ? "Checking connection…" : "Verify & connect"}<ArrowRight size={16} /></button>{feedback && <p role="status">{feedback}</p>}</form></div></details></div>;
}


function FleetModels({ machine, name, onSelect }: { machine: string; name: string; onSelect: (t: ConsoleTab) => void }) {
  const [models, setModels] = useState<Model[]>([]); const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  const [routerUp, setRouterUp] = useState(false);
  const [filter, setFilter] = useState("all"); const [model, setModel] = useState<Model | null>(null); const [prompt, setPrompt] = useState(""); const [answer, setAnswer] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { const c = new AbortController(); setLoading(true); setModels([]); setModel(null); setAnswer(""); setError(""); json<{ models: Model[]; routerUp: boolean }>(`/api/fleet/${machine}/models`, undefined, c.signal).then(d => { setModels(d.models); setRouterUp(d.routerUp); }).catch(e => { if (!c.signal.aborted) setError(e.message); }).finally(() => { if (!c.signal.aborted) setLoading(false); }); return () => c.abort(); }, [machine]);
  return <div className="cw-models"><div className="cw-model-route"><Laptop size={26} /><span>This workspace</span><i /><ArrowRight size={18} /><i /><Server size={26} /><span>{name}<small>Execution machine</small></span><button onClick={() => onSelect("model-settings")}>Local model settings</button></div><div className="cw-family-tabs">{["all", "chat", "image_generation", "audio_speech", "audio_transcription"].map(f => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{{ all: "All models", chat: "Text & code", image_generation: "Images", audio_speech: "Speech", audio_transcription: "Transcription" }[f]}</button>)}</div>{error && <p className="cw-error" role="alert">{error}</p>}{loading && <p className="cw-muted">Reading {name}’s model catalogue…</p>}<div className="cw-model-grid">{models.filter(m => filter === "all" || m.mode === filter).map(m => <article className="cw-model-tile" key={m.id}><Cpu size={23} /><span className={`cw-status ${m.status === "ready" && (m.local || routerUp) ? "is-live" : ""}`}>{!m.local && !routerUp ? "router offline" : m.status.replaceAll("-", " ")}</span><h2>{m.id}</h2><p>{m.target}</p><small>{m.local ? `Local on ${name}` : `Cloud via ${name}`} · {m.mode}</small>{m.detail && <p className="cw-muted">{m.detail}</p>}{!m.local && !routerUp && <p className="cw-muted">AI Router is offline on this machine.</p>}{m.mode === "chat" && <button disabled={m.status !== "ready" || (!m.local && !routerUp)} onClick={() => { setModel(m); setAnswer(""); }}>Use this model <ArrowRight size={15} /></button>}</article>)}</div>{model && <div className="cw-dialog-backdrop"><section className="cw-dialog" role="dialog" aria-modal="true" aria-labelledby="cw-model-title"><DialogFocus onClose={() => !busy && setModel(null)} /><button className="cw-dialog-close" aria-label="Close model prompt" disabled={busy} onClick={() => setModel(null)}><X size={20} /></button><span className="cw-eyebrow">RUN ON {name}</span><h2 id="cw-model-title">{model.id}</h2><label className="cw-input-label">Prompt<textarea autoFocus value={prompt} onChange={e => setPrompt(e.target.value)} maxLength={12000} rows={4} /></label><button className="cw-primary" disabled={busy || !prompt.trim()} onClick={async () => { setBusy(true); setAnswer(""); try { const result = await json<{ content: string }>(`/api/fleet/${machine}/inference`, { model: model.id, prompt }); setAnswer(result.content); } catch (e) { setAnswer((e as Error).message); } finally { setBusy(false); } }}>{busy ? "Model working…" : "Send to model"}<ArrowRight size={15} /></button>{answer && <div className="cw-model-answer" role="status">{answer}</div>}</section></div>}</div>;
}
