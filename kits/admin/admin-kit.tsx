"use client";

// The admin experience every app shares: one menu, one search, and one details panel that any number, bar or row opens.
// It brings its own styles (admin-kit.css) and takes its colors from the app. See docs/admin-kit.md.

import {
  createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState,
  type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject,
} from "react";
import { createPortal } from "react-dom";
import "./admin-kit.css";

// ── Icons ───────────────────────────────────────────────────────────────────

const Svg = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const ICON = {
  close: "M18 6 6 18M6 6l12 12",
  back: "M15 18l-6-6 6-6",
  next: "M9 18l6-6-6-6",
  search: "M21 21l-4.3-4.3M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z",
  menu: "M4 6h16M4 12h16M4 18h16",
  fold: "M4 4h16v16H4zM9 4v16M16 9l-3 3 3 3",
  unfold: "M4 4h16v16H4zM9 4v16M13 9l3 3-3 3",
  out: "M7 17 17 7M8 7h9v9",
};

// ── Shared behavior ─────────────────────────────────────────────────────────

const TABBABLE = "a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex='-1'])";

/** While a layer is open: focus stays in it, the page behind doesn't scroll, and focus returns where it was. */
function useLayer(open: boolean, ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const keep = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !ref.current) return;
      const all = [...ref.current.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => el.offsetParent !== null);
      if (!all.length) return;
      const edge = e.shiftKey ? all[0] : all[all.length - 1];
      const inside = ref.current.contains(document.activeElement);
      if (inside && document.activeElement !== edge && !(e.shiftKey && document.activeElement === ref.current)) return;
      e.preventDefault();
      (e.shiftKey ? all[all.length - 1] : all[0]).focus();
    };
    document.addEventListener("keydown", keep);
    return () => {
      document.removeEventListener("keydown", keep);
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, [open, ref]);
}

function useStored(key: string): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    // Read after the first paint, so the server's markup and the browser's agree.
    const id = requestAnimationFrame(() => {
      try { setOn(localStorage.getItem(key) === "true"); } catch { /* Storage can be unavailable. */ }
    });
    return () => cancelAnimationFrame(id);
  }, [key]);
  const set = useCallback((next: boolean) => {
    setOn(next);
    try { localStorage.setItem(key, String(next)); } catch { /* This visit only. */ }
  }, [key]);
  return [on, set];
}

// ── Details: every number opens one of these ────────────────────────────────

export interface Detail {
  title: ReactNode;
  /** What kind of thing this is, above the title: "Signups", "Channel". */
  kicker?: string;
  /** The number that was clicked, repeated large. */
  value?: ReactNode;
  /** One line under the number: what it counts, over which days. */
  sub?: ReactNode;
  /** Where the thing itself lives, when it has a page. */
  link?: { label: string; href: string };
  /** `body` may hold more numbers that open: each goes one level deeper, and Back returns. */
  body?: ReactNode;
}

interface Details {
  open: (detail: Detail) => void;
  /** Close every level, then do something, such as moving to another page of the admin. */
  leave: (then?: () => void) => void;
}

const DetailContext = createContext<Details | null>(null);

export function useDetails(): Details {
  const details = useContext(DetailContext);
  if (!details) throw new Error("useDetails needs a DetailProvider above it.");
  return details;
}

const DEPTH = "admDepth";

