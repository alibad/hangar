import { spawn } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { join } from "node:path";
import { isHostedRuntime } from "./runtime";
import { engineCode } from "./engine-code";
import { ensureParent } from "./ensure-parent";

export function engineAddress(): string {
  const port = Number(process.env.HANGAR_ENGINE_PORT || 7789);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("HANGAR_ENGINE_PORT must be a local port.");
  return `http://127.0.0.1:${port}`;
}
const runtime = globalThis as typeof globalThis & {
  hangarEngineStarting?: Promise<string>;
  hangarEngineReady?: { base: string; until: number };
  hangarEngineAsked?: number;
  hangarEngineStopped?: Set<string>;
};

type EngineStatus = { protocol: string; code?: string | null; busy?: boolean; pid?: number };

/**
 * The engine outlives Hangar's own restarts and updates, so after an update it can still run the code it started with,
 * and the newer Hangar asks it for things it does not have (one update left a Work view failing with AttributeError
 * until someone stopped the old engine by hand). When the checkout's engine code differs from what the running engine
 * reports, and it runs no coding job, ask it to stop. True when it is gone and Hangar should start a fresh one.
 *
 * - An engine with a job keeps running and is replaced later.
 * - One too old to stop on request is kept, and asked again at most once a minute.
 * - A service manager (launchd on a Mac) may start the engine again by itself. Hangar waits a few seconds for that
 *   before starting one, so two engines do not race for the port, and it never asks the same code to stop twice: an
 *   engine that comes back on the code it was stopped on is started from somewhere else, and stopping it again would
 *   only restart it again.
 */
async function stopIfStale(base: string, status: EngineStatus, read: () => Promise<EngineStatus | null>): Promise<boolean> {
  let current: string;
  try { current = engineCode(join(process.cwd(), "engine")); } catch { return false; }
  // null: that engine could not read its own files, so a new one would not either. Leave it.
  if (status.code === null || status.code === current || status.busy) return false;
  const stopped = runtime.hangarEngineStopped ||= new Set<string>();
  if (stopped.has(status.code ?? "")) return false;
  if ((runtime.hangarEngineAsked ?? 0) > Date.now() - 60000) return false;
  runtime.hangarEngineAsked = Date.now();
  try {
    const response = await fetch(`${base}/api/shutdown`, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(2000),
      headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: "{}" });
    if (!response.ok) return false;
  } catch { return false; }
  stopped.add(status.code ?? "");
  const pause = () => new Promise(resolve => setTimeout(resolve, 250));
  const same = (now: EngineStatus) => now.code === status.code && (now.pid === undefined || status.pid === undefined || now.pid === status.pid);
  // Until it lets go of the port. A different engine answering means something already replaced it.
  let gone = false;
  for (let i = 0; i < 40 && !gone; i++) {
    const now = await read().catch(() => null);
    if (!now) gone = true;
    else if (!same(now)) return false;
    else await pause();
  }
  if (!gone) return false;
  // Then whether a service manager brings it back by itself.
  for (let i = 0; i < 32; i++) {
    if (await read().catch(() => null)) return false;
    await pause();
  }
  return true;
}

/** Start the bundled engine on demand, once across simultaneous requests/HMR. */
export async function ensureProjectEngine(): Promise<string> {
  if (isHostedRuntime() || process.env.VERCEL) throw new Error("The project engine runs only in local Hangar.");
  const base = engineAddress();
  // A World frame loads many modules at once. Share a recent health check
  // across their requests so the checks don't crowd out the modules themselves.
  if (runtime.hangarEngineReady?.base === base && runtime.hangarEngineReady.until > Date.now()) return base;
  async function read(): Promise<EngineStatus | null> {
    try {
      const response = await fetch(`${base}/api/status`, { cache: "no-store", signal: AbortSignal.timeout(700) });
      const status = await response.json().catch(() => null);
      if (!response.ok || status?.protocol !== "hangar-engine-v1") throw new Error("Another service owns Hangar's engine port. Set HANGAR_ENGINE_PORT to a free port.");
      return status as EngineStatus;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Another service")) throw error;
      return null;
    }
  }
  const ready = async () => !!(await read());
  if (!runtime.hangarEngineStarting) {
    runtime.hangarEngineStarting = (async () => {
      const running = await read();
      if (running && !(await stopIfStale(base, running, read))) return base;
      const logFile = join(process.cwd(), "var", "engine.log"); ensureParent(logFile);
      const log = openSync(logFile, "a");
      let failed = false;
      try {
        const child = spawn(process.execPath, [join(process.cwd(), "scripts/start-engine.mjs")], {
          cwd: process.cwd(), detached: true, windowsHide: true, stdio: ["ignore", log, log], env: process.env,
        });
        child.on("error", () => { failed = true; });
        child.on("exit", code => { if (code) failed = true; });
        child.unref();
      } finally { closeSync(log); }
      for (let i = 0; i < 40 && !failed; i++) {
        if (await ready()) return base;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      throw new Error("Hangar's project engine could not start. Check Python 3.10+ and var/engine.log.");
    })().then(address => {
      runtime.hangarEngineReady = { base: address, until: Date.now() + 2000 };
      return address;
    }).finally(() => { delete runtime.hangarEngineStarting; });
  }
  return runtime.hangarEngineStarting;
}
