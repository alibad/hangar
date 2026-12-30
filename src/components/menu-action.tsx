"use client";

import { useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import "./menu-action.css";

/** One line of a menu: what it does in a few words, and under it what happens when you press it. */
export function MenuAction({ icon, label, hint, count, className = "", ...button }: { icon: ReactNode; label: string; hint?: ReactNode; count?: number } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" role="menuitem" {...button} className={`ma ${className}`}>
    <span className="ma-icon" aria-hidden="true">{icon}</span>
    <span className="ma-text"><b>{label}</b>{hint && <small>{hint}</small>}</span>
    {!!count && <span className="ma-count">{count}</span>}
  </button>;
}

/** Up, Down, Home and End move through a menu's lines. */
export function menuKeys(e: KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  e.preventDefault();
  const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  items[e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
}

/** A button that opens a menu under it. It closes when you pick a line, press Escape or click anywhere else. */
export function MenuButton({ label, trigger, className = "", children }: { label: string; trigger: ReactNode; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  // It opens above everything else on the page, so a narrow or scrolled panel can't cut it off. It follows its button when
  // the page scrolls, and closes once the button is out of sight.
  useLayoutEffect(() => {
    const el = menu.current;
    if (!open || !el) return;
    el.showPopover?.();
    const place = () => {
      const at = button.current!.getBoundingClientRect();
      if (at.bottom < 0 || at.top > innerHeight) return setOpen(false);
      const below = innerHeight - at.bottom - 14, above = at.top - 14, up = below < 320 && above > below;
      el.style.left = `${Math.max(8, Math.min(at.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
      el.style.top = up ? "auto" : `${at.bottom + 6}px`;
      el.style.bottom = up ? `${innerHeight - at.top + 6}px` : "auto";
      el.style.maxHeight = `${up ? above : below}px`;
    };
    place();
    el.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const lost = () => { if (document.activeElement instanceof HTMLIFrameElement) setOpen(false); };
    const moved = (e: Event) => { if (e.target !== el) place(); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("scroll", moved, true);
    window.addEventListener("blur", lost);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("scroll", moved, true);
      window.removeEventListener("blur", lost);
      window.removeEventListener("resize", place);
    };
  }, [open]);
  return <div className={`mb ${className}`} ref={box} onKeyDown={e => { if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); button.current?.focus(); } }}>
    <button type="button" ref={button} className="mb-trigger" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(v => !v)}>{trigger}</button>
    {open && <div className="mb-menu" ref={menu} popover="manual" role="menu" aria-label={label} onKeyDown={menuKeys} onClick={e => { if ((e.target as HTMLElement).closest("button")) setOpen(false); }}>{children}</div>}
  </div>;
}

/** A named group of lines inside a menu. */
export const MenuGroup = ({ name, children }: { name: string; children: ReactNode }) => <div className="ma-group" role="group" aria-label={name}><p>{name}</p>{children}</div>;
