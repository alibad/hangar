"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, Play } from "lucide-react";
import AutopilotPatchReview from "./autopilot-patch-review";
import AutopilotSuggestions from "./autopilot-suggestions";
import AutopilotTaskForm, { type AutopilotProject, type ProjectTask } from "./autopilot-task-form";

type Workflow = { id: string; title: string; repo: string; task: string };
type Receipt = { exitCode: number; fingerprint: string; files: string[]; output: string };
type Run = {
  id: string; title: string; state: keyof typeof STATES; head: string; attempts: number;
  receipt: Receipt | null; decision: string | null; acknowledged: string | null;
  project?: string; verifier?: string; worktree?: string | null; hasPatch?: boolean;
};
type Snapshot = { workflows: Workflow[]; projects?: AutopilotProject[]; runs: Run[]; inbox: string[]; supported: boolean };

const STATES = {
  queued: "Queued", coding: "Implementing", verifying: "Verifying", repairing: "Repairing",
  verified: "Verified", decision: "Needs a decision",
} as const;

async function request<T>(body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/autopilot", {
    method: body ? "POST" : "GET", cache: "no-store", signal,
    headers: body ? { "Content-Type": "application/json", "X-Hangar": "1" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Autopilot is unavailable.");
  return result;
}

export default function AutopilotPanel({ visible, onAttention }: { visible: boolean; onAttention: (count: number) => void }) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ key: string; id: string } | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const next = await request<Snapshot>(undefined, abort.signal);
        if (!abort.signal.aborted) {
          setData(next);
          onAttention(next.inbox.length);
          setLoadError("");
        }
      } catch (error) {
        if (!abort.signal.aborted) setLoadError((error as Error).message);
      } finally {
        if (!abort.signal.aborted) timer = setTimeout(refresh, 2000);
      }
    }
    void refresh();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [onAttention]);

  async function act(body: object) {
    setBusy(true);
    setActionError("");
    try {
      await request(body);
      pending.current = null;
      try {
        const next = await request<Snapshot>();
        setData(next);
        onAttention(next.inbox.length);
      } catch {
        // The request succeeded. The regular refresh will read its receipt.
      }
      return true;
    } catch (error) {
      setActionError((error as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function start(body: { action: "start"; workflow: string } | ({ action: "start-project" } & ProjectTask)) {
    const key = JSON.stringify(body);
    if (pending.current?.key !== key) {
      pending.current = { key, id: crypto.randomUUID().replaceAll("-", "") };
    }
    return act({ ...body, request: pending.current.id });
  }

  const active = data?.runs.some(run => run.state !== "verified" && run.state !== "decision") ?? false;
  const projects = data?.projects ?? [];
  const inbox = data?.runs.filter(run => data.inbox.includes(run.id)) ?? [];

  return (
    <section hidden={!visible} aria-label="Autopilot" className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-6">
      <header>
        <h2 className="text-xl font-semibold">Autopilot</h2>
        <p className="mt-1 text-sm text-muted-foreground">Only decisions appear in the inbox. Verified results stay in run history.</p>
      </header>
      {loadError && <p className="text-sm text-muted-foreground">{loadError}</p>}
      {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
      <section aria-label="Decision inbox" className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h3 className="font-semibold">Decision inbox</h3>
        <p role="status" className="text-sm text-muted-foreground">
          {inbox.length ? `${inbox.length} ${inbox.length === 1 ? "decision needs" : "decisions need"} your attention.` : "No decisions waiting."}
        </p>
        {inbox.map(run => (
          <div key={run.id} className="space-y-2 rounded-lg border border-border p-3">
            <h4 className="flex items-center gap-2 font-medium"><CircleAlert size={16} aria-hidden="true" />{run.title}</h4>
            <p className="text-sm">{run.decision}</p>
            {run.receipt?.output && <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-2 text-xs">{run.receipt.output}</pre>}
            <button type="button" disabled={busy} onClick={() => void act({ action: "acknowledge", id: run.id })}
              className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50">Acknowledge</button>
          </div>
        ))}
      </section>
      <AutopilotSuggestions visible={visible} request={request} />
      {projects.length > 0 && <AutopilotTaskForm projects={projects} busy={busy || active}
        onStart={task => start({ action: "start-project", ...task })} />}
      {data?.supported && !projects.length && (
        <p className="text-sm text-muted-foreground">Approve a local verifier in autopilot-projects.json to start a project task.</p>
      )}
      {data && (data.workflows.length > 0 || !data.supported) && <section aria-label="Configured workflows" className="space-y-3">
        <h3 className="font-semibold">Configured workflows</h3>
        {!data.supported && <p className="text-sm text-muted-foreground">Autopilot runs on macOS and Linux.</p>}
        {data?.workflows.map(workflow => (
          <div key={workflow.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
            <div className="min-w-0 flex-1">
              <h4 className="font-medium">{workflow.title}</h4>
              <p className="mt-1 break-words text-sm text-muted-foreground">{workflow.task}</p>
              <p className="mt-1 text-xs text-muted-foreground">{workflow.repo} · Codex</p>
            </div>
            <button type="button" aria-label={`Run ${workflow.title}`} disabled={busy || active} onClick={() => void start({ action: "start", workflow: workflow.id })}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
              <Play size={15} aria-hidden="true" />Run
            </button>
          </div>
        ))}
      </section>}
      <section aria-label="Run history" className="space-y-3">
        <h3 className="font-semibold">Run history</h3>
        {data && !data.runs.length && <p className="text-sm text-muted-foreground">No runs yet.</p>}
        {data?.runs.map(run => (
          <article key={run.id} className="space-y-2 rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="break-words font-medium">{run.title}</h4>
              <span className="text-sm">{run.state === "coding" && !run.attempts ? "Preparing worktree" : STATES[run.state]}</span>
            </div>
            <p className="text-xs text-muted-foreground">{run.project && `${run.project} · `}{run.verifier && `${run.verifier} · `}Base {run.head.slice(0, 8)} · {run.attempts} {run.attempts === 1 ? "attempt" : "attempts"}</p>
            {run.worktree && !run.hasPatch && <p className="break-all text-xs text-muted-foreground">Worktree <code>{run.worktree}</code></p>}
            {run.hasPatch && <AutopilotPatchReview id={run.id} request={request} />}
            {run.decision && <p className="text-sm text-muted-foreground">{run.decision}{run.acknowledged ? " Acknowledged." : ""}</p>}
            {run.receipt && <details className="text-sm">
              <summary className="cursor-pointer">Verification receipt · exit {run.receipt.exitCode}</summary>
              <div className="mt-2 space-y-2 break-words text-xs text-muted-foreground">
                <p>Checkout fingerprint {run.receipt.fingerprint}</p>
                <p>{run.receipt.files.length ? run.receipt.files.join(", ") : "No tracked file changes."}</p>
                {run.hasPatch && run.worktree && <p>Worktree <code>{run.worktree}</code></p>}
                {run.receipt.output && <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-2">{run.receipt.output}</pre>}
              </div>
            </details>}
          </article>
        ))}
      </section>
    </section>
  );
}
