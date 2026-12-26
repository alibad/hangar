import { mkdir, open, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { atlasBase, fleetGuard, peers } from "@/lib/fleet";
import { getHost, servedModels } from "@/lib/host";
import { hostMemory } from "@/lib/sysinfo";
import { getServiceHeaders } from "@/lib/services";
import { resolveCallTarget } from "@/lib/providers";
import { resolveMediaFile } from "@/lib/library";
import { forgetMake, makeFile, makes, startMake } from "@/lib/mobile-makes";
import { libraryCard, phoneProjects, usageReport, type World } from "@/lib/mobile-reports";
import { maxUpload, opBody, partBytes, type MacReport, type OpRequest, type StudioReport, type UsageReport } from "@/lib/mobile-ops";
import { workspaceResponse } from "@/lib/workspace-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
class Refused extends Error { constructor(message: string, readonly status = 400) { super(message); } }
const core = new Set(["project-engine", "manager"]);
const uploads = path.join(process.cwd(), "var", "mobile", "uploads");

const own = (url: string, body?: unknown, ms = 30000) => fetch(`http://127.0.0.1:${Number(process.env.PORT) || 8003}${url}`, {
  method: body === undefined ? "GET" : "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(ms),
  headers: { "X-Hangar": "1", "X-Source": "hangar-phone", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
  body: body === undefined ? undefined : JSON.stringify(body),
});
async function engine<T>(url: string, body?: unknown, ms = 30000): Promise<T> {
  const response = await fetch((await atlasBase()) + url, {
    method: body === undefined ? "GET" : "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(ms),
    headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Refused(typeof data?.error === "string" ? data.error : "The project engine did not answer.", response.status === 409 ? 409 : 400);
  return data as T;
}
type Job = { id: string; repo: string; provider: string; session?: string | null; state: string };
type Service = { id: string; name: string; status: string; healthy: boolean; category?: string };
const world = async () => workspaceResponse<World>(await own("/api/world/local/proxy/atlas"));

async function mac(): Promise<MacReport> {
  const [services, agents, work, memory] = await Promise.all([
    own("/api/services").then(r => workspaceResponse<Service[]>(r)).catch(() => [] as Service[]),
    engine<{ agents: MacReport["agents"] }>("/api/agents").catch(() => ({ agents: [] })),
    engine<{ jobs: Job[]; limit: number }>("/api/work").catch(() => ({ jobs: [], limit: 0 })),
    hostMemory().catch(() => null),
  ]);
  const host = getHost();
  return {
    name: host.name, memory: memory && { total: memory.total_gb, free: memory.free_gb, unified: host.memory.kind === "unified" },
    services: services.map(s => ({
      id: s.id, name: s.name, status: s.status, healthy: !!s.healthy, category: s.category ?? "", core: core.has(s.id),
      does: Object.keys(host.services.find(x => x.id === s.id)?.serves ?? {}),
    })),
    agents: agents.agents.map(({ id, name, installed, signedIn }) => ({ id, name, installed, signedIn: signedIn ?? null })),
    jobs: { running: work.jobs.filter(j => ["running", "stopping"].includes(j.state)).length, limit: work.limit },
  };
}

async function studio(): Promise<StudioReport> {
  const up = new Map((await own("/api/services").then(r => workspaceResponse<Service[]>(r)).catch(() => [] as Service[])).map(s => [s.id, s.healthy]));
  const tool = (id: "chat" | "image" | "voice" | "video", capability: string) => {
    const found = getHost().services.filter(s => s.serves?.[capability]);
    const s = found.find(x => up.get(x.id)) ?? found[0];
    return { id, ready: !!s && !!up.get(s.id), service: s?.id ?? null, serviceName: s?.name ?? null, model: s ? servedModels(s, capability)[0] ?? null : null };
  };
  const tools = [tool("chat", "text"), tool("image", "image"), tool("voice", "tts"), tool("video", "video")];
  let voices: StudioReport["voices"] = [];
  if (tools[2].ready) {
    const data = await own("/api/tts/voices", undefined, 8000).then(r => r.json()).catch(() => ({}));
    voices = (Array.isArray(data.voices) ? data.voices : []).slice(0, 60).map((v: { id: string; name?: string; label?: string }) => ({ id: String(v.id), name: String(v.name || v.label || v.id) }));
  }
  return { tools, voices };
}

/** Attached pictures become files the agent can open. Only names this computer issued are ever used. */
async function withImages(prompt: string, images?: string[]) {
  if (!images?.length) return prompt;
  const files = images.map(id => path.join(uploads, id + ".jpg"));
  for (const file of files) await stat(file).catch(() => { throw new Refused("A picture did not finish uploading. Attach it again."); });
  return `${prompt}\n\nPictures attached from my phone. Open each one before you start:\n${files.join("\n")}`;
}

const partial = globalThis as typeof globalThis & { hangarUploads?: Map<string, { parts: (Buffer | undefined)[]; at: number }> };
async function upload(a: Record<string, unknown>) {
  const waiting = (partial.hangarUploads ??= new Map());
  for (const [id, u] of waiting) if (Date.now() - u.at > 600000) waiting.delete(id);
  const id = a.id as string, part = a.part as number, parts = a.parts as number;
  if (part >= parts) throw new Refused("Attach the picture again.");
  if (!waiting.has(id) && waiting.size >= 8) throw new Refused("Too many uploads. Wait a moment.", 429);
  const item = waiting.get(id) ?? { parts: new Array<Buffer | undefined>(parts), at: Date.now() };
  if (item.parts.length !== parts) throw new Refused("Attach the picture again.");
  item.parts[part] = Buffer.from(a.data as string, "base64");
  item.at = Date.now();
  waiting.set(id, item);
  if (item.parts.reduce((n: number, b: Buffer | undefined) => n + (b?.length ?? 0), 0) > maxUpload) { waiting.delete(id); throw new Refused("Choose a smaller picture.", 413); }
  for (let i = 0; i < parts; i++) if (!item.parts[i]) return { done: false };
  waiting.delete(id);
  const bytes = Buffer.concat(item.parts as Buffer[]);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Refused("Only pictures can be attached.", 415);
  await mkdir(uploads, { recursive: true, mode: 0o700 });
  await writeFile(path.join(uploads, id + ".jpg"), bytes, { mode: 0o600, flag: "wx" });
  return { done: true };
}

async function reply(row: string, prompt: string, images?: string[]) {
  const [kind, key] = [row.slice(0, row.indexOf(":")), row.slice(row.indexOf(":") + 1)];
  let provider = kind, session = key, repo: string | undefined;
  if (kind === "job") {
    const job = (await engine<{ jobs: Job[] }>("/api/work")).jobs.find(j => j.id === key);
    if (!job?.session) throw new Refused("This job left no conversation to continue. Start a new task instead.");
    if (["running", "stopping"].includes(job.state)) throw new Refused("It is still working. Wait for it to finish, or stop it first.", 409);
    provider = job.provider; session = job.session; repo = job.repo;
  }
  type Session = { id: string; provider: string; state: string; working?: boolean; canResume: boolean; archived: boolean; projects: { id: string }[] };
  const found = (await engine<{ sessions: Session[] }>("/api/sessions/library", undefined, 60000)).sessions.find(s => s.id === session && s.provider === provider);
  if (!found || !found.canResume || found.archived) throw new Refused("This conversation can’t be continued from here. Open it on your Mac.");
  if (found.working || found.state === "working") throw new Refused("It is still working. Wait for it to finish, then reply.", 409);
  repo ??= found.projects[0]?.id;
  if (!repo) throw new Refused("Hangar does not know which project this belongs to. Open it on your Mac.");
  return engine("/api/work", { action: "start", provider, repo, session, prompt: await withImages(prompt, images) }, 45000);
}

/** Words as the model writes them, one JSON line at a time. */
async function chat(messages: { role: string; content: string }[], signal: AbortSignal) {
  const target = await resolveCallTarget("text");
  const upstream = await fetch(`${target.baseUrl}/v1/chat/completions`, {
    method: "POST", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(280000)]),
    headers: { "Content-Type": "application/json", "X-Source": "hangar-phone", ...(target.serviceId ? getServiceHeaders(target.serviceId) : {}) },
    body: JSON.stringify({ model: target.model, messages, stream: true, max_tokens: 8192 }),
  }).catch(() => null);
  if (!upstream?.ok || !upstream.body) throw new Refused(`${target.alias} is not answering. Start its service in Mac.`, 502);
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  const line = (v: unknown) => encoder.encode(JSON.stringify(v) + "\n");
  const reader = upstream.body.getReader();
  let rest = "", held = "", sent = 0, thinking = false, inside = false;
  return new Response(new ReadableStream({
    async pull(out) {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) { if (held) out.enqueue(line({ text: held })); out.enqueue(line({ done: true, model: target.alias })); return out.close(); }
          rest += decoder.decode(value, { stream: true });
          const events = rest.split("\n");
          rest = events.pop() ?? "";
          for (const event of events) {
            if (!event.startsWith("data:") || event.includes("[DONE]")) continue;
            let delta: { content?: string; reasoning_content?: string; reasoning?: string } = {};
            try { delta = JSON.parse(event.slice(5)).choices?.[0]?.delta ?? {}; } catch { continue; }
            if ((delta.reasoning_content || delta.reasoning) && !thinking) { thinking = true; out.enqueue(line({ thinking: true })); }
            // Some models write their scratch work into the answer. It never belongs on the phone.
            held += delta.content ?? "";
            for (;;) {
              const mark = inside ? "</think>" : "<think>";
              const at = held.indexOf(mark);
              if (at < 0) break;
              if (!inside && at) out.enqueue(line({ text: held.slice(0, at) }));
              held = held.slice(at + mark.length); inside = !inside;
              if (inside && !thinking) { thinking = true; out.enqueue(line({ thinking: true })); }
            }
            if (inside) held = held.slice(-8);
          }
          const cut = held.lastIndexOf("<");
          const ready = inside ? "" : cut >= 0 && "<think>".startsWith(held.slice(cut)) ? held.slice(0, cut) : held;
          // A few words at a time keeps the relay calm and still reads as typing.
          if (ready && (ready.length > 12 || Date.now() - sent > 120)) { held = held.slice(ready.length); sent = Date.now(); out.enqueue(line({ text: ready })); return; }
          if (thinking) return void out.enqueue(line({}));
        }
      } catch { out.enqueue(line({ error: "The model stopped before finishing." })); out.close(); }
    },
    cancel() { void reader.cancel().catch(() => {}); },
  }), { headers: { ...headers, "Content-Type": "application/x-ndjson" } });
}

