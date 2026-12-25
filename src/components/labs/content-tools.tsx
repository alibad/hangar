"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { ProductEmblem } from "@/components/products/product-surface";

type Tool = { id: string; name: string; bio: string; link: string; image: string | null };

/** The owner's other apps for making content, chosen on the Instagram page. Nothing shows when there are none. */
export function ContentTools() {
  const [tools, setTools] = useState<Tool[]>([]);
  useEffect(() => {
    const stop = new AbortController();
    fetch("/api/products/instagram?tools=1", { cache: "no-store", signal: stop.signal })
      .then((r) => (r.ok ? r.json() : { tools: [] }))
      .then((d: { tools?: Tool[] }) => setTools(d.tools ?? []))
      .catch(() => {});
    return () => stop.abort();
  }, []);
  if (!tools.length) return null;
  return (
    <section aria-label="More tools for making content" className="grid gap-3 sm:grid-cols-2">
      {tools.map((t) => (
        <a key={t.id} href={t.link} target="_blank" rel="noreferrer" className="flex min-h-[64px] items-center gap-3 rounded-2xl border border-gray-700/60 bg-gray-900/40 p-3 no-underline">
          <ProductEmblem name={t.name} sources={t.image ? [t.image] : []} />
          <span className="grid min-w-0 flex-1">
            <b className="text-[15px] font-semibold text-gray-100">{t.name}</b>
            <span className="text-[13px] leading-snug text-gray-400">{t.bio}</span>
          </span>
          <ArrowUpRight size={16} aria-hidden="true" className="flex-none text-gray-400" />
        </a>
      ))}
    </section>
  );
}
