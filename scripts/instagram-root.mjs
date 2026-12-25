// Where the private studio lives: the instagram folder beside Hangar's own database.
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";

export function studioRoot() {
  const dbPath = process.env.HANGAR_DB_PATH || process.env.BETENSHI_DB_PATH;
  return join(
    dbPath
      ? dirname(dbPath)
      : join(homedir(), existsSync(join(homedir(), "betenshi", "betenshi.db")) ? "betenshi" : "hangar"),
    "instagram",
  );
}
