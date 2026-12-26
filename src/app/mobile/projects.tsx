"use client";

import { useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ChevronRight, ExternalLink, FolderGit2, GitBranch, Plus, Star } from "lucide-react";
import type { Activity, MobileProduct, Portfolio } from "@/lib/mobile";
import type { PhoneProject } from "@/lib/mobile-ops";
import { age } from "@/lib/products-shared";
import { Emblem, Find, Rows, match } from "./marks";
import { MarketingList, Products } from "./portfolio";
import { Confirm, Segments, Sheet, Skeleton, problem, useCall, useOp } from "./ui";

type View = "projects" | "products" | "marketing";
type Filter = "all" | "changes" | "focus";
const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

export function Projects({ portfolio, portfolioError, rows, onOpen, onTask }: {
  portfolio: Portfolio | null; portfolioError: string; rows: Activity[]; onOpen: (id: string) => void; onTask: (project: string) => void;
}) {
  const [view, show] = useState<View>("projects");
  return <>
    <Segments label="View" value={view} onChange={show} options={[{ id: "projects", label: "Code" }, { id: "products", label: "Products" }, { id: "marketing", label: "Marketing" }]} />
    {view === "projects" ? <Code products={portfolio?.products} rows={rows} onOpen={onOpen} onTask={onTask} />
      : !portfolio ? portfolioError ? <p className="hm-empty">No report available.</p> : <Skeleton />
      : <>{portfolio.errors.map(e => <p key={e} className="hm-note">{e}</p>)}
        {view === "products" ? <Products data={portfolio} rows={rows} onOpen={onOpen} /> : <MarketingList data={portfolio} />}</>}
  </>;
}

function Code({ products, rows, onOpen, onTask }: { products?: MobileProduct[]; rows: Activity[]; onOpen: (id: string) => void; onTask: (project: string) => void }) {
  const { data, error, refresh } = useOp<{ projects: PhoneProject[] }>("projects", undefined, 60000);
  const [q, search] = useState("");
  const [filter, pick] = useState<Filter>("all");
  const [limit, more] = useState(30);
  const [picked, open] = useState("");
  const art = (p: PhoneProject) => products?.find(x => x.repos.some(r => r.toLowerCase() === p.full?.toLowerCase()));
  if (!data) return error ? <p className="hm-empty" role="alert">{error}<br /><button className="hm-more" onClick={() => void refresh()}>Try again</button></p> : <Skeleton rows={5} />;
  const changed = (p: PhoneProject) => p.here && (p.dirty > 0 || !!p.push.length);
  const shown = data.projects.filter(p => match(q, p.name, p.full ?? "", p.about, p.island ?? "") && (filter === "all" || (filter === "focus" ? p.focus : changed(p))));
  const item = data.projects.find(p => p.id === picked);
  return <>
    <Find value={q} set={v => { search(v); more(30); }} label={`Search ${data.projects.length} projects`} />
    <Segments label="Which projects" value={filter} onChange={f => { pick(f); more(30); }} options={[{ id: "all", label: "All" },
      { id: "changes", label: "Changes", count: data.projects.filter(changed).length }, { id: "focus", label: "Focus", count: data.projects.filter(p => p.focus).length }]} />
    {error && <p role="alert" className="hx-error">{error}</p>}
    <div className="hm-list">{shown.slice(0, limit).map(p => <button key={p.id} className="hm-row" onClick={() => open(p.id)}>
      <Emblem product={art(p) ?? { name: p.name }} />
      <span className="hm-center"><b className="hx-one">{p.name}{p.focus && <Star size={13} fill="currentColor" aria-label="In focus" />}</b>
        <span className="hm-caption hx-one">{[p.island, p.at && age(p.at)].filter(Boolean).join(" · ") || p.about}</span></span>
      {p.dirty > 0 && <span className="hx-badge is-warn">{files(p.dirty)}</span>}
      {!!p.push.length && <span className="hx-badge" aria-label="Commits to push"><ArrowUpFromLine size={12} />Push</span>}
      {!p.here && <span className="hx-badge">GitHub</span>}
      <ChevronRight size={17} aria-hidden="true" />
    </button>)}</div>
    {!shown.length && <p className="hm-empty">{filter === "changes" && !q ? "Everything is committed and pushed." : "No matching projects."}</p>}
    {limit < shown.length && <button className="hm-more" onClick={() => more(n => n + 30)}>Show more</button>}
    {item && <Project key={item.id} p={item} product={art(item)} rows={rows} onClose={() => open("")} refresh={refresh} onOpen={onOpen} onTask={onTask} />}
  </>;
}

