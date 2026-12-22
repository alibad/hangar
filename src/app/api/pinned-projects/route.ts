import { fleetGuard } from "@/lib/fleet";
import { changeProjectPin, PinInputError, readProjectPins } from "@/lib/pinned-projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  try {
    return Response.json(await readProjectPins(), { headers });
  } catch {
    return Response.json({ error: "Hangar couldn’t read your pinned projects." }, { status: 500, headers });
  }
}

export async function POST(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  const raw = await request.text();
  if (raw.length > 4096) return Response.json({ error: "The pin action is too large." }, { status: 413, headers });
  let action: unknown;
  try {
    action = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Send a valid pin action." }, { status: 400, headers });
  }
  try {
    return Response.json(await changeProjectPin(action), { headers });
  } catch (error) {
    return error instanceof PinInputError
      ? Response.json({ error: error.message }, { status: 400, headers })
      : Response.json({ error: "Hangar couldn’t save your pinned projects." }, { status: 500, headers });
  }
}