async function readPart(ref: string, part: number) {
  const [from, id] = ref.split(":");
  let file: string, type: string;
  if (from === "make") {
    const made = await makeFile(id);
    if (!made) throw new Refused("This is no longer on your Mac.", 404);
    ({ file, type } = made);
  } else {
    const found = await resolveMediaFile(id);
    if (!found || found.kind === "collection") throw new Refused("This is no longer in the Library.", 404);
    file = found.path;
    const types: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
      ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".flac": "audio/flac" };
    type = types[path.extname(file).toLowerCase()] ?? "";
    if (!type) throw new Refused("This file type opens on your Mac only.", 415);
  }
  const { size } = await stat(file).catch(() => { throw new Refused("This is no longer on your Mac.", 404); });
  const parts = Math.ceil(size / partBytes);
  if (parts > 160) throw new Refused("This file is too large to send to a phone. Open it on your Mac.", 413);
  if (part >= parts) throw new Refused("Nothing more to load.", 404);
  const handle = await open(file);
  try {
    const bytes = Buffer.alloc(Math.min(partBytes, size - part * partBytes));
    await handle.read(bytes, 0, bytes.length, part * partBytes);
    return { type, parts, data: bytes.toString("base64") };
  } finally { await handle.close(); }
}

/** Small enough that a row of them fits easily in one message, even for very detailed pictures. */
async function thumbnail(bytes: Buffer) {
  const sharp = (await import("sharp")).default;
  let small = bytes;
  for (const [width, quality] of [[360, 60], [300, 50], [240, 40]]) {
    small = await sharp(bytes).resize(width, width, { fit: "cover" }).webp({ quality }).toBuffer();
    if (small.length < 26000) break;
  }
  return "data:image/webp;base64," + small.toString("base64");
}

