/**
 * Everything a paired phone may ask this computer to do, and the exact shape of each request.
 *
 * The phone can start agents that edit files, so this list is the security boundary: a name that is not here, a field
 * that is not listed, or a value that does not match is refused before anything runs. Nothing here takes a path or a URL.
 */
type Check = (v: unknown) => boolean;
const like = (pattern: RegExp): Check => v => typeof v === "string" && pattern.test(v);
const words = (max: number, min = 1): Check => v =>
  typeof v === "string" && v.trim().length >= min && v.length <= max && !v.includes("\0");
const one = (...of: string[]): Check => v => typeof v === "string" && of.includes(v);
const whole = (min: number, max: number): Check => v => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
const maybe = (check: Check): Check & { optional: true } => Object.assign((v: unknown) => check(v), { optional: true as const });
const list = (min: number, max: number, check: Check): Check => v => Array.isArray(v) && v.length >= min && v.length <= max && v.every(check);

const id = like(/^[\w-]{1,100}$/);
const repo = like(/^[\w=:./-]{1,160}$/);
const service = like(/^[a-z0-9][a-z0-9-]{0,60}$/);
const media = like(/^(make|library):[\w-]{1,80}$/);

export const partBytes = 384 * 1024;
export const uploadPart = 48 * 1024;
export const maxUpload = 6 * 1024 * 1024;

const turn: Check = v => {
  const t = v as Record<string, unknown> | null;
  return !!t && typeof t === "object" && Object.keys(t).length === 2 && one("user", "assistant")(t.role) && words(24000)(t.content);
};

export const ops = {
  mac: {},
  service: { id: service, action: one("start", "stop", "restart") },
  logs: { id: service },
  machines: {},
  usage: {},
  storage: {},
  projects: {},
  git: { repo, action: one("pull", "push") },
  task: { provider: one("codex", "claude"), repo, prompt: words(7600), images: maybe(list(1, 4, id)) },
  reply: { row: like(/^(job|codex|claude):[\w-]{1,100}$/), prompt: words(7600), images: maybe(list(1, 4, id)) },
  job: { id, action: one("stop", "acknowledge") },
  upload: { id, part: whole(0, 200), parts: whole(1, 201), data: like(/^[A-Za-z0-9+/]{1,66000}={0,2}$/) },
  chat: { messages: list(1, 40, turn) },
  studio: {},
  make: {
    kind: one("image", "voice", "video"), prompt: words(4000),
    shape: maybe(one("square", "portrait", "landscape")), voice: maybe(like(/^[\w .:-]{1,80}$/)),
  },
  makes: {},
  forget: { id },
  library: { kind: maybe(one("image", "video", "audio", "model")), q: maybe(words(120)), cursor: maybe(like(/^[\w=+/:.|,-]{1,400}$/)) },
  posters: { ids: list(1, 12, media) },
  media: { id: media, part: whole(0, 400) },
} satisfies Record<string, Record<string, Check>>;

export type MobileOp = keyof typeof ops;
export type OpRequest = { name: MobileOp; args: Record<string, unknown> };

export function opBody(raw: unknown): OpRequest | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { name, args = {}, ...rest } = raw as Record<string, unknown>;
  if (Object.keys(rest).length || typeof name !== "string" || !Object.hasOwn(ops, name)) return null;
  if (!args || typeof args !== "object" || Array.isArray(args)) return null;
  const fields = ops[name as MobileOp] as Record<string, Check & { optional?: true }>;
  const given = args as Record<string, unknown>;
  if (!Object.keys(given).every(k => Object.hasOwn(fields, k))) return null;
  for (const [key, check] of Object.entries(fields)) {
    if (given[key] === undefined) { if (!check.optional) return null; }
    else if (!check(given[key])) return null;
  }
  return { name: name as MobileOp, args: given };
}

// What the phone gets back.
export type MacService = { id: string; name: string; status: string; healthy: boolean; category: string; does: string[]; core: boolean };
export type MacReport = {
  name: string; memory: { total: number; free: number; unified: boolean } | null; services: MacService[];
  agents: { id: string; name: string; installed: boolean; signedIn: boolean | null }[];
  jobs: { running: number; limit: number };
};
export type PhoneProject = {
  id: string; name: string; full: string | null; about: string; island: string | null; focus: boolean; here: boolean;
  branch: string | null; dirty: number; ahead: number; behind: number; at: string | null; url: string | null; site: string | null;
  commits: { at: string; subject: string }[];
  /** Every checkout Hangar would push or pull, which can be more than the main one. */
  push: string[]; pull: string[];
};
export type StudioTool = { id: "chat" | "image" | "voice" | "video"; ready: boolean; service: string | null; serviceName: string | null; model: string | null };
export type StudioReport = { tools: StudioTool[]; voices: { id: string; name: string }[] };
export type Make = {
  id: string; kind: "image" | "voice" | "video"; prompt: string; state: "working" | "done" | "failed"; at: number; ended?: number; error?: string; type?: string;
};
export type LibraryCard = { id: string; kind: string; name: string; project: string | null; at: number; size: number | null; poster: boolean };
export type UsageReport = {
  days: { day: string; codex: number; claude: number }[]; tokens: { codex: number; claude: number };
  cost: number; projects: { name: string; tokens: number; share: number }[]; at: string;
};
