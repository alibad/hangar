"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, PinOff, Plus } from "lucide-react";
import type { ProjectPin } from "@/lib/pinned-projects";
import { latestProjectSession, mainCheckoutIndex, type SignalSite } from "@/lib/project-signals";
import { workspaceResponse } from "@/lib/workspace-response";
import { ProjectEmblem } from "./project-identity";
import type { LibrarySession } from "./session-library";
import { SearchPicker } from "./ui/search-picker";
import "./pinned-projects.css";

type Project = ProjectPin & { fullName?: string; description?: string; sites: SignalSite[] };
const endpoint = "/api/pinned-projects";

export default function PinnedProjects({ projects, sessions, sessionStatus, codex, busy, onOpen, onNew, onResume }: {
  projects: readonly Project[] | undefined;
  sessions: readonly LibrarySession[];
  sessionStatus: "loading" | "ready" | "error";
  codex: "app" | "cli" | undefined;
  busy: boolean;
  onOpen: (id: string) => void;
  onNew: (id: string, site: number) => void;
  onResume: (session: LibrarySession) => void;
}) {
  const [pins, setPins] = useState<ProjectPin[]>();
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const changes = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal, cache: "no-store" })
      .then(workspaceResponse<ProjectPin[]>)
      .then(setPins)
      .catch((error: Error) => { if (!controller.signal.aborted) setLoadError(error.message); });
    return () => controller.abort();
  }, [loadAttempt]);

  const available = useMemo(() => new Map(projects?.flatMap(project => {
    const site = mainCheckoutIndex(project.sites);
    return site < 0 ? [] : [[project.id, { project, site }] as const];
  })), [projects]);
  const options = useMemo(() => {
    const pinned = new Set(pins?.map(pin => pin.id));
    return [...available.values()]
      .filter(({ project }) => !pinned.has(project.id))
      .map(({ project, site }) => ({
        id: project.id,
        label: project.name,
        detail: project.sites[site].rel,
        keywords: [project.fullName, project.description].filter(Boolean).join(" "),
        icon: <ProjectEmblem id={project.id} name={project.name} size={26} />,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [available, pins]);
  const codexSessions = useMemo(() => sessions.filter(session =>
    session.provider === "codex" && session.canResume && session.title.trim()
  ), [sessions]);

  function change(action: "pin" | "unpin", pin: ProjectPin) {
    changes.current = changes.current.then(async () => {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Hangar": "1" },
          body: JSON.stringify({ action, id: pin.id, name: pin.name }),
        });
        setPins(await workspaceResponse<ProjectPin[]>(response));
        setNotice({ message: `${action === "pin" ? "Pinned" : "Unpinned"} ${pin.name}.` });
      } catch (error) {
        setNotice({ message: (error as Error).message, error: true });
      }
    });
  }

  return <section className="pinned-projects" aria-labelledby="pinned-projects-title">
    <header className="pp-header">
      <h2 id="pinned-projects-title">Pinned projects</h2>
      <SearchPicker label="Pin a project" placeholder="Pin a project" compact value="" options={options}
        disabled={!pins || !options.length} onChange={id => {
          const picked = available.get(id);
          if (picked) change("pin", picked.project);
        }} />
    </header>
    {loadError ? <p className="pp-state" role="alert">{loadError} <button type="button" onClick={() => {
      setLoadError("");
      setLoadAttempt(attempt => attempt + 1);
    }}>Retry</button></p>
      : !pins || !projects ? <p className="pp-state" role="status">Loading pinned projects…</p>
      : pins.length === 0 ? <p className="pp-state">{options.length ? "Pin a project to start or resume work from here." : "No projects with a main checkout on this machine."}</p>
      : <ul className="pp-list">
        {pins.map(pin => {
          const checkout = available.get(pin.id);
          const name = checkout?.project.name ?? pin.name;
          const session = checkout && latestProjectSession(pin.id, codexSessions);
          return <li className="pp-row" key={pin.id}>
            <button className="pp-project" type="button" disabled={!checkout} onClick={() => onOpen(pin.id)}>
              <ProjectEmblem id={pin.id} name={name} size={28} />
              <span>
                <strong>{name}</strong>
                <small>{checkout?.project.sites[checkout.site].rel ?? "Checkout unavailable"}</small>
              </span>
            </button>
            <button className="pp-new" type="button" disabled={!checkout || !codex || busy}
              title={codex === "cli" ? "Open Codex in a terminal" : !codex ? "Codex is unavailable" : undefined}
              aria-label={`New Codex session for ${name}`}
              onClick={() => checkout && onNew(pin.id, checkout.site)}>
              <Plus size={15} aria-hidden="true" /> New Codex session
            </button>
            {session ? <button className="pp-resume" type="button"
              aria-label={`Resume ${session.title} for ${name}`}
              title={session.title} disabled={busy} onClick={() => onResume(session)}>
              <ArrowUpRight size={15} aria-hidden="true" />
              <span><strong>Resume</strong><small>{session.title}</small></span>
            </button> : <span className="pp-session-state">{sessionStatus === "loading" ? "Loading conversation…" : sessionStatus === "error" ? "Conversations unavailable" : "No resumable Codex conversation"}</span>}
            <button className="pp-unpin" type="button" aria-label={`Unpin ${name}`} title={`Unpin ${name}`} onClick={() => change("unpin", pin)}>
              <PinOff size={16} aria-hidden="true" />
            </button>
          </li>;
        })}
      </ul>}
    {notice && <p className={notice.error ? "pp-state cw-error" : "sr-only"} role={notice.error ? "alert" : "status"}>{notice.message}</p>}
  </section>;
}
