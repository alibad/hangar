"use client";

import { ChevronRight, Search, Triangle } from "lucide-react";
import AgentMark from "@/components/agent-mark";
import { ProductEmblem } from "@/components/products/product-surface";
import { active, agents, attention, productWork, type Activity, type Agent, type MobileProduct } from "@/lib/mobile";
import { agentListPreview } from "@/lib/mobile-agent-preview";
import { age } from "@/lib/products-shared";

export const time = (at?: string) => at ? new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
export const match = (q: string, ...parts: string[]) => parts.join(" ").toLowerCase().includes(q.trim().toLowerCase());

export function Mark({ agent }: { agent: Agent }) {
  return <span className={"hm-mark hm-" + agent} aria-hidden="true">{agent === "antigravity" ? <Triangle size={19} /> : <AgentMark agent={agent} />}</span>;
}
export function State({ row }: { row: Activity }) {
  const label = row.state === "working" || row.state === "running" ? "Working" : row.state === "limit" ? "Limit reached"
    : row.state === "needs folder" ? "On your Mac" : row.state === "needs input" ? "Needs you" : row.state === "completed" || row.state === "last seen" ? "Done" : row.state;
  return <span className={"hm-state " + (attention(row) ? "hm-warn" : active(row) ? "hm-on" : "")}>{label}</span>;
}
export function Emblem({ product }: { product: Pick<MobileProduct, "name" | "image"> }) {
  return <ProductEmblem name={product.name} sources={product.image?.startsWith("data:image/webp;base64,") ? [product.image] : []} />;
}
export function WorkMark({ row, products }: { row: Activity; products?: MobileProduct[] }) {
  const product = products?.find(p => p.image && productWork(p, [row]).length);
  if (!product) return <Mark agent={row.agent} />;
  return <span className="hm-workmark"><Emblem product={product} /><Mark agent={row.agent} /></span>;
}
export function Rows({ rows, onOpen, products }: { rows: Activity[]; products?: MobileProduct[]; onOpen: (id: string) => void }) {
  return <div className="hm-list">{rows.map(row =>
    <button key={row.id} className={"hm-row" + (attention(row) ? " is-review" : active(row) ? " is-active" : "")} onClick={() => onOpen(row.id)}>
      <WorkMark row={row} products={products} />
      <span className="hm-center">
        <span className="hm-meta">{agents[row.agent]}<span>·</span>{age(row.at)}<State row={row} /></span>
        <b>{row.transfer ? row.project : row.title}</b>
        <span className="hm-caption">{row.state === "needs folder" ? row.project : row.transfer ? (row.title === row.project ? row.summary : row.title) :
          [row.project !== row.title ? row.project : "", agentListPreview(row, active(row))].filter(Boolean).join(" · ")}</span>
      </span>
      <ChevronRight size={17} aria-hidden="true" />
    </button>)}</div>;
}
export function Find({ value, set, label }: { value: string; set: (q: string) => void; label: string }) {
  return <label className="hm-search"><Search size={17} /><input type="search" placeholder={label} aria-label={label} enterKeyHint="search"
    value={value} onChange={e => set(e.target.value)} /></label>;
}