async function poster(ref: string): Promise<string> {
  const [from, id] = ref.split(":");
  if (from === "make") {
    const made = await makeFile(id);
    return made?.type.startsWith("image/") ? thumbnail(await readFile(made.file)) : "";
  }
  const response = await own(`/api/library/preview?id=${encodeURIComponent(id)}&v=poster&w=360`, undefined, 20000);
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || !type.startsWith("image/")) return "";
  const bytes = Buffer.from(await response.arrayBuffer());
  return bytes.length < 24000 ? `data:${type};base64,${bytes.toString("base64")}` : thumbnail(bytes);
}

let usage: { at: number; report: Promise<UsageReport> } | null = null;
function readUsage() {
  if (usage && Date.now() - usage.at < 300000) return usage.report;
  const report = own("/api/assistant-usage", undefined, 45000)
    .then(r => workspaceResponse<{ rows: Parameters<typeof usageReport>[0]; generatedAt: string }>(r)).then(d => usageReport(d.rows, d.generatedAt));
  usage = { at: Date.now(), report };
  report.catch(() => { usage = null; });
  return report;
}

async function run({ name, args: a }: OpRequest, request: Request): Promise<unknown> {
  switch (name) {
    case "mac": return mac();
    case "studio": return studio();
    case "service": {
      if (core.has(a.id as string)) throw new Refused("Your phone needs this service to reach Hangar. Manage it on your Mac.", 409);
      return workspaceResponse(await own(`/api/services/${a.id}`, { action: a.action }, 45000));
    }
    case "logs": {
      const data = await workspaceResponse<Record<string, unknown>>(await own(`/api/services/${a.id}`));
      const lines = Object.values(data).find(Array.isArray) as unknown[] | undefined;
      return { lines: (lines ?? String(data.logs ?? "").split("\n")).slice(-50).map(x => String(x).slice(0, 400)) };
    }
    case "machines": return { machines: await Promise.all((await peers()).map(async p => {
      const status = await own(`/api/fleet/${p.id}/status`, undefined, 12000).then(r => r.ok ? r.json() : null).catch(() => null);
      return { id: p.id, name: status?.name ?? p.name, online: !!status, memory: status?.memory?.totalGb ?? null, platform: status?.platform ?? null };
    })) };
    case "usage": return readUsage();
    case "storage": {
      const data = await workspaceResponse<{ drives: { root: string; label: string; kind: string; totalBytes: number; freeBytes: number }[] }>(await own("/api/storage"));
      return { drives: data.drives.filter(d => d.totalBytes > 2e9).map(({ root, label, kind, totalBytes, freeBytes }) => ({ id: root, label, kind, total: totalBytes, free: freeBytes })) };
    }
    case "projects": return { projects: phoneProjects(await world()) };
    case "git": return workspaceResponse(await own("/api/world/local/proxy/git", { action: a.action, repos: [a.repo] }, 45000));
    case "task": return engine("/api/work", { action: "start", provider: a.provider, repo: a.repo, prompt: await withImages((a.prompt as string).trim(), a.images as string[]) }, 45000);
    case "reply": return reply(a.row as string, (a.prompt as string).trim(), a.images as string[]);
    case "job": return engine("/api/work", { action: a.action, id: a.id });
    case "upload": return upload(a);
    case "chat": return chat(a.messages as { role: string; content: string }[], request.signal);
    case "make": return { id: await startMake(a as Parameters<typeof startMake>[0], (url, body) => own(url, body, 30 * 60000)) };
    case "makes": return { makes: await makes() };
    case "forget": return { ok: await forgetMake(a.id as string) };
    case "library": {
      const query = new URLSearchParams({ limit: "24" });
      for (const key of ["kind", "q", "cursor"]) if (a[key]) query.set(key, a[key] as string);
      const page = await workspaceResponse<{ items: Parameters<typeof libraryCard>[0][]; next: string | null; total?: number }>(await own("/api/library?" + query));
      return { items: page.items.map(libraryCard), next: page.next, total: page.total ?? null };
    }
    case "posters": return { posters: Object.fromEntries(await Promise.all((a.ids as string[]).map(async id => [id, await poster(id).catch(() => "")]))) };
    case "media": return readPart(a.id as string, a.part as number);
  }
}

export async function POST(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  const size = Number(request.headers.get("content-length"));
  const input = request.headers.get("content-type") === "application/json" && size > 0 && size <= 262144 ? opBody(await request.json().catch(() => null)) : null;
  if (!input) return Response.json({ error: "Your phone asked for something this version of Hangar does not know. Update Hangar on your Mac." }, { status: 400, headers });
  try {
    const result = await run(input, request);
    return result instanceof Response ? result : Response.json(result, { headers });
  } catch (e) {
    const slow = e instanceof Error && e.name === "TimeoutError";
    const message = slow ? "Your Mac is taking longer than usual. Check Activity before trying again." : e instanceof Error && !/fetch failed/i.test(e.message) ? e.message : "Your Mac could not finish this. Try again.";
    return Response.json({ error: message.slice(0, 400) }, { status: e instanceof Refused ? e.status : slow ? 504 : 502, headers });
  }
}
