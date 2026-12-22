"use client";

import { useState } from "react";
import { ArrowRight, ArrowRightLeft, Copy } from "lucide-react";
import "./claude-handoff.css";

type Preview = { project: string; branch: string; changes: number; folder: string; prompt: string; fingerprint: string };
type Source = { job: string } | { session: string };

type Requester = (path: "handoff", options: RequestInit) => Promise<Response>;
async function send<T>(request: Requester, source: Source, fingerprint?: string): Promise<T> {
  const response = await request("handoff", {
    method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", "X-Hangar": "1" },
    body: JSON.stringify({ ...source, action: fingerprint ? "start-handoff" : "preview-handoff", fingerprint }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not prepare this handoff.");
  return data;
}

type Props = {
  source: Source; blocked: boolean; onJob: (id: string) => void; continued?: string;
};

export default function ClaudeHandoff({ machine, ...props }: Props & { machine: string }) {
  return <HandoffReview {...props} request={(_, init) => fetch(`/api/world/${machine}/proxy/work`, init)} />;
}

export function HandoffReview({ source, blocked, onJob, continued, mobile = false, request }: Props & {
  request: Requester; mobile?: boolean;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  async function advance() {
    if (blocked || pending) return;
    setError(""); setPending(true); setCopied(false);
    try {
      if (!preview) setPreview(await send<Preview>(request, source));
      else onJob((await send<{ id: string }>(request, source, preview.fingerprint)).id);
    } catch (e) {
      setPreview(null);
      setError((e as Error).message);
    } finally { setPending(false); }
  }
  return <section className="ch-transfer" aria-label="Claude to Codex handoff">
    <strong><ArrowRightLeft size={16} aria-hidden="true" />Claude reached a limit</strong>
    {continued ? <button type="button" onClick={() => onJob(continued)}>View Codex job <ArrowRight size={14} /></button> : <>
      {preview ? <>
        <p><b>{preview.project}</b> · {preview.branch} · {preview.changes} changed {preview.changes === 1 ? "file" : "files"}</p>
        <code>{preview.folder}</code>
        <p>Check the excerpts for private details and make sure Claude has stopped. Codex can edit this folder. Hangar will send this prompt when you continue.</p>
        <pre tabIndex={0} aria-label="Prompt for Codex">{preview.prompt}</pre>
      </> : <p>Review a short prompt for a fresh Codex session in the same checkout. No new worktree.</p>}
      {blocked && <p role="status">{mobile ? "Check the connection and wait for active work in this project to finish." : "Wait for active work in this project to finish."}</p>}
      {error && <p className="cw-error" role="alert">{error}</p>}
      <div>
        <button type="button" className="cw-primary" disabled={pending || blocked} onClick={advance}>
          {pending ? preview ? "Starting Codex…" : "Checking folder…" : preview ? "Continue in Codex" : "Review handoff"}<ArrowRight size={14} />
        </button>
        {preview && <>
          <button type="button" disabled={pending} onClick={async () => {
            try { await navigator.clipboard.writeText(preview.prompt); setCopied(true); setError(""); }
            catch { setError("Select and copy the prompt above."); }
          }}><Copy size={14} />{copied ? "Copied" : "Copy prompt"}</button>
          <button type="button" disabled={pending} onClick={() => { setPreview(null); setError(""); }}>Cancel</button>
        </>}
      </div>
    </>}
  </section>;
}
