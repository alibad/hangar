import { fleetGuard } from "@/lib/fleet";
import { readPortfolio } from "@/lib/portfolio-data";
import { readProductAvatar, readProductOperations } from "@/lib/product-operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const host = params.get("host") ?? "";
  if (!Object.hasOwn(readPortfolio().operations, host)) return Response.json({ error: "This product’s account and event sources are not connected." }, { status: 404, headers });
  const avatar = params.get("avatar");
  if (avatar !== null) {
    if (!/^[\w-]{1,128}$/.test(avatar)) return new Response(null, { status: 400, headers });
    try {
      const image = await readProductAvatar(host, avatar);
      return image ? new Response(image.bytes, {
        headers: { ...headers, "Content-Type": image.mime, "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" },
      }) : new Response(null, { status: 404, headers });
    } catch {
      return new Response(null, { status: 502, headers });
    }
  }
  try {
    return Response.json(await readProductOperations(host), { headers });
  } catch {
    return Response.json({ error: "The product’s admin sources could not be read. Check Hangar’s Google Cloud read access, then retry." }, { status: 502, headers });
  }
}
