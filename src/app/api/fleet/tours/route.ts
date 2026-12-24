import { fleetGuard } from "@/lib/fleet";
import { toursView } from "@/lib/tours";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET: whether app tours can be opened on this computer, and from which paired computer they play. */
export async function GET(request: Request) {
  const denied = fleetGuard(request); if (denied) return denied;
  return Response.json(await toursView(), { headers: { "Cache-Control": "no-store" } });
}
