export type Agent = "codex" | "claude" | "antigravity";
export type Activity = {
  id: string; agent: Agent; title: string; state: string; at: string; source: string; repos: string[];
  project: string; summary: string; events: { at?: string; message: string; tool: string }[];
  transfer?: { session: string } | { job: string }; blocked?: boolean; origin?: string; continued?: string;
};
export type ActivityBoard = { rows: Activity[]; observedAt: string; antigravityError: string | null; host: string };
export type MobileProduct = {
  id: string; name: string; domain: string | null; hosts: string[]; repos: string[]; open: number | null;
  image?: string; island?: string; focused?: boolean; starred?: boolean; quiet?: boolean; needs?: boolean; publicRepos?: string[];
  fresh?: number | null; previous?: number | null; last?: { at: string; state: string } | null;
  releases: number | null; failed: number | null; users: number | null;
};
export type Marketing = {
  host: string; campaign: { title: string; goal: string; channel: string; stage: string; reached: number; outcomes: number }[];
  drafts: number | null; scheduled: number | null; published: number | null;
};
export type Portfolio = {
  loadingImages?: boolean;
  totals?: { fresh: number | null; users: number | null; releases: number | null; failed: number | null };
  products: MobileProduct[]; marketing: Marketing[]; at: string | null; errors: string[];
  connection: { status: string; url: string | null; phones: number };
};

export const agents = { codex: "Codex", claude: "Claude", antigravity: "Antigravity" };
export const active = (row: Activity) => ["working", "running", "stopping"].includes(row.state);
export const attention = (row: Activity) => !!row.transfer || ["needs folder", "needs input", "unobserved"].includes(row.state);
export const productWork = (product: MobileProduct, rows: Activity[]) =>
  rows.filter(row => row.repos.some(repo => product.repos.some(p => p.toLowerCase() === repo.toLowerCase())));

export function handoffBody(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  const start = body.action === "start-handoff";
  if (!start && body.action !== "preview-handoff") return null;
  const key = Object.hasOwn(body, "job") ? "job" : "session";
  const id = body[key];
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{8,100}$/.test(id)) return null;
  if (Object.keys(body).length !== (start ? 3 : 2)) return null;
  if (start && (typeof body.fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(body.fingerprint))) return null;
  return { action: body.action, [key]: id, ...(start ? { fingerprint: body.fingerprint } : {}) };
}