/** Holds the panel. Each level is a browser history entry, so the phone's or browser's Back closes one level. */
export function DetailProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<Detail[]>([]);
  const size = useRef(0);
  const after = useRef<(() => void) | null>(null);
  /** On the way back already: a second Escape or click must not go back twice and leave the page. */
  const going = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const positions = useRef<number[]>([]);
  const titleId = useId();

  const cut = useCallback((depth: number) => {
    if (depth >= size.current) return;
    size.current = depth;
    setStack((s) => s.slice(0, depth));
  }, []);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      going.current = false;
      cut(Number((e.state as Record<string, unknown> | null)?.[DEPTH]) || 0);
      const then = after.current;
      after.current = null;
      // Next task: an app's router answers this same event, and would drop a move to another page started here.
      if (then) setTimeout(then);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [cut]);

  const open = useCallback((detail: Detail) => {
    if (scroll.current) positions.current[size.current - 1] = scroll.current.scrollTop;
    size.current += 1;
    window.history.pushState({ ...window.history.state, [DEPTH]: size.current }, "");
    setStack((s) => [...s, detail]);
  }, []);
  const back = useCallback((levels: number) => {
    if (!size.current || going.current) return;
    going.current = true;
    window.history.go(-Math.min(levels, size.current));
  }, []);
  const leave = useCallback((then?: () => void) => {
    if (!size.current) return then?.();
    after.current = then ?? null;
    if (going.current) return;
    going.current = true;
    window.history.go(-size.current);
  }, []);

  const shown = stack[stack.length - 1];
  const isOpen = Boolean(shown);
  useLayer(isOpen, panel);
  useEffect(() => {
    if (!stack.length) return;
    // A new level starts at its top; going back returns to where that level was.
    if (scroll.current) scroll.current.scrollTop = positions.current[stack.length - 1] ?? 0;
    positions.current.length = stack.length - 1;
    panel.current?.focus({ preventScroll: true });
  }, [stack]);
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); back(1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, back]);

  const value = useMemo(() => ({ open, leave }), [open, leave]);
  return (
    <DetailContext.Provider value={value}>
      {children}
      {shown && createPortal(
        <div className="adm-layer adm-detail-layer">
          <button type="button" className="adm-scrim" tabIndex={-1} aria-label="Close details" onClick={() => back(stack.length)} />
          <div ref={panel} className="adm-detail" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
            <header className="adm-detail-bar">
              {stack.length > 1 && (
                <button type="button" className="adm-key" onClick={() => back(1)}><Svg d={ICON.back} /><span>Back</span></button>
              )}
              <ol className="adm-crumbs" aria-label="How you got here">
                {stack.slice(0, -1).map((d, i) => (
                  <li key={i}><button type="button" onClick={() => back(stack.length - 1 - i)}>{d.title}</button></li>
                ))}
              </ol>
              <button type="button" className="adm-key is-close" onClick={() => back(stack.length)}><span>Close</span><Svg d={ICON.close} /></button>
            </header>
            <div ref={scroll} className="adm-detail-scroll">
              <div key={stack.length} className="adm-detail-body">
                <div className="adm-detail-head">
                  {shown.kicker && <p className="adm-kicker">{shown.kicker}</p>}
                  <h2 id={titleId}>{shown.title}</h2>
                  {shown.value !== undefined && <p className="adm-detail-value">{shown.value}</p>}
                  {shown.sub && <p className="adm-detail-sub">{shown.sub}</p>}
                  {shown.link && <a className="adm-link" href={shown.link.href} target="_blank" rel="noreferrer">{shown.link.label}<Svg d={ICON.out} size={15} /></a>}
                </div>
                {shown.body}
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </DetailContext.Provider>
  );
}

// ── What goes in a page or a details panel ──────────────────────────────────

/** Anything that opens details. Without `onOpen` it is plain content, never a button that does nothing. */
export function Openable({ onOpen, label, className = "", children }: {
  onOpen?: () => void; label?: string; className?: string; children: ReactNode;
}) {
  return onOpen
    ? <button type="button" className={`adm-open ${className}`} aria-label={label} onClick={onOpen}>{children}</button>
    : <div className={className}>{children}</div>;
}

export function Section({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children: ReactNode }) {
  return <section className="adm-section"><h3>{title}</h3>{sub && <p>{sub}</p>}{children}</section>;
}

export interface Fact { label: string; value: ReactNode; sub?: ReactNode; onOpen?: () => void }

/** A few numbers side by side; each opens when it has more behind it. */
export function Facts({ facts }: { facts: Fact[] }) {
  return <ul className="adm-facts">{facts.map((f) => (
    <li key={f.label}><Openable onOpen={f.onOpen} className="adm-fact">
      <small>{f.label}</small><b>{f.value}</b>{f.sub && <em>{f.sub}</em>}
      {f.onOpen && <Svg d={ICON.next} size={15} />}
    </Openable></li>
  ))}</ul>;
}

export interface Row {
  key: string; label: ReactNode; sub?: ReactNode; value?: ReactNode; note?: ReactNode;
  /** 0 to 1: draws a bar. */
  part?: number;
  onOpen?: () => void;
  /** Opens a page in a new tab instead of details. */
  href?: string;
}

export function Rows({ rows, empty = "Nothing here yet.", limit = 50 }: { rows: Row[]; empty?: ReactNode; limit?: number }) {
  const [shown, setShown] = useState(limit);
  if (!rows.length) return <p className="adm-empty">{empty}</p>;
  return <>
    <ul className="adm-rows">{rows.slice(0, shown).map((r) => {
      const body = <>
        <span className="adm-row-main"><span className="adm-row-label">{r.label}</span>{r.sub && <small>{r.sub}</small>}</span>
        {(r.value !== undefined || r.note) && <span className="adm-row-value">{r.value !== undefined && <b>{r.value}</b>}{r.note && <small>{r.note}</small>}</span>}
        {(r.onOpen || r.href) && <Svg d={r.href ? ICON.out : ICON.next} size={16} />}
        {r.part !== undefined && <i className="adm-bar" aria-hidden="true"><i style={{ width: r.part > 0 ? `max(4px, ${Math.min(100, r.part * 100)}%)` : 0 }} /></i>}
      </>;
      return <li key={r.key}>{r.href
        ? <a className="adm-row adm-open" href={r.href} target="_blank" rel="noreferrer">{body}</a>
        : <Openable onOpen={r.onOpen} className="adm-row">{body}</Openable>}</li>;
    })}</ul>
    {rows.length > shown && <button type="button" className="adm-more" onClick={() => setShown((n) => n + 100)}>Show {Math.min(100, rows.length - shown)} more of {rows.length - shown}</button>}
  </>;
}

export interface Day { date: string; value: number; /** The part of `value` drawn solid; the rest is faded. */ solid?: number }

const dayName = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en", { day: "numeric", month: "short", timeZone: "UTC" });

/** One bar per day. With `onOpen`, every day that has something opens. */
export function DayBars({ days, unit, onOpen }: { days: Day[]; unit: string; onOpen?: (day: Day) => void }) {
  const top = Math.max(1, ...days.map((d) => d.value));
  if (!days.some((d) => d.value)) return <p className="adm-empty">Nothing in these days.</p>;
  return <div className="adm-days-wrap">
    <div className="adm-days" role="group" aria-label={`${unit} per day`}>{days.map((d) => {
      const solid = d.solid ?? d.value;
      const bar = <span style={{ height: d.value ? `max(4px, ${(100 * d.value) / top}%)` : 0 }}><i style={{ height: d.value ? `${(100 * solid) / d.value}%` : 0 }} /></span>;
      const label = `${dayName(d.date)}: ${d.value.toLocaleString("en")} ${unit}`;
      return onOpen && d.value
        ? <button key={d.date} type="button" className="adm-day" title={label} aria-label={label} onClick={() => onOpen(d)}>{bar}</button>
        : <div key={d.date} className="adm-day" title={label}>{bar}</div>;
    })}</div>
    <p className="adm-days-foot"><span>{dayName(days[0].date)}</span><span>most in a day: {top.toLocaleString("en")}</span><span>{dayName(days[days.length - 1].date)}</span></p>
  </div>;
}

// ── The menu ────────────────────────────────────────────────────────────────

export interface MenuItem {
  key: string; label: string; icon: ReactNode;
  /** One plain line on what is there. Shown in search and on the phone menu. */
  hint?: string;
  keywords?: string;
  /** A live number beside the name. Zero and null show nothing. */
  count?: number | null;
  /** The number needs someone, not just information. */
  alert?: boolean;
  /** Leaves the admin, or is another page: an ordinary link. */
  href?: string;
  external?: boolean;
  /** Present, but not usable here; `hint` says why. */
  dim?: boolean;
}
export interface MenuGroup { label?: string; items: MenuItem[] }
/** With two or more areas the menu gets an icon rail, and shows one area's pages at a time. */
export interface MenuArea { key: string; label: string; icon: ReactNode; groups: MenuGroup[] }

export interface AdminMenuProps {
  areas: MenuArea[];
  active: string;
  onSelect?: (key: string) => void;
  /** The app's mark and name, at the top. Leave out when the app has its own header. */
  brand?: ReactNode;
  footer?: ReactNode;
  /** Open the app's own search instead of the menu's. */
  onSearch?: () => void;
  /** More things search can find: people, cities, reports. */
  find?: (query: string) => Found[];
  /** Keys of the pages that get a place in the phone's bottom bar when there is a single area. */
  phone?: string[];
  storageKey?: string;
}
export interface Found { key: string; label: ReactNode; hint?: ReactNode; icon?: ReactNode; run: () => void }

const itemsOf = (area: MenuArea) => area.groups.flatMap((g) => g.items);
const waiting = (items: MenuItem[]) => items.reduce((n, i) => n + (i.alert ? i.count ?? 0 : 0), 0);

/** Dispatch on window to open the menu's search from anywhere, such as an app's own header. */
export const SEARCH_EVENT = "adm:search";

export function AdminMenu(props: AdminMenuProps) {
  const { areas, active, onSelect, brand, footer, onSearch, find, phone = [], storageKey = "admin-menu-folded" } = props;
  const [folded, setFolded] = useStored(storageKey);
  const [searching, setSearching] = useState(false);
  const [sheet, setSheet] = useState<string | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const rail = areas.length > 1;
  const current = areas.find((a) => itemsOf(a).some((i) => i.key === active)) ?? areas[0];
  const panelArea = areas.find((a) => a.key === peek) ?? current;
  const search = useCallback(() => { setSheet(null); if (onSearch) onSearch(); else setSearching(true); }, [onSearch, setSheet, setSearching]);

  useEffect(() => {
    if (onSearch) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSheet(null); setSearching((v) => !v); }
    };
    const onAsk = () => setSearching(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(SEARCH_EVENT, onAsk);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(SEARCH_EVENT, onAsk); };
  }, [onSearch]);
  useEffect(() => {
    if (!peek) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPeek(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [peek]);

  const choose = (item: MenuItem) => { setSheet(null); setPeek(null); setSearching(false); if (!item.href) onSelect?.(item.key); };
  const link = (item: MenuItem, hints = false) => <MenuLink key={item.key} item={item} active={item.key === active} hints={hints} onChoose={() => choose(item)} />;
  const groups = (area: MenuArea, hints = false) => area.groups.map((g, i) => (
    <div key={g.label ?? i} className="adm-menu-group">{g.label && <p>{g.label}</p>}{g.items.map((item) => link(item, hints))}</div>
  ));
  const openArea = (area: MenuArea) => {
    const items = itemsOf(area);
    if (items.length === 1) return choose(items[0]);
    // An open menu just turns to that area; a folded one shows it over the page.
    setPeek(peek === area.key ? null : area.key);
  };

  const all = areas.flatMap(itemsOf);
  const bar = rail ? [] : phone.map((key) => all.find((i) => i.key === key)).filter((i): i is MenuItem => !!i).slice(0, 4);
  const sheetAreas = sheet === "all" ? areas : areas.filter((a) => a.key === sheet);

  return <>
    {folded && peek && <button type="button" className="adm-peek-scrim" tabIndex={-1} aria-label="Close menu" onClick={() => setPeek(null)} />}
    <aside className={`adm-menu${rail ? " has-rail" : ""}${folded ? " is-folded" : ""}${peek ? " is-peeking" : ""}`}>
      {rail && <nav className="adm-rail" aria-label="Areas">
        {areas.map((area) => {
          const n = waiting(itemsOf(area));
          return <button key={area.key} type="button" className="adm-rail-item" aria-current={area === current ? "true" : undefined}
            aria-pressed={area === panelArea && (!folded || !!peek)} onClick={() => openArea(area)}>
            <span className="adm-rail-icon">{area.icon}{n > 0 && <i aria-label={`${n} waiting`}>{n > 99 ? "99+" : n}</i>}</span><span>{area.label}</span>
          </button>;
        })}
      </nav>}
      <div className="adm-menu-panel">
        {brand && <div className="adm-brand">{brand}</div>}
        <button type="button" className="adm-search-button" onClick={search} aria-label="Search"><Svg d={ICON.search} size={16} /><span>Search</span><kbd>Ctrl K</kbd></button>
        <nav className="adm-menu-list" aria-label={rail ? panelArea.label : "Admin"}>
          {rail && <h2>{panelArea.label}</h2>}
          {groups(panelArea)}
        </nav>
        {footer && <div className="adm-menu-foot">{footer}</div>}
      </div>
      <button type="button" className="adm-fold" aria-expanded={!folded} aria-label={folded ? "Open the menu" : "Fold the menu"} title={folded ? "Open the menu" : "Fold the menu"}
        onClick={() => { setPeek(null); setFolded(!folded); }}><Svg d={folded ? ICON.unfold : ICON.fold} /></button>
    </aside>

    <nav className="adm-bottom" aria-label="Admin">
      {rail ? areas.map((area) => {
        const items = itemsOf(area), n = waiting(items);
        return <button key={area.key} type="button" aria-current={area === current ? "true" : undefined} aria-haspopup={items.length > 1 ? "dialog" : undefined}
          onClick={() => (items.length === 1 ? choose(items[0]) : setSheet(area.key))}>
          <span className="adm-rail-icon">{area.icon}{n > 0 && <i>{n > 99 ? "99+" : n}</i>}</span><span>{area.label}</span></button>;
      }) : <>
        {bar.map((item) => <MenuLink key={item.key} item={item} active={item.key === active} bar onChoose={() => choose(item)} />)}
        <button type="button" aria-haspopup="dialog" aria-current={bar.some((i) => i.key === active) ? undefined : "true"} onClick={() => setSheet("all")}>
          <span className="adm-rail-icon"><Svg d={ICON.menu} size={20} />{waiting(all.filter((i) => !bar.includes(i))) > 0 && <i>{waiting(all.filter((i) => !bar.includes(i)))}</i>}</span><span>Menu</span></button>
      </>}
    </nav>
    {sheet && <Sheet title={sheet === "all" ? "Menu" : sheetAreas[0]?.label ?? "Menu"} onClose={() => setSheet(null)} onSearch={search}>
      {sheetAreas.map((area) => <div key={area.key}>{groups(area, true)}</div>)}
      {sheet === "all" && footer && <div className="adm-menu-foot">{footer}</div>}
    </Sheet>}
    {searching && <SearchBox areas={areas} find={find} onChoose={choose} onClose={() => setSearching(false)} />}
  </>;
}

/** For an app that already has its own bar across the top: a search button for that bar, and on a phone a button that opens every page. */
export function BarMenu({ areas, active, find, onSelect, brand = "Menu" }: Pick<AdminMenuProps, "areas" | "active" | "find" | "onSelect"> & { brand?: string }) {
  const [searching, setSearching] = useState(false);
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSheet(false); setSearching((v) => !v); }
    };
    const onAsk = () => setSearching(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(SEARCH_EVENT, onAsk);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(SEARCH_EVENT, onAsk); };
  }, []);
  const choose = (item: MenuItem) => { setSheet(false); setSearching(false); if (!item.href) onSelect?.(item.key); };
  return <>
    <div className="adm-bar-menu">
      <button type="button" className="adm-bar-search" onClick={() => setSearching(true)} aria-label="Search" title="Search (Ctrl K)"><Svg d={ICON.search} size={17} /><kbd>Ctrl K</kbd></button>
      <button type="button" className="adm-bar-open" aria-haspopup="dialog" onClick={() => setSheet(true)}><Svg d={ICON.menu} size={18} /><span>Menu</span></button>
    </div>
    {sheet && <Sheet title={brand} onClose={() => setSheet(false)} onSearch={() => { setSheet(false); setSearching(true); }}>
      {areas.flatMap((area) => area.groups.map((g, i) => <div key={`${area.key}-${i}`} className="adm-menu-group">{g.label && <p>{g.label}</p>}
        {g.items.map((item) => <MenuLink key={item.key} item={item} active={item.key === active} hints onChoose={() => choose(item)} />)}</div>))}
    </Sheet>}
    {searching && <SearchBox areas={areas} find={find} onChoose={choose} onClose={() => setSearching(false)} />}
  </>;
}

