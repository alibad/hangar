// The portfolio folder, found the way src/lib/db.ts finds the data folder. Scripts read your product data from here.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseEnv } from "node:util";

/** The console reads .env.local, so a script has to as well or the two can disagree about the folder. */
function localEnv() {
  try { return parseEnv(readFileSync(new URL("../.env.local", import.meta.url), "utf8")); } catch { return {}; }
}

export function portfolioDir(env = { ...localEnv(), ...process.env }) {
  if (env.HANGAR_PORTFOLIO_DIR) return env.HANGAR_PORTFOLIO_DIR;
  const root = env.LOCALAPPDATA || env.HOME || process.cwd();
  const legacy = join(root, "betenshi", "betenshi.db");
  const db = env.HANGAR_DB_PATH || env.BETENSHI_DB_PATH || (existsSync(legacy) ? legacy : join(root, "hangar", "hangar.db"));
  return join(db === ":memory:" ? join(root, "hangar") : dirname(db), "portfolio");
}

if (process.argv[1]?.endsWith("portfolio-dir.mjs")) console.log(portfolioDir());
