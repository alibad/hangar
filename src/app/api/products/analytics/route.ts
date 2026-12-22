import { NextRequest, NextResponse } from "next/server";
import { fleetGuard } from "@/lib/fleet";
import {
  ANALYTICS_COOKIE, ANALYTICS_PATH, analyticsConnection, beginAnalyticsSignIn,
  completeAnalyticsSignIn, installAnalyticsClient, openAnalyticsSignIn,
} from "@/lib/products-analytics-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const cookie = { httpOnly: true, sameSite: "lax" as const, path: ANALYTICS_PATH };
const reply = (value: unknown, status = 200) => NextResponse.json(value, { headers, status });

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const callback = query.has("state") && (query.has("code") || query.has("error"));
  const inbound = new Headers(request.headers);
  if (callback) { inbound.delete("sec-fetch-site"); inbound.delete("origin"); }
  const denied = fleetGuard(new Request(request.url, { headers: inbound }));
  if (denied) return denied;
  const origin = `http://${request.headers.get("host")}`;
  if (query.has("ticket")) {
    const start = beginAnalyticsSignIn(origin, query.get("ticket") ?? "");
    if (!start) return reply({ error: "This sign-in link expired. Start again in Hangar." }, 400);
    const response = NextResponse.redirect(start.url, { status: 303, headers });
    response.cookies.set(ANALYTICS_COOKIE, start.cookie, { ...cookie, maxAge: 600 });
    return response;
  }
  if (!callback) return reply(await analyticsConnection());
  const finished = await completeAnalyticsSignIn(origin, query.get("state") ?? "", request.cookies.get(ANALYTICS_COOKIE)?.value ?? "",
    query.get("code") ?? "", query.has("error")).catch(() => null);
  const back = new URL("/", origin);
  back.searchParams.set("analytics", finished?.status ?? "failed");
  if (finished?.returnTo === "distribution") back.searchParams.set("products", "distribution");
  back.hash = "products";
  const response = NextResponse.redirect(back, { status: 303, headers });
  response.cookies.set(ANALYTICS_COOKIE, "", { ...cookie, maxAge: 0 });
  return response;
}

export async function POST(request: NextRequest) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  try {
    const raw = await request.text();
    if (raw.length > 8192) return reply({ error: "Choose a Google Desktop OAuth JSON under 8 KB." }, 413);
    const input = JSON.parse(raw);
    if (input?.action === "import") {
      await installAnalyticsClient(input.client);
      return reply(await analyticsConnection());
    }
    if (input?.action === "connect") {
      const local = new URL(`http://${request.headers.get("host")}`);
      if (local.hostname === "localhost") local.hostname = "127.0.0.1";
      const start = await openAnalyticsSignIn(local.origin, input.returnTo === "distribution" ? "distribution" : "products");
      return start ? reply(start) : reply({ error: "Import your Desktop OAuth JSON first." }, 409);
    }
    return reply({ error: "Choose an Analytics setup action." }, 400);
  } catch (error) {
    return reply({ error: error instanceof SyntaxError ? "The file is not valid JSON."
      : (error as Error).message?.startsWith("Choose the OAuth") ? (error as Error).message : "Hangar could not start Google Analytics setup." }, 400);
  }
}
