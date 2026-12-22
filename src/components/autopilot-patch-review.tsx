"use client";

import { useId, useState } from "react";
import { ChevronDown, GitCompareArrows } from "lucide-react";

type Review = {
  base: string;
  fingerprint: string;
  files: string[];
  diff: string;
  project: string;
  targetHead: string | null;
  status: "ready" | "blocked" | "present";
  message?: string;
};

export default function AutopilotPatchReview({ id, request }: {
  id: string;
  request: <T>(body: object) => Promise<T>;
}) {
  const region = useId();
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [applied, setApplied] = useState(false);

  async function load() {
    setBusy(true);
    setError("");
    setReview(null);
    setApplied(false);
    try {
      setReview(await request<Review>({ action: "review-patch", id }));
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!review || review.status !== "ready" || busy || error) return;
    setBusy(true);
    try {
      const result = await request<{status: "applied" | "present"}>({
        action: "apply-patch", id, fingerprint: review.fingerprint, targetHead: review.targetHead,
      });
      setReview({ ...review, status: "present" });
      setApplied(result.status === "applied");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <button type="button" aria-expanded={open} aria-controls={region}
        onClick={() => {
          setOpen(!open);
          if (!open) void load();
        }}
        disabled={busy}
        className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50">
        <GitCompareArrows aria-hidden="true" size={16} /> Review diff
        <ChevronDown aria-hidden="true" size={15} className={open ? "rotate-180" : ""} />
      </button>
      <div id={region} hidden={!open} className="min-w-0 space-y-3 rounded-lg border border-border bg-background p-3">
        {busy && !review && <p role="status" className="text-sm text-muted-foreground">Loading verified diff…</p>}
        {review && <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h5 className="text-sm font-medium">{review.files.length} {review.files.length === 1 ? "changed file" : "changed files"}</h5>
            <p className="text-xs text-muted-foreground">
              {review.project} <code>main</code>{review.targetHead && ` · ${review.targetHead.slice(0, 8)}`}
            </p>
          </div>
          <ul className="space-y-1 text-xs text-muted-foreground">
            {review.files.map(file => <li key={file} className="break-all"><code>{file}</code></li>)}
          </ul>
          <pre tabIndex={0} aria-label="Verified patch diff"
            className="max-h-[28rem] overflow-auto rounded-md border border-border bg-muted text-xs leading-relaxed focus-visible:outline-2 focus-visible:outline-primary">
            {review.diff.replace(/\n$/, "").split("\n").map((line, index) => {
              const color = line.startsWith("+++") || line.startsWith("---") || line.startsWith("@@") || line.startsWith("diff --git")
                ? "text-muted-foreground font-semibold"
                : line.startsWith("+") ? "bg-emerald-500/15 text-foreground"
                : line.startsWith("-") ? "bg-red-500/15 text-foreground" : "";
              return <span key={index} className={`block w-max min-w-full px-2 ${color}`}>{line || " "}</span>;
            })}
          </pre>
          <p role="status" className="text-sm text-muted-foreground">
            {review.status === "ready" && "Apply places the verified changes in your local main checkout as unstaged edits."}
            {review.status === "blocked" && review.message}
            {review.status === "present" && (applied ? "Applied to main as unstaged changes." : "This patch is already in the main checkout.")}
          </p>
        </>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {(review || error) && <div className="flex flex-wrap gap-2">
          {review?.status === "ready" && (
            <button type="button" disabled={busy || !!error} onClick={() => void apply()}
              className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
              {busy ? "Applying…" : "Apply to main"}
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => void load()}
            className="rounded-md border border-border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50">Refresh review</button>
        </div>}
      </div>
    </div>
  );
}
