import { atlasBase, fleetGuard } from "@/lib/fleet";
import { getHost } from "@/lib/host";
import type { ActivityBoard } from "@/lib/mobile";
import { workspaceResponse } from "@/lib/workspace-response";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  try {
    const response = await fetch((await atlasBase()) + "/api/mobile", {
      cache: "no-store", redirect: "error", signal: AbortSignal.any([request.signal, AbortSignal.timeout(30000)]),
    });
    const data = await workspaceResponse<ActivityBoard>(response);
    return Response.json({ ...data, host: getHost().name }, { headers });
  } catch {
    return Response.json({ error: "Agent activity is unavailable. Check the project engine on your computer." }, { status: 503, headers });
  }
}
