"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, ImagePlus, LoaderCircle, Square, X } from "lucide-react";
import { sendPicture, shrink } from "./media";
import { problem, useCall } from "./ui";

type Picture = { key: string; url: string; blob: Blob };
/** Words and pictures for an agent or a model. The text stays put when sending fails. */
export function Composer({ placeholder, send, pictures = false, disabled, running, onStop, large, label = "Send", start = "", note }: {
  placeholder: string; send: (text: string, images: string[]) => Promise<unknown>; pictures?: boolean; disabled?: boolean;
  running?: boolean; onStop?: () => void; large?: boolean; label?: string; start?: string; note?: ReactNode;
}) {
  const call = useCall();
  const [text, write] = useState(start);
  const [images, attach] = useState<Picture[]>([]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const held = useRef(images);
  held.current = images;
  useEffect(() => () => held.current.forEach(p => URL.revokeObjectURL(p.url)), []);
  useEffect(() => {
    const box = area.current!;
    box.style.height = "auto";
    box.style.height = Math.min(box.scrollHeight, large ? 320 : 150) + "px";
  }, [text, large]);
  const ready = !!text.trim() && !disabled && !busy && !running;
  async function submit() {
    if (!ready) return;
    wait(true); fail("");
    try {
      const ids: string[] = [];
      for (const p of images) ids.push(await sendPicture(call, p.blob));
      await send(text.trim(), ids);
      write(""); attach([]);
      images.forEach(p => URL.revokeObjectURL(p.url));
    } catch (e) { fail(problem(e)); }
    finally { wait(false); }
  }
  return <form className={"hx-composer" + (large ? " is-large" : "")} onSubmit={e => { e.preventDefault(); void submit(); }}>
    {error && <p role="alert" className="hx-error">{error}</p>}
    {!!images.length && <div className="hx-attached">{images.map((p, i) => <span key={p.key}><img src={p.url} alt={"Attached picture " + (i + 1)} />
      <button type="button" aria-label={"Remove picture " + (i + 1)} disabled={busy} onClick={() => { URL.revokeObjectURL(p.url); attach(images.filter(x => x !== p)); }}><X size={14} /></button></span>)}</div>}
    <div className="hx-compose-box">
      <textarea ref={area} rows={large ? 5 : 1} maxLength={7600} aria-label={placeholder} placeholder={placeholder} value={text} disabled={busy}
        onChange={e => write(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(); } }} />
      <div className="hx-compose-row">
        {pictures && <><input ref={file} hidden type="file" accept="image/*" multiple onChange={async e => {
          const chosen = [...e.target.files ?? []].slice(0, 4 - images.length);
          e.target.value = ""; fail("");
          try {
            const added = await Promise.all(chosen.map(async f => { const blob = await shrink(f); return { key: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) }; }));
            attach(now => [...now, ...added].slice(0, 4));
          } catch (x) { fail(problem(x)); }
        }} /><button type="button" className="hm-icon" aria-label="Attach pictures" disabled={busy || images.length >= 4} onClick={() => file.current?.click()}><ImagePlus /></button></>}
        <span className="hx-compose-note">{note}</span>
        {running && onStop ? <button type="button" className="hx-send" aria-label="Stop" onClick={onStop}><Square size={15} fill="currentColor" /></button>
          : <button type="submit" className={"hx-send" + (large ? " is-wide" : "")} aria-label={label} disabled={!ready}>
            {busy ? <LoaderCircle size={19} className="hm-spin" /> : <>{large && label}<ArrowUp size={19} /></>}</button>}
      </div>
    </div>
  </form>;
}
