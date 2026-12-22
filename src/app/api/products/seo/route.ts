import { fleetGuard } from "@/lib/fleet";
import { readSeoReport, refreshSeoReport } from "@/lib/product-seo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  try { return Response.json(await readSeoReport(), { headers }); }
  catch { return Response.json({ error: "Unable to read the saved SEO assessment." }, { status: 500, headers }); }
}

export async function POST(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  if (request.headers.get("X-Hangar") !== "1") return Response.json({ error: "Use the Hangar SEO assessment action." }, { status: 403, headers });
  try { return Response.json(await refreshSeoReport(), { headers }); }
  catch { return Response.json({ error: "Unable to complete the SEO assessment." }, { status: 500, headers }); }
}
