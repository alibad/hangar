"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, Plus, Star, StarOff } from "lucide-react";
import { byRecentWork, latestProjectSession, mainCheckoutIndex, type SignalSite } from "@/lib/project-signals";
import { ProjectEmblem } from "./project-identity";
import type { LibrarySession } from "./session-library";
import "./focus-projects.css";

type Project = { id: string; name: string; fullName?: string; hidden?: boolean; attention?: string | null; lastActivity?: string; sites: SignalSite[] };
/** Focus can hold dozens of projects, so the panel opens on the ones you worked on last. */
const SHOWN = 3;

export default function FocusProjects<P extends Project>({ projects, sessions, sessionStatus, codex, busy, onOpen, onNew, onResume, onRemove, onEdit }: {
  projects: readonly P[] | undefined;
  sessions: readonly LibrarySession[];
  sessionStatus: "loading" | "ready" | "error";
  codex: "app" | "cli" | undefined;
  busy: boolean;
  onOpen: (id: string) => void;
  onNew: (id: string, site: number) => void;
  onResume: (session: LibrarySession) => void;
  onRemove: (project: P) => void;
  onEdit: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const focused = useMemo(() => byRecentWork((projects ?? []).filter(project => project.attention === "focus" && !project.hidden), sessions), [projects, sessions]);
  const codexSessions = useMemo(() => sessions.filter(session =>
    session.provider === "codex" && session.canResume && session.title.trim()
  ), [sessions]);

  return <section className="focus-projects" aria-labelledby="focus-projects-title">
    <header className="fp-header">
      <h2 id="focus-projects-title">Focus{focused.length > 0 && <small>{focused.length} {focused.length === 1 ? "project" : "projects"}</small>}</h2>
      {focused.length > SHOWN && <button className="fp-more" type="button" aria-expanded={showAll} aria-controls="focus-projects-list" onClick={() => setShowAll(all => !all)}>
        {showAll ? "Show fewer" : `Show all ${focused.length}`}
      </button>}
      <button className="cw-live-chip fp-edit" type="button" disabled={!projects} onClick={onEdit}><Star size={15} aria-hidden="true" />Pick priorities</button>
    </header>
    {!projects ? <p className="fp-state" role="status">Loading your Focus projects…</p>
      : !focused.length ? <p className="fp-state">Nothing in Focus yet. Pick priorities to start or resume work from here.</p>
      : <ul className="fp-list" id="focus-projects-list">
        {(showAll ? focused : focused.slice(0, SHOWN)).map(project => {
          const site = mainCheckoutIndex(project.sites);
          const session = latestProjectSession(project.id, codexSessions);
          return <li className="fp-row" key={project.id}>
            <button className="fp-project" type="button" onClick={() => onOpen(project.id)}>
              <ProjectEmblem id={project.id} name={project.name} size={28} />
              <span>
                <strong>{project.name}</strong>
                <small>{project.sites[site]?.rel ?? "Not on this machine"}</small>
              </span>
            </button>
            <button className="fp-new" type="button" disabled={site < 0 || !codex || busy}
              title={site < 0 ? "Clone this project to start a session here" : codex === "cli" ? "Open Codex in a terminal" : !codex ? "Codex is unavailable" : undefined}
              aria-label={`New Codex session for ${project.name}`}
              onClick={() => onNew(project.id, site)}>
              <Plus size={15} aria-hidden="true" /> New Codex session
            </button>
            {session ? <button className="fp-resume" type="button"
              aria-label={`Resume ${session.title} for ${project.name}`}
              title={session.title} disabled={busy} onClick={() => onResume(session)}>
              <ArrowUpRight size={15} aria-hidden="true" />
              <span><strong>Resume</strong><small>{session.title}</small></span>
            </button> : <span className="fp-session-state">{sessionStatus === "loading" ? "Loading conversation…" : sessionStatus === "error" ? "Conversations unavailable" : "No resumable Codex conversation"}</span>}
            <button className="fp-remove" type="button" disabled={busy} aria-label={`Remove ${project.name} from Focus`} title="Remove from Focus" onClick={() => onRemove(project)}>
              <StarOff size={16} aria-hidden="true" />
            </button>
          </li>;
        })}
      </ul>}
  </section>;
}
