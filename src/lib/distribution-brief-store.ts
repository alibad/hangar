import { closeSync, openSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { DistributionRecord } from "./distribution-brief";

export function distributionRecord(file: string, product: string, update?: DistributionRecord): DistributionRecord | null {
  closeSync(openSync(file, "a", 0o600));
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA busy_timeout = 3000");
    db.exec("CREATE TABLE IF NOT EXISTS briefs(product TEXT PRIMARY KEY, revision INTEGER NOT NULL, contents TEXT NOT NULL)");
    if (update) {
      const contents = JSON.stringify({ ...update, revision: update.revision + 1 });
      const result = update.revision === 0
        ? db.prepare("INSERT OR IGNORE INTO briefs VALUES (?, 1, ?)").run(product, contents)
        : db.prepare("UPDATE briefs SET revision=revision+1, contents=? WHERE product=? AND revision=?").run(contents, product, update.revision);
      return result.changes ? JSON.parse(contents) : null;
    }
    const row = db.prepare("SELECT contents FROM briefs WHERE product=?").get(product);
    return row ? JSON.parse(String(row.contents)) : { revision: 0, brief: null, pilot: null };
  } finally { db.close(); }
}
