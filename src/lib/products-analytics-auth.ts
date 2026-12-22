import { execFile } from "node:child_process";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { DATA_DIR } from "@/lib/db";

export const ANALYTICS_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
export const ANALYTICS_PATH = "/api/products/analytics";
export const ANALYTICS_COOKIE = "hangar_ga4_flow";
const directory = join(DATA_DIR, "google-analytics");
const clientFile = join(directory, "client.json");
const tokenFile = join(directory, "token.json");
const lifetime = 10 * 60_000;
const execute = promisify(execFile);

type DesktopClient = { client_id: string; client_secret: string; project_id?: string };
type SavedToken = { clientId: string; refreshToken: string };
type Flow = { origin: string; client: DesktopClient; expires: number; returnTo: "products" | "distribution" };
type Pending = Flow & { verifier: string; cookie: string };
type Token = { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string };
const tickets = new Map<string, Flow>();
const pending = new Map<string, Pending>();
let cached: { clientId: string; refreshToken: string; token: string; expires: number } | null = null;

const secret = () => randomBytes(32).toString("base64url");
const record = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

async function read<T>(path: string): Promise<T | null> {
  try { return JSON.parse(await readFile(path, "utf8")) as T; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function write(path: string, value: unknown) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(value), { mode: 0o600, flag: "wx" });
    await rename(temporary, path);
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}

export function parseAnalyticsClient(value: unknown): DesktopClient {
  const client = record(record(value)?.installed);
  if (!client || typeof client.client_id !== "string" || !/^[\w.-]{12,200}\.apps\.googleusercontent\.com$/.test(client.client_id) ||
    typeof client.client_secret !== "string" || !/^[\w.-]{8,256}$/.test(client.client_secret)) {
    throw new Error("Choose the OAuth client JSON for a Google Cloud Desktop app.");
  }
  const project = typeof client.project_id === "string" && /^[a-z0-9-]{6,64}$/.test(client.project_id) ? client.project_id : undefined;
  return { client_id: client.client_id, client_secret: client.client_secret, project_id: project };
}

export async function installAnalyticsClient(value: unknown) {
  await write(clientFile, parseAnalyticsClient(value));
}

export async function analyticsConnection() {
  const client = await read<DesktopClient>(clientFile);
  const token = client ? await read<SavedToken>(tokenFile) : null;
  return { configured: !!client, authorized: !!client && token?.clientId === client.client_id, project: client?.project_id };
}

function prune() {
  const now = Date.now();
  for (const flows of [tickets, pending]) {
    for (const [id, flow] of flows) if (flow.expires <= now) flows.delete(id);
  }
}

export async function openAnalyticsSignIn(origin: string, returnTo: Flow["returnTo"]) {
  const client = await read<DesktopClient>(clientFile);
  if (!client) return null;
  prune();
  if (tickets.size + pending.size >= 12) throw new Error("Too many sign-in attempts. Finish one in your browser or try again shortly.");
  const ticket = secret();
  tickets.set(ticket, { origin, client, expires: Date.now() + lifetime, returnTo });
  const url = `${origin}${ANALYTICS_PATH}?ticket=${ticket}`;
  try {
    // Use the system browser instead of an embedded sign-in page.
    if (process.platform === "darwin") await execute("/usr/bin/open", [url], { timeout: 5000 });
    else if (process.platform === "win32") await execute("rundll32.exe", ["url.dll,FileProtocolHandler", url], { timeout: 5000 });
    else await execute("xdg-open", [url], { timeout: 5000 });
    return { opened: true };
  } catch {
    return { opened: false, url };
  }
}

export function beginAnalyticsSignIn(origin: string, ticket: string) {
  prune();
  const flow = tickets.get(ticket);
  if (!flow || flow.origin !== origin) return null;
  tickets.delete(ticket);
  const state = secret(), verifier = secret(), cookie = secret();
  pending.set(state, { ...flow, verifier, cookie });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: flow.client.client_id, redirect_uri: origin + ANALYTICS_PATH,
    response_type: "code", scope: ANALYTICS_SCOPE, access_type: "offline", prompt: "consent select_account",
    state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
  }).toString();
  return { url, cookie };
}

async function exchange(client: DesktopClient, fields: Record<string, string>): Promise<Token> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: client.client_id, client_secret: client.client_secret, ...fields }),
    cache: "no-store", signal: AbortSignal.timeout(15_000),
  });
  const data = await response.json().catch(() => ({})) as Token;
  if (!response.ok) return { error: data.error ?? "failed" };
  return data;
}

export async function completeAnalyticsSignIn(origin: string, state: string, cookie: string, code: string, denied: boolean) {
  prune();
  const flow = pending.get(state);
  if (!flow || flow.origin !== origin || !/^[A-Za-z0-9_-]{43}$/.test(cookie) ||
    !timingSafeEqual(Buffer.from(cookie, "utf8"), Buffer.from(flow.cookie, "utf8"))) return null;
  pending.delete(state);
  const result = (status: "connected" | "denied" | "failed") => ({ status, returnTo: flow.returnTo });
  if (denied) return result("denied");
  if (!code || code.length > 4096) return result("failed");
  const client = await read<DesktopClient>(clientFile);
  if (!client || client.client_id !== flow.client.client_id || client.client_secret !== flow.client.client_secret) return result("failed");
  const token = await exchange(client, { grant_type: "authorization_code", code, redirect_uri: origin + ANALYTICS_PATH, code_verifier: flow.verifier });
  if (!token.refresh_token || !token.scope?.split(" ").includes(ANALYTICS_SCOPE)) return result("failed");
  await write(tokenFile, { clientId: client.client_id, refreshToken: token.refresh_token });
  cached = null;
  return result("connected");
}

/** Dedicated read-only OAuth grant. The shared gcloud identity remains available to the other products. */
export async function analyticsAccessToken(): Promise<string | null> {
  const client = await read<DesktopClient>(clientFile);
  const saved = client ? await read<SavedToken>(tokenFile) : null;
  if (!client || !saved || saved.clientId !== client.client_id) return null;
  if (cached?.clientId === saved.clientId && cached.refreshToken === saved.refreshToken && cached.expires > Date.now() + 60_000) return cached.token;
  const token = await exchange(client, { grant_type: "refresh_token", refresh_token: saved.refreshToken });
  if (token.error === "invalid_grant" || token.error === "invalid_client") return null;
  if (!token.access_token) throw new Error("Google Analytics sign-in could not be refreshed. Try again.");
  cached = { clientId: saved.clientId, refreshToken: saved.refreshToken, token: token.access_token, expires: Date.now() + (token.expires_in ?? 3600) * 1000 };
  return token.access_token;
}
