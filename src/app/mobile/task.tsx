"use client";

import { useRef, useState } from "react";
import { FolderGit2 } from "lucide-react";
import AgentMark from "@/components/agent-mark";
import { SearchPicker } from "@/components/ui/search-picker";
import type { MobileProduct } from "@/lib/mobile";
import type { MacReport, PhoneProject } from "@/lib/mobile-ops";
import { Composer } from "./composer";
import { Segments, Sheet, Skeleton, useCall, useOp } from "./ui";

const recall = (key: string) => { try { return localStorage.getItem(key) ?? ""; } catch { return ""; } };
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Private browsing. */ } };

export function NewTask({ project, products, onClose, onJob }: { project?: string; products?: MobileProduct[]; onClose: () => void; onJob: (id: string) => void }) {
  const call = useCall();
  const { data, error, refresh } = useOp<{ projects: PhoneProject[] }>("projects");
  const mac = useOp<MacReport>("mac");
  const [agent, pick] = useState<"codex" | "claude">(() => recall("hangar-agent") === "claude" ? "claude" : "codex");
  const [repo, choose] = useState(() => project || recall("hangar-project"));
  const layer = useRef<HTMLDivElement>(null);
  const here = data?.projects.filter(p => p.here) ?? [];
  const chosen = here.find(p => p.id === repo);
  const known = mac.data?.agents.find(a => a.id === agent);
  const name = agent === "codex" ? "Codex" : "Claude";
  const blocked = known && !known.installed ? `${name} is not installed on your Mac.` : known?.signedIn === false ? `${name} is signed out on your Mac. Open a terminal there and sign in first.`
    : mac.data && mac.data.jobs.limit > 0 && mac.data.jobs.running >= mac.data.jobs.limit ? `${mac.data.jobs.running} tasks are already running. Wait for one to finish.` : "";
  return <Sheet full title="New task" onClose={onClose} body={layer} footer={
    <Composer large pictures label="Start" disabled={!chosen || !!blocked} placeholder="What should get done?"
      note={chosen ? <>{name} can edit files in {chosen.name}</> : "Choose a project"}
      send={async (prompt, images) => {
        const { id } = await call<{ id: string }>("task", { provider: agent, repo, prompt, ...(images.length ? { images } : {}) });
        keep("hangar-agent", agent); keep("hangar-project", repo);
        onJob(id);
      }} />}>
    <span className="hx-label">Agent</span>
    <Segments label="Agent" value={agent} onChange={pick} options={[
      { id: "codex", label: "Codex", icon: <span className="hx-agent"><AgentMark agent="codex" /></span> },
      { id: "claude", label: "Claude", icon: <span className="hx-agent hm-claude"><AgentMark agent="claude" /></span> }]} />
    {blocked && <p className="hx-callout" role="status">{blocked}</p>}
    {error && <p role="alert" className="hx-error">{error} <button onClick={() => void refresh()}>Retry</button></p>}
    {data ? <SearchPicker label="Project" value={chosen?.id ?? ""} onChange={choose} portalContainer={layer} options={here.map(p => ({
      id: p.id, label: p.name, detail: [p.full?.split("/")[0], p.branch].filter(Boolean).join(" · "), keywords: [p.full, p.island, p.about].filter(Boolean).join(" "),
      image: products?.find(x => x.image && x.repos.some(r => r.toLowerCase() === p.full?.toLowerCase()))?.image, icon: undefined,
    }))} /> : !error && <Skeleton rows={1} />}
    {chosen && <p className="hm-note hx-line"><FolderGit2 size={15} />{chosen.dirty ? `${chosen.dirty} uncommitted ${chosen.dirty === 1 ? "file" : "files"}` : "No uncommitted files"}{!!chosen.behind && ` · ${chosen.behind} behind`}</p>}
  </Sheet>;
}
