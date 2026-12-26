import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DEFAULT_IMAGE_MODEL, getImageModel } from "./image-models";
import { imageContentType, outputDir } from "./save-image";
import { videoRoot } from "./video-jobs";
import type { Make } from "./mobile-ops";

/** Things a phone asked for. They outlive the request, so locking the phone never loses a picture. */
const root = path.join(process.cwd(), "var", "mobile");
const index = path.join(root, "makes.json");
type Saved = Make & { file?: string };
type Store = { list: Saved[]; loaded?: Promise<void>; writing: Promise<void> };
const shared = globalThis as typeof globalThis & { hangarMakes?: Store };
const store = (shared.hangarMakes ??= { list: [], writing: Promise.resolve() });
const keep = 40;

function load() {
  return (store.loaded ??= (async () => {
    try {
      const saved = JSON.parse(await readFile(index, "utf8")) as Saved[];
      store.list = saved.map(m => m.state === "working"
        ? { ...m, state: "failed", ended: Date.now(), error: "Hangar restarted before this finished. Try again." } : m);
    } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") store.list = []; }
  })());
}
function save() {
  store.writing = store.writing.then(async () => {
    await mkdir(root, { recursive: true, mode: 0o700 });
    const temp = index + "." + randomUUID();
    await writeFile(temp, JSON.stringify(store.list), { mode: 0o600 });
    await rename(temp, index);
  }).catch(() => {});
  return store.writing;
}
export async function makes(): Promise<Make[]> {
  await load();
  return store.list.map(({ file: _file, ...m }) => m);
}
export async function makeFile(id: string): Promise<{ file: string; type: string } | null> {
  await load();
  const m = store.list.find(x => x.id === id);
  return m?.file && m.type ? { file: m.file, type: m.type } : null;
}
export async function forgetMake(id: string) {
  await load();
  const m = store.list.find(x => x.id === id);
  if (!m || m.state === "working") return false;
  store.list = store.list.filter(x => x !== m);
  // Pictures and videos also belong to the Library. Only the phone's own recordings go with the card.
  if (m.file && m.kind === "voice" && m.file.startsWith(root + path.sep)) await rm(m.file, { force: true });
  await save();
  return true;
}

const sizes = { square: [1024, 1024], portrait: [832, 1216], landscape: [1216, 832] } as const;
export async function startMake(input: { kind: Make["kind"]; prompt: string; shape?: keyof typeof sizes; voice?: string }, call: (path: string, body: unknown) => Promise<Response>) {
  await load();
  if (store.list.filter(m => m.state === "working").length >= 3) throw new Error("Three things are already being made. Wait for one to finish.");
  const make: Saved = { id: randomUUID(), kind: input.kind, prompt: input.prompt.trim(), state: "working", at: Date.now() };
  store.list = [make, ...store.list].slice(0, keep);
  await save();
  void (async () => {
    try {
      if (input.kind === "image") {
        const [width, height] = sizes[input.shape ?? "square"];
        const model = getImageModel(DEFAULT_IMAGE_MODEL);
        const response = await call("/api/image/generate", { prompt: make.prompt, width, height, model: model.id, steps: model.steps[0], cfg: model.defaultCfg });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "The image model did not finish.");
        const file = typeof data.savedPath === "string" ? path.resolve(data.savedPath) : "";
        if (!file.startsWith(path.resolve(outputDir()) + path.sep)) throw new Error("The picture was made but not saved. Check free disk space.");
        Object.assign(make, { file, type: imageContentType(file) });
      } else {
        const voice = input.kind === "voice";
        const response = await call(voice ? "/api/tts" : "/api/video/generate", voice
          ? { input: make.prompt, ...(input.voice ? { voice: input.voice } : {}) } : { prompt: make.prompt });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(typeof data.error === "string" ? data.error : "The model did not finish.");
        }
        const type = (response.headers.get("content-type") || (voice ? "audio/wav" : "video/mp4")).split(";")[0];
        const ext = voice ? (type.includes("mpeg") ? "mp3" : "wav") : "mp4";
        const dir = voice ? path.join(root, "voice") : videoRoot();
        await mkdir(dir, { recursive: true });
        const file = path.join(dir, `phone-${make.id}.${ext}`);
        await writeFile(file, Buffer.from(await response.arrayBuffer()));
        Object.assign(make, { file, type });
      }
      make.state = "done";
    } catch (e) {
      make.state = "failed";
      make.error = e instanceof Error && !/fetch failed|aborted/i.test(e.message) ? e.message.slice(0, 300) : "The model stopped answering. Check it in Mac.";
    }
    make.ended = Date.now();
    await save();
  })();
  return make.id;
}