function MenuLink({ item, active, hints = false, bar = false, onChoose }: { item: MenuItem; active: boolean; hints?: boolean; bar?: boolean; onChoose: () => void }) {
  const count = item.count ? (item.count > 999 ? `${Math.floor(item.count / 1000)}k` : String(item.count)) : "";
  const body = bar
    ? <><span className="adm-rail-icon">{item.icon}{item.alert && count && <i>{count}</i>}</span><span>{item.label}</span></>
    : <><span className="adm-item-icon">{item.icon}</span><span className="adm-item-text">{item.label}{hints && item.hint && <small>{item.hint}</small>}</span>
      {count && <b className={item.alert ? "is-alert" : ""}>{count}</b>}{item.external && <Svg d={ICON.out} size={14} />}</>;
  const props = {
    className: bar ? undefined : `adm-item${item.dim ? " is-dim" : ""}`, "aria-current": active ? ("page" as const) : undefined,
    title: bar || hints ? undefined : item.hint ? `${item.label}: ${item.hint}` : item.label,
  };
  return item.href
    ? <a {...props} href={item.href} {...(item.external ? { target: "_blank", rel: "noreferrer" } : {})} onClick={onChoose}>{body}</a>
    : <button type="button" {...props} onClick={onChoose}>{body}</button>;
}

