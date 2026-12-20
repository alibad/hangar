import { fleetGuard } from "@/lib/fleet";
import { googleToken, productsReport } from "@/lib/products";
import { assessmentQuery, summarizeAssessments } from "@/lib/assessment-experiments";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  const days = new URL(request.url).searchParams.get("days") === "7" ? 7 : 28;
  try {
    const product = (await productsReport()).products.find(p => p.id === "inner-quest");
    const properties = product?.usage.properties ?? [];
    if (properties.length !== 1 || !/^\d+$/.test(properties[0].id)) {
      return Response.json({ error: "Connect a single GA4 property to Inner Quest in Products." }, { status: 409, headers });
    }
    const { token, project } = await googleToken();
    const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${properties[0].id}:runReport`, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json",
        ...(project ? { "x-goog-user-project": project } : {}) },
      body: JSON.stringify(assessmentQuery(days)),
    });
    if (!res.ok) throw Error("GA4 report unavailable");
    return Response.json(summarizeAssessments(await res.json(), days), { headers });
  } catch {
    return Response.json({ error: "Could not read GA4. Check the Analytics connection and retry." }, { status: 502, headers });
  }
}
