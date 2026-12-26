import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_GUIDE_HOSTS = new Set(["console.humanquest.net", "hangar.humanquest.net"]);
const PRIVATE_OPERATOR_HOSTS = new Set(["console.betenshi.com"]);
const PUBLIC_GUIDE_RESOURCES = new Set([
  "/guide", "/robots.txt", "/sitemap.xml", "/manifest.json", "/social/console.png",
  "/showcase/world.webp", "/showcase/models.webp", "/showcase/products.webp",
]);
const WALKTHROUGH_MEDIA = new Set(["/walkthroughs/hangar-overview.mp4", "/walkthroughs/hangar-overview.vtt"]);

function requestHost(req: NextRequest): string {
  return (req.headers.get("x-forwarded-host") || req.headers.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");
}

function isPublicGuideHost(req: NextRequest): boolean {
  const host = requestHost(req);
  return PUBLIC_GUIDE_HOSTS.has(host) || host.endsWith(".vercel.app");
}

// The dashboard polls these constantly to refresh itself — that's the console
// observing itself, not real traffic, and it would otherwise flood the feed and
// crowd out real requests. Skip them at ingest (GET only). Keep this in sync with
// the same list in lib/traffic.ts (edge middleware can't import that Node module).
const DASHBOARD_POLLS = new Set([
  "/api/assistant-usage", "/api/claude-usage", "/api/router-usage",
  "/api/health", "/api/host", "/api/gpu", "/api/metrics", "/api/services", "/api/resources", "/api/routing", "/api/llm", "/api/scout",
  "/api/qwen/health", "/api/qwen/progress", "/api/qwen/archive", "/api/qwen/images", "/api/qwen/prompts",
  "/api/sam3d/health", "/api/sam3/health", "/api/providers",
  // Static model metadata the studio and compare view each read on mount. Two
  // components + a dev remount meant four identical status-less rows every time
  // the page reloaded, which is what buried the real traffic.
  "/api/footprints", "/api/model-meta",
]);

/**
 * Which service a console route ultimately talks to, from its path alone.
 *
 * Only for routes the middleware logs — the ones that proxy with a real status
 * (image generate/edit) report their own target via a response header, because
 * theirs depends on the requested model rather than the URL.
 *
 * Deliberately only the mapping that is TRUE. A blanket `/api/qwen/*` → "qwen"
 * is wrong for most of them: archive, folders, images, jobs, prompts and stack
 * are console-side file and DB work that never touches :8021, and labelling them
 * as calls to the service would invent traffic that never happened. A missing
 * target is a blank cell; a wrong one is a lie you'd act on.
 */
function targetFromPath(pathname: string): string | null {
  const svc = /^\/api\/services\/([^/]+)/.exec(pathname); // start/stop/restart acts on that service
  return svc ? svc[1] : null;
}

// Record every hit to the console's OWN API surface into the traffic ring
// (source "console"). Fire-and-forget so it never adds latency to the request,
// and skip /api/traffic itself to avoid a feedback loop.
export function middleware(req: NextRequest) {
  const { pathname, origin, search } = req.nextUrl;

  // Public Human Quest domains are the installation guide, not an alternate
  // doorway into Ali's BeTenshi operator console. Keep the guide on its own
  // route and refuse every API call before it can reach a machine-backed
  // handler. console.betenshi.com deliberately does not match this branch.
  if (isPublicGuideHost(req)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Run Hangar locally to use its machine and model APIs." },
        { status: 404 },
      );
    }
    // Expose the public guide and its exact media and SEO resources.
    // Machine APIs remain refused above; unrelated operator paths redirect to
    // the public entry rather than becoming duplicate HTTP-200 documents.
    // /guide must also pass: it is the internal rewrite target of /.
    if (pathname === "/") {
      const guide = req.nextUrl.clone();
      guide.pathname = "/guide";
      const response = NextResponse.rewrite(guide);
      response.headers.set("Cache-Control", "no-store, max-age=0");
      return response;
    }
    if (!PUBLIC_GUIDE_RESOURCES.has(pathname) && !(process.env.HANGAR_PUBLISH_WALKTHROUGH === "1" && WALKTHROUGH_MEDIA.has(pathname))) {
      return NextResponse.redirect(new URL("/", req.url), 308);
    }
  }

  if (!pathname.startsWith("/api/")) {
    const response = NextResponse.next();
    if (PRIVATE_OPERATOR_HOSTS.has(requestHost(req))) {
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    return response;
  }
  // Skip: the /api/traffic ingest channel; qwen generate/edit (they self-report a
  // real response status via withTraffic); and the dashboard's own status polling.
  const skip =
    pathname === "/api/mobile/pair" ||
    (req.method === "GET" && pathname.startsWith("/api/mobile")) ||
    pathname.startsWith("/api/planquest/") ||
    (req.method === "GET" && ((pathname.startsWith("/api/atlas/") || pathname.startsWith("/api/world/")) || pathname.startsWith("/api/fleet"))) ||
    // One Library page asks for a hundred posters; that is browsing, not traffic.
    (req.method === "GET" && pathname.startsWith("/api/library")) ||
    (req.method === "POST" && /^\/api\/fleet\/[^/]+\/inference$/.test(pathname)) ||
    pathname.startsWith("/api/traffic") ||
    pathname === "/api/qwen/generate" ||
    pathname === "/api/qwen/edit" ||
    pathname === "/api/image/generate" ||
    pathname === "/api/image/edit" ||
    pathname === "/api/chat" ||
    (req.method === "POST" && pathname.startsWith("/api/services/")) ||
    pathname === "/api/image/cloud-edit" ||
    (req.method === "GET" && DASHBOARD_POLLS.has(pathname));
  if (!skip) {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;
    fetch(new URL("/api/traffic", origin), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ts: Date.now(), service: "console", method: req.method,
        path: pathname + search, ip, target: targetFromPath(pathname),
        caller: req.headers.get("x-source"),
      }),
    }).catch(() => {
      /* best-effort: visibility must never break a request */
    });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|go(?:$|[.]html$|[.]webmanifest$|-worker[.]js$|/app[.](?:js|css)$|/licenses[.]txt$|/link$)).*)"],
};
