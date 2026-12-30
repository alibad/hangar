import { fleetGuard } from "@/lib/fleet";
import { GroupInputError } from "@/lib/google-groups";
import { changeGroup, readGroups } from "@/lib/google-groups-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

/** GET the Google Group of every product that has one; POST { product, group } sets one, and an empty group clears it. */
export async function GET(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  try { return Response.json({ groups: await readGroups() }, { headers }); }
  catch (error) { return Response.json({ error: (error as Error).message }, { status: 500, headers }); }
}

export async function POST(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  const raw = await request.text();
  if (raw.length > 1024) return Response.json({ error: "Request is too large" }, { status: 413, headers });
  let body: unknown;
  try { body = JSON.parse(raw || "{}"); } catch { return Response.json({ error: "Send a product and its group." }, { status: 400, headers }); }
  try { return Response.json({ groups: await changeGroup(body) }, { headers }); }
  catch (error) { return Response.json({ error: (error as Error).message }, { status: error instanceof GroupInputError ? 400 : 500, headers }); }
}
