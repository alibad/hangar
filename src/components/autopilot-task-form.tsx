"use client";

import { useEffect, useMemo, useState } from "react";
import { FileText, FolderGit2, Play, Terminal, X } from "lucide-react";
import { SearchPicker } from "./ui/search-picker";

type Verifier = { id: string; title: string; verify: string[]; repair: boolean };
export type AutopilotProject = { id: string; name: string; path: string; verifiers: Verifier[] };
export type ProjectTask = { project: string; task: string; editable: string[]; verifier: string; base: string };

type FileList = { project: string; base: string; files: string[] };

export default function AutopilotTaskForm({ projects, busy, onStart }: {
  projects: AutopilotProject[];
  busy: boolean;
  onStart: (task: ProjectTask) => Promise<boolean>;
}) {
  const [chosenProject, setProject] = useState(() => projects[0]?.id ?? "");
  const [chosenVerifier, setVerifier] = useState(() => projects[0]?.verifiers[0]?.id ?? "");
  const [task, setTask] = useState("");
  const [editable, setEditable] = useState<string[]>([]);
  const [loaded, setLoaded] = useState<FileList | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  const project = projects.find(item => item.id === chosenProject);
  const projectId = project?.id;
  const verifier = project?.verifiers.find(item => item.id === chosenVerifier);
  const current = loaded?.project === projectId ? loaded : null;
  const files = current?.files;

  useEffect(() => {
    if (!projectId) return;
    const controller = new AbortController();
    async function load(id: string) {
      setError("");
      try {
        const response = await fetch("/api/autopilot?project=" + encodeURIComponent(id), {
          cache: "no-store", signal: controller.signal,
        });
        const responseData = await response.json();
        if (!response.ok) throw new Error(responseData.error || "Could not load the committed files.");
        if (!controller.signal.aborted) setLoaded({ project: id, base: responseData.base, files: responseData.files });
      } catch (cause) {
        if (!controller.signal.aborted) setError((cause as Error).message);
      }
    }
    void load(projectId);
    return () => controller.abort();
  }, [projectId, reload]);

  const fileOptions = useMemo(() => {
    const selected = new Set(editable);
    return (files ?? []).filter(path => !selected.has(path)).map(path => ({
      id: path, label: path.split("/").at(-1) ?? path, detail: path, icon: <FileText size={16} />,
    }));
  }, [editable, files]);

  return (
    <form className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5" aria-label="Start a project task"
      onSubmit={async event => {
        event.preventDefault();
        if (!project || !verifier || !current || !task.trim() || !editable.length || busy) return;
        const queued = await onStart({
          project: project.id, task: task.trim(), editable, verifier: verifier.id, base: current.base,
        });
        if (queued) { setTask(""); setEditable([]); }
      }}>
      <h3 className="font-semibold">Start a project task</h3>
      <div className="grid min-w-0 gap-4 [&>*]:min-w-0 sm:grid-cols-2">
        <SearchPicker label="Project" value={project?.id ?? ""} disabled={busy}
          onChange={id => {
            setProject(id);
            setVerifier(projects.find(item => item.id === id)?.verifiers[0]?.id ?? "");
            setEditable([]);
            setLoaded(null);
          }}
          options={projects.map(item => ({ id: item.id, label: item.name, detail: item.path, icon: <FolderGit2 size={16} /> }))} />
        {project && <SearchPicker label="Verifier" value={verifier?.id ?? ""} disabled={busy} onChange={setVerifier}
          options={project.verifiers.map(item => ({
            id: item.id, label: item.title, detail: item.verify.join(" "), icon: <Terminal size={16} />,
          }))} />}
      </div>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Task</span>
        <textarea required value={task} maxLength={4000} onChange={event => setTask(event.target.value)} disabled={busy}
          rows={4} className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm" />
      </label>
      <div className="space-y-2">
        <SearchPicker label="Add editable file" value="" options={fileOptions} disabled={busy || !current || editable.length >= 20}
          placeholder={current ? "Choose a committed file" : "Loading committed files…"} onChange={path => setEditable(items => [...items, path])} />
        {editable.length > 0 && <ul className="flex flex-wrap gap-2" aria-label="Editable files">
          {editable.map(path => <li key={path} className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-md bg-muted px-2 py-1 text-xs">
            <code className="min-w-0 break-all">{path}</code>
            <button type="button" aria-label={"Remove " + path} className="shrink-0 rounded p-1 hover:bg-background"
              onClick={() => setEditable(items => items.filter(item => item !== path))} disabled={busy}>
              <X size={14} aria-hidden="true" />
            </button>
          </li>)}
        </ul>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || !project || !verifier || !current || !task.trim() || !editable.length}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
          <Play size={15} aria-hidden="true" />Start in worktree
        </button>
        <button type="button" disabled={busy || !project} className="text-xs text-muted-foreground underline"
          onClick={() => { setLoaded(null); setEditable([]); setReload(value => value + 1); }}>Reload project files</button>
        {current && <span className="text-xs text-muted-foreground">Base {current.base.slice(0, 8)}</span>}
      </div>
      <p className="text-xs text-muted-foreground">The worktree starts from the committed revision shown above. {verifier?.repair ? "One repair attempt is enabled." : ""}</p>
    </form>
  );
}
