import { useState, type ReactNode } from "react";
import { AlertTriangle, Globe, MessageSquare, Rocket, Users } from "lucide-react";
import { age, type Product } from "@/lib/products-shared";
import "./product-surface.css";

export function change(week: number | null, previous: number | null) {
  if (week == null || previous == null || previous === 0) return null;
  return Math.round(((week - previous) / previous) * 100);
}

export const compact = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`);

export function Tile({ icon, value, label, tone, sub, onClick }: { icon: ReactNode; value: string; label: string; tone: string; sub?: ReactNode; onClick?: () => void }) {
  const body = <><span className="pr-tile-icon">{icon}</span><span className="pr-tile-value">{value}</span><span className="pr-tile-label">{label}</span>{sub && <span className="pr-tile-sub">{sub}</span>}</>;
  return onClick ? <button type="button" className={`pr-tile is-${tone}`} onClick={onClick}>{body}</button> : <div className={`pr-tile is-${tone}`}>{body}</div>;
}

export function ProductEmblem({ name, sources, size = 40 }: { name: string; sources: string[]; size?: number }) {
  return <span className="pr-emblem" style={{ width: size, height: size }} aria-hidden="true">
    <Artwork key={sources.join("|")} name={name} sources={sources} size={size} />
  </span>;
}

function Artwork({ name, sources, size }: { name: string; sources: string[]; size: number }) {
  const [tried, next] = useState(0);
  return sources[tried] ? <img src={sources[tried]} alt="" width={size} height={size} loading="lazy" onError={() => next(n => n + 1)} />
    : <b>{name.slice(0, 2).toUpperCase()}</b>;
}

function Stat({ onOpen, ...rest }: { onOpen?: () => void; className: string; title?: string; "aria-label"?: string; children: ReactNode }) {
  return onOpen ? <button type="button" onClick={onOpen} {...rest} /> : <span {...rest} />;
}

type Summary = Pick<Product, "id" | "name" | "domain" | "repos"> & {
  open: number | null; users: number | null; releases: number | null; failed: number | null;
  previous?: number | null; fresh?: number | null; last?: { at: string; state: string } | null;
  publicRepos?: string[]; quiet?: boolean;
};

export function ProductSurface({ product, open, onToggle, starred, star, emblem, end, status, onStat, children }: {
  product: Product | Summary; open: boolean; onToggle: () => void; starred: boolean;
  star?: ReactNode; emblem: ReactNode; end?: ReactNode; status?: ReactNode; children?: ReactNode;
  /** Opens what a number counts. Without it the numbers are part of the card's own button. */
  onStat?: { feedback: () => void; people: () => void; releases: () => void };
}) {
  const phone = !("feedback" in product);
  const p = "feedback" in product ? { ...product, fresh: product.feedback.week, open: product.feedback.open,
    users: product.usage.week, previous: product.usage.previous, last: product.releases.last,
    failed: product.releases.failed, releases: product.releases.week } : product;
  const tone = p.failed ? "fail" : p.fresh ? "new" : p.publicRepos?.length ? "public" : p.quiet ? "quiet" : "calm";
  const delta = change(p.users, p.previous ?? null);
  const { last } = p;
  const titles = "feedback" in product ? [
    `${product.feedback.week} new this week · ${product.feedback.open} open · ${product.feedback.total} ever`,
    product.usage.properties.length ? "Active users this week, from " + product.usage.properties.map(x => x.name).join(", ") : "No Google Analytics property found for this product",
    product.releases.last ? `${product.releases.last.project}: ${product.releases.last.message ?? "released"} (${new Date(product.releases.last.at).toLocaleString()})${p.failed ? " · " + p.failed + " failed this week" : ""}` : "Not on Vercel"
  ] : [];
  const stats = <span className="pr-card-stats">
      <Stat onOpen={onStat?.feedback} className={`pr-stat${p.fresh ? " is-hot" : ""}`} title={titles[0]}>
        <MessageSquare size={14} aria-hidden="true" />
        {p.fresh ? <><b>{p.fresh}</b><span>new</span></> : <b className="is-dim">{p.open || (phone && p.open === 0 ? 0 : "–")}</b>}
        {p.fresh ? (p.open ? <small>{p.open} open</small> : null) : p.open ? <span>open</span> : phone ? <span>reports</span> : null}
      </Stat>
      <Stat onOpen={onStat?.people} className="pr-stat" title={titles[1]} aria-label={phone ? `${p.users ?? "Unknown"} active users this week` : undefined}>
        <Users size={14} aria-hidden="true" />
        {p.users != null ? <b>{compact(p.users)}</b> : <b className="is-dim">–</b>}
        {delta != null ? <small className={delta >= 0 ? "is-up" : "is-down"}>{delta >= 0 ? "▲" : "▼"}{Math.abs(delta)}%</small> : phone ? <span>people</span> : null}
      </Stat>
      <Stat onOpen={onStat?.releases} className={`pr-stat is-release is-${p.failed ? "error" : last?.state ?? "none"}`} title={titles[2]} aria-label={phone ? `${p.releases ?? "Unknown"} ${p.releases === 1 ? "release" : "releases"}, ${p.failed ?? "unknown"} failed` : undefined}>
        {p.failed ? <AlertTriangle size={14} aria-hidden="true" /> : <Rocket size={14} aria-hidden="true" />}
        {last ? <b>{age(last.at)}</b> : <b className="is-dim">–</b>}
        {p.failed ? <small>{p.failed} failed</small> : p.releases != null && p.releases > 1 ? <small>{phone ? p.releases + " releases" : "×" + p.releases}</small> : phone ? <span>{last ? "ago" : "release"}</span> : null}
      </Stat>
    </span>;
  return <article className={`pr-card is-${tone}${open ? " is-open" : ""}${starred ? " is-starred" : ""}`}>
    {star}
    <button type="button" className="pr-card-main" data-product={p.id} aria-expanded={open} onClick={onToggle}>
      <span className="pr-card-head">
        {emblem}
        <span className="pr-card-name"><b>{p.name}</b><small>{p.domain ?? p.repos[0] ?? "No site"}</small></span>
        {!!p.publicRepos?.length && <span className="pr-flag" title={`Public repository: feedback filed in ${p.publicRepos.join(", ")} is public`}><Globe size={13} />Public</span>}
        {end}
      </span>
      {!onStat && stats}
      {status}
    </button>
    {onStat && stats}
    {children}
  </article>;
}
