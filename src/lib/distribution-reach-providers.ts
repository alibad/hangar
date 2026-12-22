import type { Opportunity, ReachAccount, ReachProvider } from "./distribution-reach-shared";

type Fetch = typeof fetch;
const record = (x: unknown): Record<string, unknown> => x && typeof x === "object" ? x as Record<string, unknown> : {};
const str = (x: unknown, limit = 300) => typeof x === "string" ? x.slice(0, limit) : "";

async function readProvider(url: string, token: string, post: boolean, fetcher: Fetch) {
  const response = await fetcher(url, {
    method: post ? "POST" : "GET", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `${url.startsWith("https://api.postiz.com/") ? "" : "Bearer "}${token}`, ...(post ? { "Content-Type": "application/json" } : {}) },
    // Syften's documented items/get is a read operation, despite its POST method.
    ...(post ? { body: JSON.stringify({ limit: 20, query: "site:reddit.com offline transcri*", show: "ai_accepted" }) } : {}),
  });
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403
    ? "The provider rejected this credential or its account permissions. Check access and try again."
    : response.status === 429 ? "The provider rate limit was reached. Wait before checking again." : "The provider is unavailable. Try checking again later.");
  const data: unknown = await response.json();
  if (record(data).error) throw new Error("The provider did not authorize this account lookup.");
  return data;
}

/** Fixed read endpoints only. No send, publish, upload, registration or subscription operations. */
export async function verifyReachProvider(provider: ReachProvider, token: string, account?: string, fetcher: Fetch = fetch): Promise<{ accounts: ReachAccount[]; matches?: unknown[] }> {
  if (!/^[\x21-\x7e]{12,2048}$/.test(token)) throw new Error("Enter a valid API credential.");
  if (provider === "postiz") {
    const raw = await readProvider("https://api.postiz.com/public/v1/integrations", token, false, fetcher);
    if (!Array.isArray(raw)) throw new Error("Postiz returned an unexpected account list.");
    return { accounts: raw.filter(x => ["instagram", "instagram-standalone"].includes(str(record(x).identifier))).map(x => {
      const a = record(x);
      return { id: str(a.id), name: str(a.name) || str(a.profile), detail: str(a.profile) || "Instagram · Postiz", channel: "Instagram" as const, disabled: a.disabled !== false };
    }).filter(a => a.id && a.name) };
  }
  if (provider === "whatsapp") {
    if (!account || !/^\d{5,30}$/.test(account)) throw new Error("Enter your WhatsApp Business Account ID from Meta Business settings.");
    const raw = record(await readProvider(`https://graph.facebook.com/v25.0/${account}/phone_numbers?fields=id,display_phone_number,verified_name&limit=100`, token, false, fetcher));
    if (!Array.isArray(raw.data)) throw new Error("Meta returned an unexpected phone-number list.");
    return { accounts: raw.data.map(x => { const a = record(x); return {
      id: str(a.id), name: str(a.verified_name) || "WhatsApp Business", detail: str(a.display_phone_number), phone: str(a.display_phone_number), channel: "WhatsApp" as const, disabled: !str(a.display_phone_number),
    }; }).filter(a => a.id) };
  }
  if (provider === "syften") {
    const raw = await readProvider("https://syften.com/api/0.1/items/get", token, true, fetcher);
    if (!Array.isArray(raw)) throw new Error("Syften returned an unexpected match list.");
    return { accounts: [], matches: raw };
  }
  throw new Error("Unsupported provider.");
}

export function syftenOpportunities(matches: unknown[], observedAt: string): Opportunity[] {
  const known = new Set<string>();
  return matches.flatMap(x => {
    const a = record(record(x).item);
    let u: URL;
    try { u = new URL(str(a.item_url, 2000)); } catch { return []; }
    if (a.backend !== "reddit" || u.protocol !== "https:" || !["www.reddit.com", "reddit.com"].includes(u.hostname) || u.username || u.password || u.port || !/^\/r\/\w+\/comments\/[a-z0-9]+(?:\/[\w-]*)?(?:\/[a-z0-9]+)?\/?$/i.test(u.pathname)) return [];
    const url = `https://www.reddit.com${u.pathname}`;
    if (known.has(url)) return [];
    known.add(url);
    const timestamp = str(a.timestamp);
    return [{ id: `syften-${Buffer.from(url).toString("base64url").slice(0, 240)}`, url, community: `r/${u.pathname.split("/")[2]}`, title: str(a.title, 250) || "Reddit discussion", context: str(a.text, 1400),
      fit: "Unreviewed" as const, reason: "Matched your Syften account’s stored Reddit feed for offline transcription. Assess the actual need before drafting.", caution: "Community rules, product fit and permission to reply have not been checked.", observedAt, ...(timestamp && Number.isFinite(Date.parse(timestamp)) ? { postedAt: new Date(timestamp).toISOString() } : {}), source: "Syften" as const }];
  });
}
