import { useEffect, useState } from "react";
import { uploadPart } from "@/lib/mobile-ops";
import { useCall, problem } from "./ui";

/** Files travel in parts over the same private link as everything else, then live in memory only. */
export type Loaded = { url: string; type: string; blob: Blob };
export function useMedia(id: string | null) {
  const call = useCall();
  const [file, show] = useState<Loaded | null>(null);
  const [progress, report] = useState(0);
  const [error, fail] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    show(null); report(0); fail("");
    if (!id) return;
    const gone = new AbortController();
    let made = "";
    (async () => {
      const bytes: Uint8Array<ArrayBuffer>[] = [];
      let type = "";
      for (let part = 0, parts = 1; part < parts; part++) {
        const reply = await call<{ type: string; parts: number; data: string }>("media", { id, part }, { signal: gone.signal });
        if (gone.signal.aborted) return;
        ({ parts, type } = reply);
        bytes.push(Uint8Array.from(atob(reply.data), c => c.charCodeAt(0)));
        report((part + 1) / parts);
      }
      const blob = new Blob(bytes, { type });
      made = URL.createObjectURL(blob);
      show({ url: made, type, blob });
    })().catch(e => { if (!gone.signal.aborted) fail(problem(e)); });
    return () => { gone.abort(); if (made) URL.revokeObjectURL(made); };
  }, [call, id, attempt]);
  return { file, progress, error, retry: () => retry(n => n + 1) };
}

/** Small pictures arrive a few at a time, in reading order, and are kept while the app is open. */
const pictures = new Map<string, string>();
export function usePosters(ids: string[]) {
  const call = useCall();
  const [, redraw] = useState(0);
  const wanted = ids.join(" ");
  useEffect(() => {
    let gone = false;
    (async () => {
      const missing = wanted.split(" ").filter(id => id && !pictures.has(id));
      for (let i = 0; i < missing.length && !gone; i += 6) {
        const { posters } = await call<{ posters: Record<string, string> }>("posters", { ids: missing.slice(i, i + 6) });
        for (const [id, src] of Object.entries(posters)) pictures.set(id, src);
        if (!gone) redraw(n => n + 1);
      }
    })().catch(() => { /* The card keeps its icon. */ });
    return () => { gone = true; };
  }, [call, wanted]);
  return pictures;
}

export async function shrink(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file).catch(() => { throw Error("This picture can’t be read. Try a screenshot or a JPEG."); });
  const scale = Math.min(1, 1600 / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale); canvas.height = Math.round(picture.height * scale);
  canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Promise((done, fail) => canvas.toBlob(b => b ? done(b) : fail(Error("This picture can’t be read.")), "image/jpeg", 0.82));
}
export async function sendPicture(call: ReturnType<typeof useCall>, picture: Blob): Promise<string> {
  const id = crypto.randomUUID();
  const bytes = new Uint8Array(await picture.arrayBuffer());
  const parts = Math.ceil(bytes.length / uploadPart);
  for (let part = 0; part < parts; part++) {
    let text = "";
    for (const b of bytes.subarray(part * uploadPart, (part + 1) * uploadPart)) text += String.fromCharCode(b);
    await call("upload", { id, part, parts, data: btoa(text) });
  }
  return id;
}
