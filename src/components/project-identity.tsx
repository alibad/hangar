"use client";

import { createContext, useContext, useState, type CSSProperties, type ReactNode } from "react";
import { logoTone } from "@/lib/logo-tone";
import "./project-identity.css";

/** One way to show a project wherever Hangar mentions it: its logo, its name and, where there is room, one line on what
 *  it is for. The workspace fills the directory from the world document; views only pass an id and the name they have. */
export type ProjectInfo = { id: string; name: string; logo?: string; purpose?: string; island?: string;
  /** For a repository of a project that has several: the project and the repository, for views that show one repository. */
  repoLabel?: string };
type Directory = { projects: Map<string, ProjectInfo>; open?: (id: string) => void };
const ProjectDirectory = createContext<Directory>({ projects: new Map() });

export function ProjectDirectoryProvider({ projects, open, children }: { projects: Map<string, ProjectInfo>; open?: (id: string) => void; children: ReactNode }) {
  return <ProjectDirectory.Provider value={{ projects, open }}>{children}</ProjectDirectory.Provider>;
}
/** The parts of the world document a directory needs. */
type WorldRepo = { id: string; name: string; family: string; description?: string; meaning?: { purpose?: string }; sites: { logo?: { hash: string } | null; repo?: string }[]; members?: WorldRepo[] };
type WorldDoc = { repos: WorldRepo[]; islands?: { id: string; name: string }[]; families?: { id: string; name: string }[] };

/** Logo, name, purpose and island for every project in the world document, as each view shows them. */
export function projectDirectory(doc: WorldDoc | null | undefined, machine: string) {
  const islands = doc?.islands || doc?.families || [];
  const logoOf = (r: WorldRepo) => {
    const site = r.sites.find(s => s.logo);
    return site && `/api/world/${machine}/proxy/logo?repo=${encodeURIComponent(site.repo ?? r.id)}&v=${encodeURIComponent(site.logo!.hash)}`;
  };
  return new Map<string, ProjectInfo>((doc?.repos || []).flatMap(r => {
    const info = { id: r.id, name: r.name, purpose: r.meaning?.purpose || r.description || undefined, island: islands.find(f => f.id === r.family)?.name, logo: logoOf(r) };
    // Every repository of a project shows as the project, wherever it is named.
    return (r.members ?? [r]).map((one): [string, ProjectInfo] => [one.id, { ...info, id: one.id, ...(r.members ? { repoLabel: `${r.name} · ${one.name}` } : {}) }]);
  }));
}

export const useProject = (id?: string | null) => useContext(ProjectDirectory).projects.get(id || "");
/** What to call one repository: its own name, or the project's and its own when the project has several. */
export const useRepoLabel = () => { const { projects } = useContext(ProjectDirectory); return (id: string, name: string) => projects.get(id)?.repoLabel ?? name; };
export const useOpenProject = () => useContext(ProjectDirectory).open;

type Tone = "ink" | "chalk" | "";
const tones = new Map<string, Tone>();
/** Whether a logo has no background of its own and is nearly all dark (ink) or nearly all light (chalk). */
function toneOf(img: HTMLImageElement): Tone {
  const known = tones.get(img.src);
  if (known !== undefined) return known;
  let tone: Tone = "";
  try {
    const canvas = document.createElement("canvas"), size = canvas.width = canvas.height = 24;
    const paint = canvas.getContext("2d", { willReadFrequently: true })!;
    paint.drawImage(img, 0, 0, size, size);
    tone = logoTone(paint.getImageData(0, 0, size, size).data);
  } catch { /* A picture from another site can't be read: it keeps the plain tile. */ }
  tones.set(img.src, tone);
  return tone;
}

/** The project's own logo when it has one, otherwise its first letters on a tile. */
export function ProjectEmblem({ id, name, logo, size = 32 }: { id?: string | null; name: string; logo?: string; size?: number }) {
  const known = useProject(id);
  const source = logo ?? known?.logo ?? "";
  const [failed, setFailed] = useState("");
  const [tone, setTone] = useState<{ source: string; tone: Tone }>({ source: "", tone: "" });
  return <span className={`project-emblem ${source && failed !== source && tone.source === source && tone.tone ? `is-${tone.tone}` : ""}`} style={{ "--pe-size": `${size}px` } as CSSProperties} aria-hidden="true">
    {source && failed !== source ? <img src={source} alt="" loading="lazy" width={size} height={size} onLoad={e => { const next = toneOf(e.currentTarget); if (next || tone.tone) setTone({ source, tone: next }); }} onError={() => setFailed(source)} /> : (known?.name || name).slice(0, 2).toUpperCase()}
  </span>;
}

/** Logo and name, with one line on what the project is for when `detail` is set. A link to the project only when
 *  asked (`link`) and the workspace can open it; inside another button it stays plain. */
export function ProjectBadge({ id, name, detail = false, size = "sm", link = false, children }: { id?: string | null; name: string; detail?: boolean; size?: "xs" | "sm" | "md"; link?: boolean; children?: ReactNode }) {
  const known = useProject(id), open = useOpenProject();
  const label = known?.name || name;
  const line = detail ? known?.purpose || known?.island || "" : "";
  const body = <><ProjectEmblem id={id} name={label} size={{ xs: 16, sm: 22, md: 30 }[size]} /><span className="pb-text"><b>{label}</b>{line && <small title={line}>{line}</small>}</span>{children}</>;
  if (link && open && known) return <button type="button" className={`project-badge is-${size} is-link`} title={`Open ${label}`} onClick={event => { event.stopPropagation(); open(known.id); }}>{body}</button>;
  return <span className={`project-badge is-${size}`} title={detail ? undefined : known?.purpose || undefined}>{body}</span>;
}

/** Several projects in a line of small text: the first few with their marks, then how many more. */
export function ProjectList({ projects, max = 2, empty = "No project" }: { projects: { id: string; name: string }[]; max?: number; empty?: string }) {
  if (!projects.length) return <span className="project-list is-empty">{empty}</span>;
  return <span className="project-list">{projects.slice(0, max).map(p => <ProjectBadge key={p.id} id={p.id} name={p.name} size="xs" />)}{projects.length > max && <span className="pl-more">+{projects.length - max}</span>}</span>;
}
