import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fleetGuard } from "@/lib/fleet";
import { PORTFOLIO_DIR } from "@/lib/portfolio-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET one profile picture from the portfolio folder. */
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  const { name } = await params;
  if (!/^[a-z0-9][a-z0-9._-]{0,80}$/i.test(name) || name.includes("..")) return new Response(null, { status: 400 });
  try {
    return new Response(new Uint8Array(await readFile(join(PORTFOLIO_DIR, "marks", `${name}.png`))), {
      headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
    });
  } catch { return new Response(null, { status: 404 }); }
}