function Project({ p, product, rows, onClose, onOpen, onTask, refresh }: {
  p: PhoneProject; product?: MobileProduct; rows: Activity[]; onClose: () => void; onOpen: (id: string) => void; onTask: (id: string) => void; refresh: () => Promise<void>;
}) {
  const call = useCall();
  const [asking, ask] = useState<"pull" | "push" | null>(null);
  const [said, say] = useState("");
  const related = rows.filter(r => r.repos.some(x => x.toLowerCase() === p.full?.toLowerCase())).slice(0, 5);
  async function git(action: "pull" | "push") {
    type Result = { results?: { status: string; message: string }[] };
    const { results = [] } = await call<Result>("git", { repo: p.id, action });
    const missed = results.filter(r => !["done", "current"].includes(r.status));
    if (missed.length) throw Error(missed.map(r => r.message).join(" "));
    say(results.map(r => r.message).join(" ") || "Nothing needed to move.");
    await refresh().catch(e => say(problem(e)));
  }
  return <Sheet full title={p.name} sub={p.full ?? undefined} onClose={onClose}
    footer={p.here && <button className="hx-button is-main" onClick={() => onTask(p.id)}><Plus size={18} />New task here</button>}>
    <div className="hx-hero"><Emblem product={product ?? { name: p.name }} /><p>{p.about || "No description."}</p></div>
    {said && <p role="status" className="hx-callout is-good">{said}</p>}
    {p.here ? <>
      <div className="hm-numbers hx-stats"><div><strong>{p.dirty}</strong><small>Uncommitted</small></div><div><strong>{p.ahead}</strong><small>To push</small></div><div><strong>{p.behind}</strong><small>To pull</small></div></div>
      <p className="hm-project"><GitBranch size={16} />{p.branch ?? "No branch"}</p>
      <div className="hx-pair">
        <button className="hx-button" disabled={!p.pull.length} onClick={() => ask("pull")}><ArrowDownToLine size={17} />Pull</button>
        <button className="hx-button" disabled={!p.push.length} onClick={() => ask("push")}><ArrowUpFromLine size={17} />Push</button>
      </div>
    </> : <p className="hx-callout"><FolderGit2 size={17} />Not on this Mac yet. Clone it there to work on it.</p>}
    {(p.url || p.site) && <div className="hx-links">
      {p.site && <a href={p.site} target="_blank" rel="noreferrer noopener"><ExternalLink size={16} />Open site</a>}
      {p.url && <a href={p.url} target="_blank" rel="noreferrer noopener"><FolderGit2 size={16} />GitHub</a>}</div>}
    {!!related.length && <><h2>Agent work</h2><Rows rows={related} onOpen={onOpen} /></>}
    {!!p.commits.length && <><h2>Recent commits</h2><ol>{p.commits.map((c, i) => <li key={i}><small>{age(c.at)} ago</small><p>{c.subject}</p></li>)}</ol></>}
    {asking && <Confirm title={asking === "push" ? "Push to GitHub?" : "Pull from GitHub?"} action={asking === "push" ? "Push" : "Pull"}
      text={asking === "push" ? `This pushes ${p.push.join(", ")}. If ${p.name} deploys by itself, it goes live.` : `This updates ${p.pull.join(", ")} on your Mac.`}
      onYes={() => git(asking)} onClose={() => ask(null)} />}
  </Sheet>;
}