function Sheet({ title, onClose, onSearch, children }: { title: string; onClose: () => void; onSearch: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(true, ref);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(<div className="adm-layer">
    <button type="button" className="adm-scrim" tabIndex={-1} aria-label="Close menu" onClick={onClose} />
    <div ref={ref} className="adm-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
      <header><h2>{title}</h2><button type="button" className="adm-key" onClick={onSearch}><Svg d={ICON.search} /><span>Search</span></button>
        <button type="button" className="adm-key is-close" onClick={onClose}><span>Close</span><Svg d={ICON.close} /></button></header>
      <div className="adm-sheet-list">{children}</div>
    </div>
  </div>, document.body);
}

function SearchBox({ areas, find, onChoose, onClose }: { areas: MenuArea[]; find?: (query: string) => Found[]; onChoose: (item: MenuItem) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  useLayer(true, ref);
  useEffect(() => input.current?.focus(), []);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const pages: Found[] = areas.flatMap((area) => area.groups.flatMap((g) => g.items.map((item) => ({ area, group: g.label, item }))))
    .filter(({ area, group, item }) => { const text = `${item.label} ${item.hint ?? ""} ${item.keywords ?? ""} ${area.label} ${group ?? ""}`.toLowerCase(); return words.every((w) => text.includes(w)); })
    .map(({ item }) => ({ key: `page-${item.key}`, label: item.label, hint: item.hint, icon: item.icon,
      run: () => { onChoose(item); if (item.href) { if (item.external) window.open(item.href, "_blank", "noopener"); else window.location.assign(item.href); } } }));
  const more = words.length && find ? find(query.trim()).slice(0, 12) : [];
  const shown = [...pages, ...more];
  const at = Math.min(cursor, Math.max(0, shown.length - 1));
  const run = (found?: Found) => { if (!found) return; onClose(); found.run(); };
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if (e.key === "Enter") { e.preventDefault(); run(shown[at]); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(0, Math.min(shown.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)));
      setCursor(next);
      list.current?.querySelectorAll("[role=option]")[next]?.scrollIntoView({ block: "nearest" });
    }
  };
  const option = (f: Found, i: number) => (
    <button key={f.key} id={`adm-found-${i}`} type="button" role="option" aria-selected={i === at} tabIndex={-1} onMouseMove={() => setCursor(i)} onClick={() => run(f)}>
      <span className="adm-item-icon">{f.icon ?? <Svg d={ICON.next} size={16} />}</span><span className="adm-item-text">{f.label}{f.hint && <small>{f.hint}</small>}</span>
    </button>
  );
  const stop = (e: ReactMouseEvent) => { if (e.target === e.currentTarget) onClose(); };
  return createPortal(<div className="adm-layer adm-search-layer" role="presentation" onMouseDown={stop}>
    <div ref={ref} className="adm-search" role="dialog" aria-modal="true" aria-label="Search the admin">
      <div className="adm-search-field"><Svg d={ICON.search} /><input ref={input} value={query} onChange={(e) => { setQuery(e.target.value); setCursor(0); }} onKeyDown={onKey}
        placeholder={find ? "Find a page, a person, a number…" : "Find a page…"} role="combobox" aria-expanded="true" aria-controls="adm-found" aria-activedescendant={shown.length ? `adm-found-${at}` : undefined} aria-label="Search the admin" />
        <button type="button" className="adm-key is-close" onClick={onClose}><span>Close</span><Svg d={ICON.close} /></button></div>
      <div ref={list} id="adm-found" className="adm-found" role="listbox" aria-label="Results">
        {pages.length > 0 && more.length > 0 && <p>Pages</p>}{pages.map(option)}
        {more.length > 0 && <p>Records</p>}{more.map((f, i) => option(f, pages.length + i))}
        {!shown.length && <p className="adm-empty">Nothing matches “{query}”.</p>}
      </div>
    </div>
  </div>, document.body);
}
