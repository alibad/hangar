import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export type ProjectPin = { id: string; name: string };
const file = process.env.HANGAR_PROJECT_PINS_FILE || join(process.cwd(), "var", "pinned-projects.json");
let writes: Promise<unknown> = Promise.resolve();

export class PinInputError extends Error {}

function validPin(value: unknown): value is ProjectPin {
  if (!value || typeof value !== "object") return false;
  const { id, name } = value as Partial<ProjectPin>;
  return typeof id === "string" && /^[\w.=:-]{1,180}$/.test(id)
    && typeof name === "string" && name.trim().length > 0 && name.length <= 180;
}

export async function readProjectPins(): Promise<ProjectPin[]> {
  try {
    const pins: unknown = JSON.parse(await readFile(file, "utf8"));
    if (!Array.isArray(pins) || !pins.every(validPin)) throw new Error("Invalid pinned project data.");
    return pins;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function changeProjectPin(value: unknown): Promise<ProjectPin[]> {
  if (!validPin(value) || !("action" in value) || (value.action !== "pin" && value.action !== "unpin")) {
    throw new PinInputError("Choose a project to pin or unpin.");
  }
  const { action, id, name } = value;
  const change = writes.then(async () => {
    const pins = await readProjectPins();
    const exists = pins.some(pin => pin.id === id);
    if (exists === (action === "pin")) return pins;

    const next = action === "pin" ? [...pins, { id, name: name.trim() }] : pins.filter(pin => pin.id !== id);
    await mkdir(dirname(file), { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(next, null, 2), { mode: 0o600 });
      await rename(temporary, file);
    } finally {
      await rm(temporary, { force: true });
    }
    return next;
  });
  writes = change.catch(() => undefined);
  return change;
}
