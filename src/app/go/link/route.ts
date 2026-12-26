import { ownerSettings, verifyOwner } from "../../../../relay/owner.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" };

type Settings = { owner?: unknown; computers?: { name: string; relay: string; key: string }[] };
function read(): Settings { try { return JSON.parse(process.env.HANGAR_LINK || "{}"); } catch { return {}; } }

/** Whether sign-in is set up. The client id is public by design; it appears in every Google sign-in address. */
export function GET() {
  const settings = read();
  const owner = ownerSettings(settings.owner);
  return Response.json({ clientId: owner && settings.computers?.length ? owner.clientId : null }, { headers });
}

/**
 * Where the owner's computers are. It answers one Google account and keeps nothing: the list is a deployment setting,
 * and the computer itself checks the same sign-in again before it lets a phone in.
 */
export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return Response.json({ error: "Open Hangar directly." }, { status: 403, headers });
  const settings = read();
  const owner = ownerSettings(settings.owner);
  if (!owner || !settings.computers?.length) return Response.json({ error: "Google sign-in is not set up yet. Use a QR code from your Mac." }, { status: 503, headers });
  const size = Number(request.headers.get("content-length"));
  const body = size > 0 && size < 6000 ? await request.json().catch(() => null) : null;
  if (!await verifyOwner(body?.token, owner)) return Response.json({ error: "This Google account has no Hangar to open." }, { status: 403, headers });
  return Response.json({ computers: settings.computers.map(({ name, relay, key }) => ({ name, relay, key })) }, { headers });
}
