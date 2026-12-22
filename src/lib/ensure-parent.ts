import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

/**
 * Create the folder a file goes in. Pass the file, and never write `join(process.cwd(), "var")` in the code that
 * needs it: the build's file tracer takes a spelled-out folder to mean the route needs everything inside, and var/
 * can hold gigabytes of local files. A build then runs out of memory.
 */
export function ensureParent(file: string): void {
  mkdirSync(dirname(file), { recursive: true });
}
