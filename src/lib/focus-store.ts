import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { applyFocus, emptyFocus, normalizeFocus, type FocusData } from "./focus-board";
import { readPortfolio } from "./portfolio-data";

// Your goals and weekly numbers are yours, not the project's: they stay in var/, which is never committed.
const FILE = process.env.HANGAR_FOCUS_FILE || join(process.cwd(), "var", "focus.json");
let queue: Promise<unknown> = Promise.resolve();
const productAliases = () => new Map(readPortfolio().groups.flatMap(group => group.members.map(id => [id, group.id] as const)));

function groupedFocus(data: FocusData): FocusData {
  const aliases = productAliases();
  const productId = (id: string) => aliases.get(id) ?? id;
  const weeks: FocusData["weeks"] = Object.create(null);
  // Keep a canonical value when both surfaces have a manual count for the same week.
  const entries = Object.entries(data.weeks).sort(([a], [b]) => Number(productId(a) === a) - Number(productId(b) === b));
  for (const [id, saved] of entries) {
    const target = weeks[productId(id)] ??= {};
    for (const [week, numbers] of Object.entries(saved)) target[week] = { ...target[week], ...numbers };
  }
  return { starred: [...new Set(data.starred.map(productId))],
    goals: data.goals.map(goal => ({ ...goal, product: productId(goal.product) })), weeks };
}

export async function readFocus(): Promise<FocusData> {
  try { return groupedFocus(normalizeFocus(JSON.parse(await readFile(FILE, "utf8")))); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptyFocus();
    if (error instanceof SyntaxError) throw new Error(`${FILE} is not valid JSON. Fix or remove it; Hangar will not overwrite it.`);
    throw error;
  }
}

/** Changes run one at a time, and each lands whole: written beside the file, then renamed over it. */
export function changeFocus(action: unknown): Promise<FocusData> {
  const change = queue.then(async () => {
    const target = action && typeof action === "object" && "product" in action && typeof action.product === "string"
      ? { ...action, product: productAliases().get(action.product) ?? action.product } : action;
    const next = applyFocus(await readFocus(), target, () => randomUUID().slice(0, 8));
    await mkdir(dirname(FILE), { recursive: true });
    const temp = `${FILE}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify(next, null, 2), { mode: 0o600 });
    await rename(temp, FILE);
    return next;
  });
  queue = change.catch(() => undefined);
  return change;
}
