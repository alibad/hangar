import { atlasBase, fleetGuard } from "@/lib/fleet";
import { handoffBody } from "@/lib/mobile";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function POST(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  const size = Number(request.headers.get("content-length"));
  const input = request.headers.get("content-type") === "application/json" && size > 0 && size <= 1024
    ? handoffBody(await request.json().catch(() => null)) : null;
  if (!input) return Response.json({ error: "Review a Claude interruption first." }, { status: 400, headers });
  try {
    const response = await fetch((await atlasBase()) + "/api/work", {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(45000),
      headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify(input),
    });
    const data = await response.json();
    return Response.json(data, { status: response.status, headers });
  } catch {
    return Response.json({ error: "The engine did not confirm this request. Check Activity before trying again." }, { status: 502, headers });
  }
}
