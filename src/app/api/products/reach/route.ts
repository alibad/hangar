import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { DATA_DIR } from "@/lib/db";
import { fleetGuard } from "@/lib/fleet";
import { readPortfolio } from "@/lib/portfolio-data";
import { initialReach, reachChannels, reachProviders, testerOutcomes, type ReachProvider } from "@/lib/distribution-reach-shared";
import { openReachStore, ReachError } from "@/lib/distribution-reach-store";
import { syftenOpportunities, verifyReachProvider } from "@/lib/distribution-reach-providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
function workspaceFor(request: Request) {
  const host = new URL(request.url).searchParams.get("host") ?? "";
  const { outreach } = readPortfolio();
  const plan = Object.hasOwn(outreach, host) ? outreach[host] : undefined;
  if (!plan?.reach && !plan?.pilot) throw new ReachError("This product has no saved recruitment or channel workspace.");
  return { host, plan };
}
function failed(error: unknown) {
  return reply({ error: error instanceof ReachError ? error.message : "Hangar could not complete this request. Your draft has not been sent." }, error instanceof ReachError ? error.status : 502);
}
export async function GET(request: Request) {
  const denied = fleetGuard(request); if (denied) return denied;
  let store;
  try {
    const { host, plan } = workspaceFor(request);
    store = openReachStore(join(DATA_DIR, "distribution-reach.sqlite"));
    return reply(store.load(host, initialReach(plan)));
  } catch (error) { return failed(error); } finally { store?.close(); }
}
export async function POST(request: Request) {
  const denied = fleetGuard(request); if (denied) return denied;
  let store: ReturnType<typeof openReachStore> | undefined;
  try {
    const { host, plan } = workspaceFor(request);
    const raw = await request.text();
    if (raw.length > 16000) throw new ReachError("This request is too large.", 413);
    const b = JSON.parse(raw);
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new ReachError("Choose a reach action.");
    store = openReachStore(join(DATA_DIR, "distribution-reach.sqlite"));
    if (plan.pilot) {
      if (!["add-volunteer", "record-outcome", "record-friction"].includes(b.action)) throw new ReachError("Choose a volunteer action.");
      const state = store.load(host, initialReach(plan));
      if (b.revision !== state.revision) throw new ReachError("This pilot changed. Reload before saving.", 409);
      const volunteers = state.volunteers ?? [];
      if (b.action === "add-volunteer") {
        const label = typeof b.label === "string" ? b.label.trim() : "";
        const source = plan.pilot.sources.find(source => source.id === b.source);
        if (!label || label.length > 64 || /[@\r\n]/.test(label) || !source || b.optedIn !== true) {
          throw new ReachError("Enter a short name or alias, choose the source, and confirm they volunteered.");
        }
        if (volunteers.length >= 50) throw new ReachError("This pilot has reached its volunteer limit.");
        const duplicate = volunteers.some(person => person.label.toLowerCase() === label.toLowerCase() && person.outcome !== "withdrawn");
        if (duplicate) throw new ReachError("This volunteer is already listed.");
        return reply(store.save(host, state, { ...state, volunteers: [...volunteers, {
          id: randomUUID(), label, source: source.id, optedInAt: new Date().toISOString(), outcome: "pending",
        }] }));
      }
      const person = volunteers.find(person => person.id === b.id);
      if (!person) throw new ReachError("Choose a volunteer.");
      if (b.action === "record-friction") {
        if (person.outcome === "withdrawn" || typeof b.friction !== "string" || b.friction.length > 240) throw new ReachError("Use a short note about the product workflow.");
        const updated = { ...person, friction: b.friction.trim() || undefined };
        return reply(store.save(host, state, { ...state, volunteers: volunteers.map(entry => entry.id === person.id ? updated : entry) }));
      }
      if (!testerOutcomes.includes(b.outcome)) throw new ReachError("Choose an outcome.");
      const updated = { ...person, outcome: b.outcome, friction: b.outcome === "withdrawn" ? undefined : person.friction };
      return reply(store.save(host, state, { ...state, volunteers: volunteers.map(entry => entry.id === person.id ? updated : entry) }));
    }
    // This route intentionally has no outbound publishing or messaging command.
    if (!["draft", "triage", "connect", "check", "select", "disconnect"].includes(b.action)) throw new ReachError("Publishing and sending are unavailable in this review workspace.", 403);
    const state = store.load(host, initialReach(plan));
    if (b.revision !== state.revision) throw new ReachError("This workspace changed. Reload before saving your edits.", 409);
    const now = new Date().toISOString();
    if (b.action === "draft" || b.action === "triage") {
      const source = state.opportunities.find(x => x.id === b.sourceId);
      if (!source) throw new ReachError("Choose an existing Reddit source.");
      if (b.action === "triage") {
        if (typeof b.skipped !== "boolean") throw new ReachError("Choose keep or skip.");
        return reply(store.save(host, state, { ...state, skipped: [...state.skipped.filter(x => x !== source.id), ...(b.skipped ? [source.id] : [])] }));
      }
      if (!reachChannels.includes(b.channel) || typeof b.text !== "string" || !b.text.trim() || b.text.length > 8000) throw new ReachError("Choose a channel and write a draft of up to 8,000 characters.");
      if (b.asset && !plan.reach?.assets.some(x => x.id === b.asset)) throw new ReachError("Choose one of this product’s demos.");
      return reply(store.save(host, state, { ...state, drafts: [...state.drafts.filter(x => !(x.sourceId === source.id && x.channel === b.channel)), { sourceId: source.id, channel: b.channel, text: b.text.trim(), asset: b.asset || "none", updatedAt: now }] }));
    }
    if (!reachProviders.includes(b.provider)) throw new ReachError("Choose a supported connection.");
    const provider = b.provider as ReachProvider;
    const connections = { ...state.connections };
    if (b.action === "disconnect") {
      delete connections[provider];
      return reply(store.save(host, state, { ...state, connections }, { provider, value: null }));
    }
    if (b.action === "select") {
      const connection = connections[provider];
      if (!connection || connection.error || !connection.accounts.some(x => x.id === b.account && !x.disabled)) throw new ReachError("Recheck the connection and choose an available account.");
      connections[provider] = { ...connection, selected: b.account };
      return reply(store.save(host, state, { ...state, connections }));
    }
    const credential = b.action === "connect" ? { token: typeof b.token === "string" ? b.token.trim() : "", account: typeof b.account === "string" ? b.account.trim() : undefined } : store.key(host, provider);
    if (!credential) throw new ReachError("Connect this provider first.");
    let result;
    try { result = await verifyReachProvider(provider, credential.token, credential.account); }
    catch (error) {
      const message = error instanceof Error && /^(Enter |The provider|Postiz returned|Meta returned|Syften returned)/.test(error.message) ? error.message : "Could not reach the provider. Check your connection and try again.";
      // A failed check revokes the usable status; a failed replacement leaves the earlier key intact.
      if (b.action === "check" && connections[provider]) {
        connections[provider] = { ...connections[provider]!, error: message };
        return reply({ state: store.save(host, state, { ...state, connections }), error: message }, 502);
      }
      throw new ReachError(message, 422);
    }
    const previous = connections[provider];
    connections[provider] = { provider, accounts: result.accounts, checkedAt: now,
      ...(result.accounts.some(x => x.id === previous?.selected && !x.disabled) ? { selected: previous!.selected } : {}) };
    const incoming = result.matches ? syftenOpportunities(result.matches, now) : [];
    const sources = new Map(state.opportunities.map(x => [x.url, x]));
    for (const source of incoming) if (!sources.has(source.url)) sources.set(source.url, source);
    return reply(store.save(host, state, { ...state, connections, opportunities: [...sources.values()], ...(provider === "syften" ? { feedCheckedAt: now } : {}) }, b.action === "connect" ? { provider, value: credential } : undefined));
  } catch (error) {
    return error instanceof SyntaxError ? reply({ error: "Invalid request." }, 400) : failed(error);
  } finally { store?.close(); }
}
