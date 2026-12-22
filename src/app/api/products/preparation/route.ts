import { join } from "node:path";
import { DATA_DIR } from "@/lib/db";
import { fleetGuard } from "@/lib/fleet";
import { validateRecord } from "@/lib/distribution-brief";
import { distributionRecord } from "@/lib/distribution-brief-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
  const product = new URL(request.url).searchParams.get("product");
  if (!product || !/^[a-z0-9][a-z0-9._:/-]{0,255}$/i.test(product)) return reply({ error: "Select a product." }, 400);
  try {
    const file = join(DATA_DIR, "distribution-briefs.sqlite");
    if (request.method === "GET") return reply(distributionRecord(file, product));
    const raw = await request.text();
    if (raw.length > 24000) return reply({ error: "Shorten the brief." }, 413);
    const update = validateRecord(JSON.parse(raw));
    if (!update) return reply({ error: "Check the fields. Each count must fit within the preceding group." }, 400);
    const result = distributionRecord(file, product, update);
    return result ? reply(result) : reply({ error: "Someone else saved changes. Copy your edits and refresh before saving." }, 409);
  } catch (error) {
    return reply({ error: "Could not read or save this product’s preparation." }, error instanceof SyntaxError ? 400 : 503);
  }
}

export { handle as GET, handle as POST };
