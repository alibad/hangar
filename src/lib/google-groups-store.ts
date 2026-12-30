import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { normalizeGroups, setGroup, type GoogleGroups } from "./google-groups";

const FILE = process.env.HANGAR_GOOGLE_GROUPS_FILE || join(process.cwd(), "var", "google-groups.json");
let queue: Promise<unknown> = Promise.resolve();

export async function readGroups(): Promise<GoogleGroups> {
  try { return normalizeGroups(JSON.parse(await readFile(FILE, "utf8"))); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    if (error instanceof SyntaxError) throw new Error(`${FILE} is not valid JSON. Fix or remove it; Hangar will not overwrite it.`);
    throw error;
  }
}

/** Changes run one at a time, and each lands whole: written beside the file, then renamed over it. */
export function changeGroup(change: unknown): Promise<GoogleGroups> {
  const done = queue.then(async () => {
    const next = setGroup(await readGroups(), change);
    await mkdir(dirname(FILE), { recursive: true });
    const temp = `${FILE}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify(next, null, 2), { mode: 0o600 });
    await rename(temp, FILE);
    return next;
  });
  queue = done.catch(() => undefined);
  return done;
}
