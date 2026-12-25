"use client";

import type { ReactNode } from "react";
import { Facts, Rows, Section, useDetails, type Fact } from "../../kits/admin/admin-kit";

type Readings = {
  mem_total?: number; mem_used?: number;
  service_vram?: Record<string, { name: string; used_mb: number; model?: string | null }>;
  gpu_processes?: { name: string; used_mb: number; pids: number[]; note?: string }[];
  host_ram?: { total_gb: number; used_gb: number };
  service_ram?: Record<string, { name: string; rss_mb: number; pid: number }>;
};

const gb = (value: number) => `${value.toFixed(1)} GB`;

/** A memory reading that opens into who holds it. `need` adds what a workflow would load on top. */
export default function MemoryReading({ kind, gpu, unified = false, need, className = "", children }: {
  kind: "vram" | "ram"; gpu: Readings | null; unified?: boolean;
  need?: { model: string; gb: number; reserve: number };
  className?: string; children: ReactNode;
}) {
  const { open } = useDetails();
  const vram = kind === "vram";
  const total = vram ? (gpu?.mem_total ?? 0) / 1024 : gpu?.host_ram?.total_gb ?? 0;
  const used = vram ? (gpu?.mem_used ?? 0) / 1024 : gpu?.host_ram?.used_gb ?? 0;
  const services = vram
    ? Object.entries(gpu?.service_vram ?? {}).map(([id, s]) => ({ id, name: s.name, sub: s.model ?? "Hangar service", held: s.used_mb / 1024 }))
    : Object.entries(gpu?.service_ram ?? {}).map(([id, s]) => ({ id, name: s.name, sub: `process ${s.pid}`, held: s.rss_mb / 1024 }));
  const other = Math.max(0, used - services.reduce((sum, s) => sum + s.held, 0));
  const holders = [...services, ...(other > 0.05 ? [{ id: "other", name: "Other programs", sub: "not started by Hangar", held: other }] : [])]
    .filter((s) => s.held > 0.05).sort((a, b) => b.held - a.held);
  const apps = vram ? gpu?.gpu_processes ?? [] : [];

  const show = () => {
    const facts: Fact[] = [{ label: "Free", value: total ? gb(Math.max(0, total - used)) : "–" }];
    if (need) facts.push(
      { label: `${need.model} needs`, value: need.gb ? gb(need.gb) : "Nothing more", sub: need.gb ? undefined : "already loaded" },
      { label: "Kept free on purpose", value: gb(need.reserve) },
      { label: "Left after loading", value: total ? gb(total - used - need.gb) : "–" },
    );
    open({
      kicker: "This machine", title: unified ? "Memory" : vram ? "GPU memory" : "System RAM", value: total ? gb(used) : "–",
      sub: total ? `in use of ${gb(total)}` : "This reading is not available on this machine right now.",
      body: <>
        <Facts facts={facts} />
        <Section title="Who holds it"><Rows empty="No program was reported." rows={holders.map((s) => ({ key: s.id, label: s.name, sub: s.sub, value: gb(s.held), part: total ? s.held / total : 0 }))} /></Section>
        {apps.length > 0 && <Section title="Programs on the GPU"><Rows limit={10} rows={apps.map((a) => ({ key: `${a.name}${a.pids.join()}`, label: a.name, sub: a.note ?? `process ${a.pids.join(", ")}`, value: gb(a.used_mb / 1024) }))} /></Section>}
      </>,
    });
  };
  return <button type="button" className={`stat-open rounded-md ${className}`} onClick={show}>{children}</button>;
}
