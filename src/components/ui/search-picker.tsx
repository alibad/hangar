"use client";

import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown, Loader2, Search, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import "./search-picker.css";

export type PickerOption = {
  id: string;
  label: string;
  detail?: string;
  keywords?: string;
  image?: string | null;
  icon?: ReactNode;
};

function normalize(text: string) {
  return text.normalize("NFKD").toLowerCase().replace(/\p{Diacritic}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function matchesPickerOption(option: PickerOption, query: string) {
  const target = normalize([option.label, option.detail, option.id, option.keywords].filter(Boolean).join(" "));
  return normalize(query).split(" ").every((token) => target.includes(token));
}

export function PickerMark({ option }: { option: PickerOption }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (option.icon) return <span className="sp-mark" aria-hidden="true">{option.icon}</span>;
  return <span className="sp-mark" aria-hidden="true">
    {option.image && broken !== option.image
      ? <img src={option.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(option.image ?? null)} />
      : option.label.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => Array.from(word)[0]).join("").toUpperCase()}
  </span>;
}

export function SearchPicker({ label, value, options, onChange, disabled, compact, placeholder, suggest, portalContainer }: {
  label: string;
  value: string;
  options: PickerOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  compact?: boolean;
  placeholder?: string;
  suggest?: (query: string, signal: AbortSignal) => Promise<string[]>;
  portalContainer?: RefObject<HTMLElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [related, setRelated] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const request = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const selected = options.find((item) => item.id === value) ?? null;
  const shown = related ? related.flatMap((id) => options.find((item) => item.id === id) ?? []) : options.filter((item) => matchesPickerOption(item, query));

  useEffect(() => () => request.current?.abort(), []);

  function resetSuggestions() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setRelated(null);
    setNotice("");
  }

  async function ask() {
    if (!suggest || !query.trim() || busy) return;
    resetSuggestions();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const ids = await suggest(query.trim(), controller.signal);
      if (controller.signal.aborted) return;
      const known = [...new Set(ids)].filter((id) => options.some((item) => item.id === id));
      setRelated(known.length ? known : null);
      setNotice(known.length ? "ChatGPT suggestions. Pick an app to open it." : "ChatGPT found no related apps.");
    } catch (error) {
      if (!controller.signal.aborted) setNotice((error as Error).message || "ChatGPT is unavailable. Search is still available.");
    } finally {
      if (!controller.signal.aborted) { setBusy(false); input.current?.focus(); }
    }
  }

  return <div className={compact ? "sp-field sp-compact" : "sp-field"}>
    {!compact && <span className="sp-label">{label}</span>}
    <Combobox.Root<PickerOption> items={options} filteredItems={shown} autoHighlight
      value={selected} inputValue={query} open={open} disabled={disabled}
      itemToStringLabel={(option) => option.label} isItemEqualToValue={(a, b) => a.id === b.id}
      onOpenChange={(next) => { setOpen(next); setQuery(""); resetSuggestions(); }}
      onInputValueChange={(next) => { setQuery(next); resetSuggestions(); }}
      onValueChange={(option) => { if (option && option.id !== value) onChange(option.id); }}>
      <Combobox.Trigger className="sp-trigger" aria-label={selected ? `${label}: ${selected.label}` : label} type="button">
        {selected && <PickerMark option={selected} />}
        <span className="sp-text"><strong>{selected?.label ?? placeholder ?? `Choose ${label.toLowerCase()}`}</strong>
          {!compact && selected?.detail && <small>{selected.detail}</small>}
        </span>
        <ChevronDown className="sp-chevron" size={16} />
      </Combobox.Trigger>
      <Combobox.Portal container={portalContainer}>
        <Combobox.Positioner side="bottom" align="end" sideOffset={7} collisionPadding={12} className="sp-positioner">
          <Combobox.Popup className="sp-popup" initialFocus={input}>
            <div className="sp-search">
              <Search size={17} aria-hidden="true" />
              <Combobox.Input ref={input} aria-label={`Search ${label.toLowerCase()} options`}
                onKeyDownCapture={(event) => {
                  // Pasting can bypass Base UI's character-key highlight. Only resolve an unambiguous result.
                  if (event.key !== "Enter" || event.nativeEvent.isComposing || !query.trim() ||
                      shown.length !== 1 || event.currentTarget.getAttribute("aria-activedescendant")) return;
                  event.preventDefault();
                  event.stopPropagation();
                  setOpen(false);
                  setQuery("");
                  resetSuggestions();
                  if (shown[0].id !== value) onChange(shown[0].id);
                }}
                placeholder={`Search ${label.toLowerCase()} options…`} maxLength={180} />
            </div>
            {notice && <p className="sp-notice" role="status">{notice}</p>}
            <Combobox.Empty className="sp-empty">No matching options.</Combobox.Empty>
            <Combobox.List className="sp-list" aria-label={`${label} options`}>
              {(option: PickerOption) => <Combobox.Item key={option.id} value={option} className="sp-option">
                <PickerMark option={option} />
                <span className="sp-text"><strong>{option.label}</strong>{option.detail && <small>{option.detail}</small>}</span>
                <Combobox.ItemIndicator className="sp-indicator"><Check size={17} aria-hidden="true" /></Combobox.ItemIndicator>
              </Combobox.Item>}
            </Combobox.List>
            {suggest && <div className="sp-assist">
              <button type="button" onClick={() => void ask()} disabled={busy || !query.trim()}>
                {busy ? <Loader2 size={15} className="sp-spin" /> : <Sparkles size={15} />}
                {busy ? "Finding related apps…" : "Ask ChatGPT"}
              </button>
              <small>Searches public app names and domains</small>
            </div>}
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  </div>;
}
