import { fleetGuard } from "@/lib/fleet";
import { readPortfolio } from "@/lib/portfolio-data";
import { readPeople, type PeopleAnswer } from "@/lib/real-people-sources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type PeopleResponse = { products: PeopleAnswer[] };

/** GET each product's real-people funnel, read live from the product with its read-only key. */
export async function GET(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json({ products: await readPeople(readPortfolio().people) } satisfies PeopleResponse, { headers });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500, headers });
  }
}
