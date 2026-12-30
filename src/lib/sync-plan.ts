/** What a look at every project found, sorted into what a sync would do and what it leaves to you. Pure, so the window and its tests share it. */

type Row = { repo: string; name: string; where: string; folder: string; role?: string };
/** One folder as the engine saw it after asking GitHub (engine/hangar_engine/sync.py). */
export type SyncFound = Row & {
  state: "pull" | "push" | "current" | "diverged" | "overlap" | "busy" | "failed" | "othername" | "local" | "unlinked" | "detached";
  branch?: string | null; head?: string | null; ahead?: number; behind?: number; dirty?: number; incoming?: string[]; outgoing?: string[]; message?: string; public?: boolean; url?: string | null;
};
export type SyncResult = Row & { action: "pull" | "push"; status: string; message: string; commits?: number };
export type SyncGroups = Record<"pull" | "push" | "needs" | "apart" | "current" | "uncommitted", SyncFound[]>;

const GROUP: Record<SyncFound["state"], Exclude<keyof SyncGroups, "uncommitted">> = {
  pull: "pull", push: "push", current: "current",
  // GitHub and this machine both have something, or something went wrong: a person has to look.
  diverged: "needs", overlap: "needs", busy: "needs", failed: "needs", othername: "needs",
  // There is nothing on GitHub to compare with.
  local: "apart", unlinked: "apart", detached: "apart",
};

export function syncGroups(found: readonly SyncFound[]): SyncGroups {
  const groups: SyncGroups = { pull: [], push: [], needs: [], apart: [], current: [], uncommitted: [] };
  for (const row of [...found].sort((a, b) => a.name.localeCompare(b.name) || a.where.localeCompare(b.where))) {
    groups[GROUP[row.state] ?? "needs"].push(row);
    if (row.dirty) groups.uncommitted.push(row);
  }
  return groups;
}

const some = (n: number, verb: string) => n ? `${verb} ${n} ${n === 1 ? "project" : "projects"}` : "";

/** One line on how it went: "Pulled 3 projects and pushed 2. 1 was left alone." */
export function syncSummary(results: readonly SyncResult[]): string {
  const did = (action: SyncResult["action"]) => results.filter(r => r.action === action && r.status === "done").length;
  const left = results.filter(r => r.status !== "done" && r.status !== "current").length;
  const pulled = did("pull"), pushed = did("push");
  const done = pulled && pushed ? `${some(pulled, "Pulled")} and pushed ${pushed}.` : pulled || pushed ? `${some(pulled, "Pulled")}${some(pushed, "Pushed")}.` : left ? "" : "Everything was already up to date.";
  return [done, left ? `${left} ${left === 1 ? "was" : "were"} left alone.` : ""].filter(Boolean).join(" ");
}
