import { homedir } from "node:os";
import { join } from "node:path";
import { createHost, readSettings } from "../../relay/host.mjs";
import { broker } from "../../relay/broker.mjs";
import { temporaryRelay } from "../../relay/temporary.mjs";
import { funnelLink, readFunnel } from "../../relay/funnel.mjs";
import { handoffBody } from "./mobile";
import { reelBody } from "./instagram/reels";
import { isHostedRuntime } from "./runtime";
import { tailscaleCommand } from "./tailnet-cli";

const root = process.cwd();
const dir = join(root, "var", "relay");
/** A second copy outside the checkout, so cleaning or re-cloning Hangar never unpairs a phone. */
const vault = join(homedir(), ".hangar", "phones");
const port = Number(process.env.PORT) || 8003;
const validate = (body: unknown, op: string) => op === "reel" ? reelBody(body) : handoffBody(body);
type Host = ReturnType<typeof createHost>;
type Settings = { origin: string; token: string; temporary?: boolean };
type Relay = {
  kind: "temporary" | "funnel" | "external";
  settings: Settings;
  manage: Host["manage"] | ReturnType<typeof funnelLink>["manage"];
  stop: (disable?: boolean) => void;
};
const agent = globalThis as typeof globalThis & { hangarRelay?: Relay; startingRelay?: boolean };

function attach(settings: Settings) {
  return createHost({ dir, vault, port, settings, validate });
}

function stableLink(profile = readFunnel(dir)): Relay {
  const link = funnelLink({ root, dir, vault, port, validate, command: tailscaleCommand(), profile });
  const relay: Relay = { ...link, kind: "funnel", stop(disable) {
    link.stop(disable);
    if (agent.hangarRelay === relay) delete agent.hangarRelay;
  } };
  agent.hangarRelay = relay;
  return relay;
}

function unavailable() {
  return isHostedRuntime() || !!process.env.VERCEL || process.env.NEXT_PHASE === "phase-production-build";
}

export function ensureRelay(): Relay | undefined {
  if (unavailable()) return;
  const current = agent.hangarRelay;
  if (current?.kind === "funnel") return current;
  const settings = readSettings(dir);
  if (current && !settings && current.kind === "temporary") return current;
  if (current && settings && current.settings.origin === settings.origin && current.settings.token === settings.token) return current;
  current?.stop();
  if (!settings) {
    const profile = readFunnel(dir);
    return profile ? stableLink(profile) : undefined;
  }
  const host = attach(settings);
  agent.hangarRelay = { settings, kind: "external", manage: host.manage, stop() { host.stop(); delete agent.hangarRelay; } };
  return agent.hangarRelay;
}

async function quickLink() {
  agent.startingRelay = true;
  try {
    const test = await temporaryRelay(root, broker);
    try {
      const host = attach(test.settings);
      const stop = () => {
        if (agent.hangarRelay?.manage !== host.manage) return;
        delete agent.hangarRelay;
        host.stop();
        test.stop();
      };
      agent.hangarRelay = { settings: test.settings, kind: "temporary", manage: host.manage, stop };
      test.onStop(stop);
    } catch (error) { test.stop(); throw error; }
  } finally { agent.startingRelay = false; }
}

export async function control(action: string, id?: string) {
  if (unavailable()) throw Error("Local Hangar required.");
  if (action === "temporary" || action === "funnel") {
    if (agent.startingRelay || ensureRelay()) throw Error("Relay already running.");
    if (action === "temporary") await quickLink();
    else stableLink();
    action = "status";
  }
  const current = ensureRelay();
  if (action === "stop" && current && current.kind !== "external") {
    current.stop(true);
    return { configured: false };
  }
  if (!current) return { configured: false, starting: !!agent.startingRelay };
  return { configured: true, ...current.manage(action, id) };
}
