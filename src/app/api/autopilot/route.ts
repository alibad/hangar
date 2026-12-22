import { atlasBase, fleetGuard } from "@/lib/fleet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function autopilot(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  try {
    const body = request.method === "POST" ? await request.text() : undefined;
    if (body && new TextEncoder().encode(body).length > 32768) {
      return Response.json({ error: "Request is too large." }, { status: 413 });
    }
    const base = await atlasBase();
    const target = new URL(`${base}/api/autopilot`);
    const project = new URL(request.url).searchParams.get("project");
    if (request.method === "GET" && project) target.searchParams.set("project", project);
    const response = await fetch(target, {
      method: request.method, body, cache: "no-store", redirect: "error",
      headers: { "Content-Type": "application/json", "X-Hangar": "1" },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)]),
    });
    return new Response(response.body, {
      status: response.status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return Response.json({ error: "Autopilot is waiting for the local project engine." }, { status: 503 });
  }
}

export const GET = autopilot;
export const POST = autopilot;
