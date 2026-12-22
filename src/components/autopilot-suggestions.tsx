"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Eye, RefreshCw } from "lucide-react";

type Suggestion = {
  title: string; project: string; why: string; plan: string; verify: string;
  session: string; provider: string; at: string; request: string; file: string;
  warning: string; head: string; id: string;
};
type Read = {
  at?: string; checked: string; total: number; sources: number; expired: number;
  items: Suggestion[]; busy: boolean; error?: string;
};
type Props = { visible: boolean; request: <T>(body: object, signal?: AbortSignal) => Promise<T> };

const date = (at: string) => new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const button = "inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50";

export default function AutopilotSuggestions({ visible, request }: Props) {
  const [data, setData] = useState<Read>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revision, recheck] = useState(0);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      setLoading(true);
      try {
        const next = await request<Read>({ action: "suggestions" }, controller.signal);
        if (controller.signal.aborted) return;
        setData(next);
        setError("");
        if (next.busy) timer = setTimeout(load, 4000);
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [request, revision, visible]);

  async function refresh() {
    setConfirm(false);
    setLoading(true);
    try {
      await request({ action: "refresh-suggestions" });
      recheck(v => v + 1);
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  return (
    <section aria-label="Autopilot Suggestions" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <div className="space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-semibold">
            <Eye size={17} aria-hidden /> Suggestions {data && <span className="text-muted-foreground">{data.items.length}</span>}
          </h3>
          <div className="flex gap-2">
            <button type="button" disabled={loading || data?.busy} className={button} onClick={() => recheck(v => v + 1)}>
              <RefreshCw size={13} aria-hidden /> Recheck
            </button>
            <button type="button" disabled={loading || data?.busy} aria-expanded={confirm} className={button} onClick={() => setConfirm(v => !v)}>New read</button>
          </div>
        </div>
        <p className="text-sm">Preview only. Open a task to see the evidence, proposed work and success criteria. Nothing here starts a task or sends a notification.</p>
        {data?.at && <p className="text-xs text-muted-foreground">
          Step Back · 7 days ending {date(data.at)} · {data.total} sessions · {data.sources} with eligible requests · Files checked {date(data.checked)}
        </p>}
        {confirm && <div className="space-y-2 rounded-lg bg-muted p-3 text-sm">
          <p>Share excerpts from the last seven days of project sessions, recent replies and local Git summaries with your signed-in Codex reader? This replaces the list with up to ten suggestions.</p>
          <div className="flex gap-2">
            <button type="button" className={button} disabled={loading || data?.busy} onClick={() => void refresh()}>Read with Codex</button>
            <button type="button" className={button} onClick={() => setConfirm(false)}>Cancel</button>
          </div>
        </div>}
        {(error || data?.error) && <p role="alert" className="text-sm text-destructive">{error || data?.error}</p>}
        <div role="status" className="space-y-1 text-xs text-muted-foreground">
          {data?.busy ? <p>Reading recent sessions. Your last preview stays available.</p> : loading && <p>Checking local evidence…</p>}
          {!!data?.expired && <p>{data.expired} hidden because the request expired or the goal was paused or stopped.</p>}
          {data && !data.busy && !data.items.length && <p>No current suggestions. Choose New read to look for recent follow-ups.</p>}
        </div>
      </div>
      {data?.items.map((item, index) => (
        <details key={item.id} className="group border-t border-border open:bg-muted/30">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-muted/60 [&::-webkit-details-marker]:hidden">
            <span className="text-xs tabular-nums text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>
            <span className="min-w-0 flex-1 break-words">
              <span className="block text-xs text-muted-foreground">{item.project}</span>
              <span className="text-sm font-medium">{item.title}</span>
            </span>
            {item.warning && <span className="shrink-0 rounded-md bg-amber-500/10 px-2 py-1 text-xs text-amber-800 dark:text-amber-300">Check first</span>}
            <ChevronDown size={15} aria-hidden className="shrink-0 group-open:rotate-180" />
          </summary>
          <div className="space-y-3 break-words px-4 pb-4 text-sm sm:pl-11">
            {item.warning && <p className="font-medium text-amber-800 dark:text-amber-300">{item.warning}</p>}
            <p><strong>Why now</strong> · {item.why}</p>
            <p><strong>Proposed work</strong> · {item.plan}</p>
            <p><strong>How to verify</strong> · {item.verify}</p>
            <div className="space-y-1 border-l-2 border-border pl-3 text-xs text-muted-foreground">
              <p>{item.provider} · {date(item.at)} · {item.session}</p>
              <p>“{item.request}”</p>
              <p className="break-all">Checked <code>{item.file}</code> · {item.head ? item.head.slice(0, 8) : "Local files only"}</p>
            </div>
          </div>
        </details>
      ))}
    </section>
  );
}
