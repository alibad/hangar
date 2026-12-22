import { fleetGuard } from "@/lib/fleet";
import { control } from "@/lib/mobile-relay";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function POST(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  const size = Number(request.headers.get("content-length"));
  if (request.headers.get("origin") !== "http://" + request.headers.get("host") ||
      request.headers.get("x-source") || request.headers.get("content-type") !== "application/json" ||
      !(size > 0 && size < 512)) return Response.json({ error: "Open Connect on this computer." }, { status: 403, headers });
  const data = await request.json().catch(() => null);
  if (!data || typeof data.action !== "string" || !["temporary", "funnel", "stop", "status", "offer", "approve", "cancel", "revoke"].includes(data.action))
    return Response.json({ error: "Unknown request." }, { status: 400, headers });
  try {
    return Response.json(await control(data.action, data.id), { headers });
  } catch {
    return Response.json({ error: data.action === "temporary" ?
      "Could not open a Quick Tunnel. Check the relay build and cloudflared on this computer." :
      data.action === "funnel" ? "Could not start the stable link. Check Tailscale on this computer." :
      "The pairing changed or expired. Refresh and try again." }, { status: 409, headers });
  }
}
