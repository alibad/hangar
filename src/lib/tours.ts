import { readFile, rename, stat, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { ensureParent } from "./ensure-parent";
import { peerBase, peers } from "./fleet";
import { GATE_PORT } from "./fleet-policy";
import { TOUR_PORT, createTourBridge, dialGate, readTourPorts, type BridgeStatus, type TourBridge, type TourPorts, type TourSource } from "./tour-bridge";

/**
 * App tours on this computer: its own (scripts/native-walkthrough), or those of a paired computer, carried over
 * Tailscale by tour-bridge.ts. Which computer has them is found out, not configured.
 */
const OWN = join(process.cwd(), "var", "native-tour-root");
const FROM = join(process.cwd(), "var", "tours-from.json");
const HANGAR_PORT = Number(process.env.PORT) || 8003;

/** Whether this computer has a prepared tour runtime of its own. */
async function own(): Promise<boolean> {
  try { return (await stat(OWN)).size > 0; } catch { return false; }
}

let read: { at: number; ports: TourPorts } | null = null;
/** The ports of this computer's own tours, for the gate. Hangar's own ports are never among them. */
export async function tourPorts(): Promise<TourPorts> {
  if (read && Date.now() - read.at < 10000) return read.ports;
  const response = await fetch(`http://127.0.0.1:${TOUR_PORT}/ports.json`, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw new Error("The tour library is not running.");
  read = { at: Date.now(), ports: readTourPorts(await response.json(), [HANGAR_PORT, GATE_PORT, 7788, 7789]) };
  return read.ports;
}

async function dial(source: TourSource, port: number) {
  const gate = new URL(await peerBase(source.id));
  return dialGate({ host: gate.hostname, port: Number(gate.port) }, port);
}

let looked = 0;
/** The paired computer with tours. Remembered, so that its tours do not vanish from Hangar whenever it sleeps. */
async function source(): Promise<TourSource | null> {
  if (await own()) return null;
  // An SSH tunnel leads to Hangar itself and not to the gate, so it cannot carry tours.
  const paired = (await peers()).filter(peer => peer.tailnet);
  let last = "";
  try { last = String(JSON.parse(await readFile(FROM, "utf8")).id); } catch { /* None found yet. */ }
  const known = paired.find(peer => peer.id === last);
  if (known) return { id: known.id, name: known.name };
  if (Date.now() - looked < 60000) return null;
  looked = Date.now();
  for (const peer of paired) {
    const found = { id: peer.id, name: peer.name };
    try { (await dial(found, TOUR_PORT)).destroy(); } catch { continue; }
    ensureParent(FROM);
    const tmp = `${FROM}.${randomUUID()}.tmp`;
    await writeFile(tmp, JSON.stringify({ id: peer.id }));
    await rename(tmp, FROM);
    return found;
  }
  return null;
}

// The bridge outlives a reload of this module in development, so it is kept on the process.
const held = globalThis as unknown as { hangarTourBridge?: TourBridge };
function bridge(): TourBridge {
  return held.hangarTourBridge ||= createTourBridge({ source, dial, own: HANGAR_PORT });
}

/** Keep the tours of a paired computer open here for as long as Hangar runs. */
export function keepTours(): void {
  bridge().keep(15000);
}

export type ToursView = { here: boolean } & BridgeStatus;
/** What Hangar shows: whether there are tours to open on this computer, and whose. */
export async function toursView(): Promise<ToursView> {
  if (await own()) return { here: true, from: null, listening: true, error: "" };
  return { here: false, ...await bridge().ensure() };
}
