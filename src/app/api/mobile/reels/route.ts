import { fleetGuard } from "@/lib/fleet";
import { action, board, reviewLogos, root } from "@/lib/instagram/studio";
import { check, openStudio, StudioError } from "@/lib/instagram/store";
import { readClip } from "@/lib/instagram/media";
import { preview } from "@/lib/instagram/previews";
import { clipPart, reelBody, reelOperation } from "@/lib/instagram/reels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

async function handle(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  let db;
  try {
    db = openStudio(root);
    if (request.method === "GET") return Response.json(await board(db), { headers });
    const body = reelBody(await request.json().catch(() => null));
    check(body, "Unknown Reel operation.");
    if (body.action === "clip") {
      const p = db.all().find((x) => x.id === body.id);
      check(p?.media && p.media.hash === body.hash, "This video changed. Refresh and review again.", 404);
      const bytes = await readClip(root, p.media.hash);
      const from = Number(body.part) * clipPart;
      check(from < bytes.length, "Video unavailable.", 404);
      return Response.json({ parts: Math.ceil(bytes.length / clipPart), data: bytes.subarray(from, from + clipPart).toString("base64") }, { headers });
    }
    if (body.action === "logos") return Response.json({ logos: await reviewLogos(db) }, { headers });
    if (body.action === "stills") {
      const shots = body.shots as { id: string; hash: string }[];
      const known = new Set(db.all().map((p) => p.id + p.media?.hash));
      const stills = await Promise.all(shots.filter((s) => known.has(s.id + s.hash)).map(async (s) =>
        [s.hash, (await preview(root, s.hash, "still").catch(() => null))?.toString("base64") ?? ""]));
      return Response.json({ stills: Object.fromEntries(stills) }, { headers });
    }
    await action(db, reelOperation(body));
    return Response.json({ ok: true }, { headers });
  } catch (e) {
    return Response.json(
      { error: e instanceof StudioError ? e.message : "Reels are unavailable. Open Instagram in Hangar on your computer." },
      { status: e instanceof StudioError ? e.status : 503, headers });
  } finally {
    db?.close();
  }
}
export { handle as GET, handle as POST };
