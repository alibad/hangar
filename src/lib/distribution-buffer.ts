import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { DATA_DIR } from "@/lib/db";

const file = join(DATA_DIR, "distribution", "buffer.json");
const endpoint = "https://api.buffer.com";
type Organization = { id: string; name: string };

export class BufferError extends Error {
  constructor(message: string, readonly status = 502, readonly uncertain = false) { super(message); }
}

async function api<T>(token: string, query: string, mutation = false): Promise<T> {
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query }), cache: "no-store", signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new BufferError(mutation ? "Buffer did not confirm the save. Check Ideas before making another copy." : "Buffer could not be reached.", 502, mutation);
  }
  if (response.status === 401 || response.status === 403) throw new BufferError("Buffer rejected this API key. Check or replace it.", 403);
  if (!response.ok) throw new BufferError("Buffer could not complete the request.", 502, mutation && response.status >= 500);
  const body = await response.json().catch(() => null) as { data?: T; errors?: unknown[] } | null;
  if (!body?.data) throw new BufferError("Buffer returned no result.", 502, mutation && !body?.errors?.length);
  return body.data;
}

export async function bufferKey(): Promise<string | null> {
  if (process.env.BUFFER_API_KEY?.trim()) return process.env.BUFFER_API_KEY.trim();
  try {
    const saved = JSON.parse(await readFile(file, "utf8")) as { key?: string };
    return saved.key || null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function bufferOrganizations(key: string): Promise<Organization[]> {
  const data = await api<{ account?: { organizations?: Organization[] } }>(key, "{ account { organizations { id name } } }");
  return (data.account?.organizations ?? []).filter((org) => typeof org.id === "string" && typeof org.name === "string");
}

export async function connectBuffer(value: unknown) {
  if (typeof value !== "string" || !/^[\x21-\x7e]{12,2048}$/.test(value.trim())) throw new BufferError("Enter a Buffer API key.", 400);
  if (process.env.BUFFER_API_KEY?.trim()) throw new BufferError("Buffer uses BUFFER_API_KEY on this machine.", 409);
  const key = value.trim();
  const organizations = await bufferOrganizations(key);
  if (!organizations.length) throw new BufferError("The Buffer account has no organizations.", 400);
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify({ key }), { mode: 0o600, flag: "wx" });
    await rename(tmp, file);
  } finally { await unlink(tmp).catch(() => undefined); }
  return organizations;
}

/** Use the Ideas mutation only. The text remains editable in Buffer. */
export async function createBufferIdea(key: string, organization: string, title: string, text: string): Promise<string> {
  const data = await api<{ createIdea?: { id?: string } }>(key,
    `mutation { createIdea(input: { organizationId: ${JSON.stringify(organization)}, content: { title: ${JSON.stringify(title)}, text: ${JSON.stringify(text)} } }) { ... on Idea { id } } }`, true);
  if (!data.createIdea?.id) throw new BufferError("Buffer declined this idea. Check that the title and copy fit your Buffer plan.", 422);
  return data.createIdea.id;
}
