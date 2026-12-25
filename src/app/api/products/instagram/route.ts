import { fleetGuard } from "@/lib/fleet";
import { action, contentTools, mailPreview, root, state } from "@/lib/instagram/studio";
import { openStudio, check, StudioError } from "@/lib/instagram/store";
import { readClip } from "@/lib/instagram/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
async function handle(req: Request) {
  const denied = fleetGuard(req);
  if (denied) return denied;
  let db;
  try {
    db = openStudio(root);
    const params = new URL(req.url).searchParams;
    if (req.method === "GET" && params.has("video")) {
      const p = db.all().find((x) => x.id === params.get("video"));
      check(p?.media && p.media.hash === params.get("v"), "Video unavailable.", 404);
      const bytes = await readClip(root, p.media.hash);
      const range = req.headers.get("range");
      const attrs = { ...headers, "Content-Type": "video/mp4", "Accept-Ranges": "bytes" };
      if (!range) return new Response(new Uint8Array(bytes), { headers: attrs });
      const m = /^bytes=(\d+)-(\d*)$/.exec(range),
        start = Number(m?.[1]),
        end = Math.min(Number(m?.[2] || bytes.length - 1), bytes.length - 1);
      if (!m || start > end || start >= bytes.length)
        return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + bytes.length } });
      return new Response(new Uint8Array(bytes.subarray(start, end + 1)), {
        status: 206,
        headers: { ...attrs, "Content-Range": `bytes ${start}-${end}/${bytes.length}` },
      });
    }
    if (req.method === "GET" && params.get("mail") === "preview")
      return new Response(await mailPreview(db), { headers: { ...headers, "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'self'" } });
    if (req.method === "GET" && params.has("tools")) return Response.json({ tools: contentTools(db) }, { headers });
    if (req.method === "POST") {
      const upload = req.headers.get("content-type") === "video/mp4";
      const max = upload ? 64 * 1024 * 1024 : 24000;
      const size = Number(req.headers.get("content-length"));
      check(size > 0 && size <= max, "Request too large or missing length.", 413);
      const bytes = new Uint8Array(await req.arrayBuffer());
      check(bytes.length === size, "Incomplete upload.");
      const body = upload
        ? {
            action: "upload",
            id: params.get("id"),
            host: params.get("host"),
            revision: Number(params.get("revision")),
            profileRevision: Number(params.get("profileRevision")),
          }
        : JSON.parse(new TextDecoder().decode(bytes));
      check(body && typeof body === "object", "Invalid operation.");
      await action(db, body, upload ? bytes : undefined);
    }
    const studio = await state(db);
    const product = params.get("summary");
    if (req.method === "GET" && product) {
      const stories = studio.stories.filter(story => story.host === product);
      const count = (state: typeof stories[number]["state"]) => stories.filter(story => story.state === state).length;
      return Response.json({
        enrolled: studio.brands.some(brand => brand.id === product),
        drafts: count("Draft"), scheduled: count("Scheduled"), published: count("Published"), recorded: count("Recorded"),
        measured: stories.filter(story => story.metrics?.length).length,
      }, { headers });
    }
    return Response.json(studio, { headers });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof StudioError
            ? e.message
            : "Cannot load Instagram studio. Refresh the local console and check World.",
      },
      { status: e instanceof StudioError ? e.status : 503, headers },
    );
  } finally {
    db?.close();
  }
}
export { handle as GET, handle as POST };
