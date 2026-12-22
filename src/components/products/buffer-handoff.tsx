"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { SearchPicker } from "@/components/ui/search-picker";
import type { Campaign } from "@/lib/distribution-campaign-shared";

const endpoint = "/api/products/buffer";
const ideas = "https://publish.buffer.com/ideas";
type Organization = { id: string; name: string };
type BufferRead = { connected: boolean; organizations?: Organization[]; error?: string; campaign?: Campaign };

async function requestBuffer(path = "", body?: Record<string, unknown>): Promise<BufferRead> {
  const response = await fetch(endpoint + path, {
    cache: "no-store",
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify(body) } : {}),
  });
  return await response.json() as BufferRead;
}

export function BufferHandoff({ campaign, onSaved, onTools }: {
  campaign?: Campaign;
  onSaved?: (campaign: Campaign) => void;
  onTools?: () => void;
}) {
  const [state, setState] = useState<BufferRead | null>(null);
  const [organization, setOrganization] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isHandoff = !!campaign;

  useEffect(() => {
    let active = true;
    void requestBuffer(isHandoff ? "?organizations=1" : "").then((next) => {
      if (!active) return;
      setState(next);
      setOrganization(next.organizations?.length === 1 ? next.organizations[0].id : "");
      setError(next.error ?? "");
    }).catch(() => { if (active) setError("Unable to reach Buffer setup."); });
    return () => { active = false; };
  }, [isHandoff]);

  async function save(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const result = await requestBuffer("", body);
      if (result.campaign) onSaved?.(result.campaign);
      if (result.error) setError(result.error);
      else if (body.action === "connect") { setState(result); setKey(""); }
    } catch { setError("Hangar could not confirm this request. Check Buffer Ideas before trying again."); }
    finally { setBusy(false); }
  }

  if (campaign?.bufferIdea) {
    return <div className="pr-buffer-status">
      <p role="status">{campaign.bufferIdea.state === "saved" ? "Saved in Buffer Ideas." : "Check Buffer Ideas for this draft."}</p>
      <a href={ideas} target="_blank" rel="noreferrer">Open Buffer Ideas <ArrowUpRight size={14}/></a>
    </div>;
  }

  if (campaign) return <div className="pr-buffer-status" aria-label="Save in Buffer">
    <h5>Buffer Ideas</h5>
    <p>Send this draft to Buffer. Pick channels, add media, and schedule from there.</p>
    {state?.connected ? <>
      {(state.organizations?.length ?? 0) > 1 && <SearchPicker label="Buffer organization"
        value={organization} options={state.organizations!.map((item) => ({ id: item.id, label: item.name }))}
        onChange={setOrganization} />}
      <button type="button" className="pr-more pr-campaign-primary" disabled={!organization || busy}
        onClick={() => void save({ action: "idea", host: campaign.host, id: campaign.id, revision: campaign.revision, organization })}>
        {busy ? "Saving…" : "Save to Buffer Ideas"}
      </button>
    </> : state && <button type="button" className="pr-more" onClick={onTools}>Connect Buffer</button>}
    {error && <p role="alert">{error}</p>}
  </div>;

  return <article className="pr-distribution-panel pr-tool">
    <div className="pr-tool-title"><h4>Buffer</h4><span>{state && (state.connected ? "Key configured" : "Needs connection")}</span></div>
    <p>Keep social ideas, Instagram and Facebook accounts, and the publishing calendar here.</p>
    <a href={ideas} target="_blank" rel="noreferrer">Open Buffer Ideas <ArrowUpRight size={14}/></a>
    {state && <details>
      <summary>{state.connected ? "Change API key" : "Connect Buffer"}</summary>
      <form className="pr-campaign-form" onSubmit={(event) => { event.preventDefault(); void save({ action: "connect", key }); }}>
        <p>Get a key from <a href="https://publish.buffer.com/settings/api" target="_blank" rel="noreferrer">Buffer API settings</a>, then enter it here.</p>
        <label>Buffer API key<input type="password" required autoComplete="off" value={key} maxLength={2048}
          onChange={(event) => setKey(event.target.value)} /></label>
        <button className="pr-more pr-campaign-primary" disabled={busy || !key.trim()}>{busy ? "Checking…" : state.connected ? "Save API key" : "Connect Buffer"}</button>
      </form>
    </details>}
    {error && <p role="alert">{error}</p>}
  </article>;
}
