"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, ArrowUpRight } from "lucide-react";
import { groupPage, type GoogleGroups } from "@/lib/google-groups";
import { productArt } from "@/lib/product-art";
import type { Product } from "@/lib/products-shared";
import { ProductEmblem } from "./product-surface";
import "./emails-view.css";

const NO_LOGOS = new Map<string, { id: string; hash?: string }>();
type Answer = { groups?: GoogleGroups; error?: string };

/** Where each app's own emails go: one Google Group per app, the ones without a group first. */
export default function EmailsView({ products }: { products: Product[] }) {
  const [groups, setGroups] = useState<GoogleGroups | null>(null);
  const [error, setError] = useState("");
  // The order stays put while you type: it is set once, when the groups arrive.
  const [order, setOrder] = useState<GoogleGroups>({});
  useEffect(() => {
    fetch("/api/products/groups", { cache: "no-store" }).then((r) => r.json()).then((d: Answer) => {
      if (!d.groups) throw new Error(d.error || "The groups could not be read.");
      setGroups(d.groups); setOrder(d.groups);
    }).catch((e) => setError((e as Error).message));
  }, []);
  async function save(product: string, group: string) {
    const res = await fetch("/api/products/groups", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify({ product, group }) });
    const answer = await res.json() as Answer;
    if (!res.ok || !answer.groups) throw new Error(answer.error || res.statusText);
    setGroups(answer.groups);
    return answer.groups[product] ?? "";
  }
  if (error) return <p className="pr-error"><AlertTriangle size={16} />{error}</p>;
  if (!groups) return null;
  const missing = products.filter((p) => !groups[p.id]).length;
  const rows = [...products].sort((a, b) => Number(!!order[a.id]) - Number(!!order[b.id]) || a.name.localeCompare(b.name));
  return <section className="em" aria-label="Google Group per app">
    <p className="em-sum"><b>{products.length - missing}</b> of {products.length} apps have a Google Group for sign-ups, feedback, errors and reports.</p>
    <ul>{rows.map((p) => <Row key={p.id} product={p} group={groups[p.id] ?? ""} save={save} />)}</ul>
  </section>;
}

function Row({ product: p, group, save }: { product: Product; group: string; save: (product: string, group: string) => Promise<string> }) {
  const [text, setText] = useState(group);
  const [state, setState] = useState<"" | "saving" | "saved" | "failed">("");
  const [problem, setProblem] = useState("");
  const changed = text.trim() !== group;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!changed) return;
    setState("saving"); setProblem("");
    try { setText(await save(p.id, text)); setState("saved"); }
    catch (e) { setProblem((e as Error).message); setState("failed"); }
  }
  return <li className={group ? "" : "is-missing"}>
    <ProductEmblem name={p.name} sources={[p.icon, productArt(p, NO_LOGOS).favicon].filter((src): src is string => !!src)} size={36} />
    <span className="em-name"><b>{p.name}</b><small>{p.domain ?? p.repos[0]?.split("/")[1] ?? ""}</small></span>
    <form onSubmit={submit}>
      <input value={text} onChange={(e) => { setText(e.target.value); setState(""); }} placeholder="No group yet" aria-label={`Google Group for ${p.name}`} autoComplete="off" spellCheck={false} />
      {changed ? <button type="submit" disabled={state === "saving"}>{state === "saving" ? "Saving…" : "Save"}</button>
        : group ? <a href={groupPage(group)} target="_blank" rel="noreferrer" aria-label={`Open the ${p.name} group`}>Open <ArrowUpRight size={14} /></a> : null}
    </form>
    <span className={state === "failed" ? "em-said is-problem" : "em-said"} role="status">{state === "failed" ? problem : state === "saved" && !changed ? "Saved" : ""}</span>
  </li>;
}
