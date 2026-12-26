"use client";

import { useState } from "react";
import { ChevronRight, CircleAlert, Megaphone, MessageSquare, Radio, Rocket, Star, Users } from "lucide-react";
import { active, attention, productWork, type Activity, type Marketing, type MobileProduct, type Portfolio } from "@/lib/mobile";
import { ProductSurface, Tile, compact } from "@/components/products/product-surface";
import { Emblem, Find, Rows, match, time } from "./marks";

const amount = (n: number | null) => n == null ? "—" : n.toLocaleString();

export function Campaigns({ items, products }: { items: Marketing[]; products?: MobileProduct[] }) {
  return <>{items.map(m => {
    const product = products?.find(p => p.hosts.includes(m.host));
    return <section className="hm-campaign" key={m.host}>
      <div className="hm-site">
        {product ? <Emblem product={product}/> : <span className="hm-mark"><Megaphone /></span>}
        <div><strong>{product?.name ?? m.host}</strong>{product && <small>{m.host}</small>}</div>
      </div>
      {m.drafts != null && <div className="hm-counts" aria-label="Instagram">
        <span><b>{m.drafts}</b>Drafts</span><span><b>{m.scheduled}</b>Scheduled</span><span><b>{m.published}</b>Published</span>
      </div>}
      {m.campaign.map((c, i) => <details key={i}>
        <summary><small>{c.channel} · {c.stage}</small><b>{c.title}</b></summary>
        <p>{c.goal}</p><small>{c.reached} reached · {c.outcomes} outcomes recorded</small>
      </details>)}
    </section>;
  })}</>;
}

export function Products({ data, rows, onOpen }: { data: Portfolio; rows: Activity[]; onOpen: (id: string) => void }) {
  const [q, search] = useState("");
  const [filter, select] = useState<"All" | "Focus" | "Needs you">("All");
  const [open, expand] = useState("");
  const t = data.totals;
  const products = data.products.map(p => {
    const related = productWork(p, rows);
    const review = related.filter(attention).length;
    const moving = related.filter(r => active(r) && !attention(r)).length;
    return { p, related, review, moving };
  }).filter(({ p }) => match(q, p.name, p.island ?? "", ...p.repos, ...p.hosts));
  const lists = {
    All: products,
    Focus: products.filter(({ p }) => p.focused),
    "Needs you": products.filter(({ p, review }) => p.needs || review || p.failed || p.fresh),
  };
  const groups = new Map<string, typeof products>();
  for (const item of lists[filter]) {
    const { p } = item;
    const name = p.island ?? "Portfolio";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(item);
  }
  return <>
    {t && !q && <div className="pr-tiles" aria-label="Last 7 days">
      <Tile tone="new" icon={<MessageSquare size={16} />} value={amount(t.fresh)} label="New feedback" />
      <Tile tone="people" icon={<Users size={16} />} value={t.users == null ? "—" : compact(t.users)} label="People" />
      <Tile tone="release" icon={<Rocket size={16} />} value={amount(t.releases)} label="Releases" />
    </div>}
    {!!t?.failed && <p className="hm-alert"><CircleAlert size={16}/>{t.failed} failed {t.failed === 1 ? "build" : "builds"} this week</p>}
    <Find value={q} set={search} label="Find a product, domain or repo" />
    <div className="pr-filters" role="group" aria-label="Which products">
      {(Object.keys(lists) as (keyof typeof lists)[]).map(name => <button key={name} aria-pressed={filter === name} className={name === "Focus" ? "is-focus" : ""}
        onClick={() => select(name)}>{name === "Focus" && <Star size={14} />}{name}<small>{lists[name].length}</small></button>)}
    </div>
    {filter === "Needs you" && groups.size > 0 && <p className="hm-note">Reviews, failed builds, new feedback, public repos and recently updated products.</p>}
    {[...groups].map(([island, items]) => <section className="hm-island" key={island}>
      <h2>{island} <small>{items.length}</small></h2>
      {items.map(({ p, related, review, moving }) => {
        const expanded = open === p.id;
        const campaigns = data.marketing.filter(m => p.hosts.includes(m.host));
        return <ProductSurface key={p.id} product={p} starred={!!p.starred} open={expanded} onToggle={() => expand(expanded ? "" : p.id)}
          emblem={<Emblem product={p}/>}
          end={<>{p.starred && <Star className="hm-star" size={16} fill="currentColor" aria-label="In focus" />}<ChevronRight className="hm-arrow" size={17} /></>}
          status={!!(review || moving) && <span className="hm-work">
            {!!review && <span className="hm-warn"><CircleAlert size={14}/>{review} to review</span>}
            {!!moving && <span className="hm-on"><Radio size={15}/>{moving} active</span>}
          </span>}>
          {expanded && <div className="hm-detail">
            <p className="hm-note">{p.repos.join(" · ") || "No linked repository"}</p>
            <div className="hm-numbers">{[["People", p.users], ["Releases", p.releases], ["Failed", p.failed], ["Open reports", p.open]].map(([k, v]) =>
              <div key={k}><strong>{amount(v as number | null)}</strong><small>{k}</small></div>)}</div>
            <p className="hm-note">Last 7 days · {time(data.at ?? undefined)} · Dashes mean unavailable.</p>
            {!!related.length && <Rows rows={related} onOpen={onOpen} />}
            {!!campaigns.length && <Campaigns items={campaigns} products={[p]} />}
          </div>}
        </ProductSurface>;
      })}
    </section>)}
    {!groups.size && <p className="hm-empty">No matching products.</p>}
  </>;
}

export function MarketingList({ data }: { data: Portfolio }) {
  const [q, search] = useState("");
  const items = data.marketing.filter(m => match(q, m.host, ...m.campaign.flatMap(c => [c.title, c.channel, c.goal, c.stage]), ...data.products.filter(p => p.hosts.includes(m.host)).map(p => p.name)));
  const saved = items.filter(m => m.campaign.length), others = items.filter(m => !m.campaign.length);
  return <>
    <Find value={q} set={search} label="Find a campaign or domain" />
    {!!saved.length && <h2><Megaphone size={17} />Saved campaigns <small>{saved.reduce((n, m) => n + m.campaign.length, 0)}</small></h2>}
    <Campaigns products={data.products} items={saved} />
    {!!others.length && <h2>Other Instagram sites</h2>}
    <Campaigns products={data.products} items={others} />
    {!items.length && <p className="hm-empty">No matching sites.</p>}
  </>;
}
