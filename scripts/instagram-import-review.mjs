// Local, one-time enrollment. Never imports a publishing authorization.
import { openStudio, slot, dateInDubai, field } from "../src/lib/instagram/store.ts";
import { readClip } from "../src/lib/instagram/media.ts";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const [root, folder] = process.argv.slice(2);
assert(existsSync(join(root, "studio.sqlite")));
const load = (name) => JSON.parse(readFileSync(join(folder, name), "utf8"));
const picks = load("reel-manifest.json"),
  briefs = load("next-edition.json");
const seen = new Set(picks.map((x) => x.id));
assert(picks.length && seen.size === picks.length && briefs.length === picks.length);
const db = openStudio(root);
try {
  for (const pick of picks) await readClip(root, pick.mp4_sha256);
  db.tx(() => {
    const cards = db.all(),
      brands = db.brands();
    const review = picks.map((pick, index) => {
      const { id: host, reel: storyId, composer, hold, destination } = pick;
      const story = cards.find((x) => x.id === storyId && x.host === host);
      assert(story?.media?.hash === pick.mp4_sha256 && story.caption === pick.caption, host);
      const b = brands.find((x) => x.id === host);
      assert(!b?.paused && briefs[index].host === host, host);
      const delivery =
        pick.account_status === "Composer verified"
          ? "browser"
          : pick.account_status === "Access unconfirmed"
            ? "unverified"
            : "none";
      const handle = delivery === "none" ? undefined : field(pick.account, 31).replace(/^@/, "");
      if (delivery === "browser") {
        assert(/^https:\/\/business\.facebook\.com\/latest\/reels_composer\/\?asset_id=\d+$/.test(composer));
        assert(!b || b.handle === handle, host);
      }
      return {
        host,
        storyId,
        handle,
        ownerConfirmed: handle && pick.owner_confirmed === true ? true : undefined,
        composer: delivery === "browser" ? composer : undefined,
        hold: hold || undefined,
        destination,
        delivery,
      };
    });
    const prior = db.get("review");
    if (prior)
      assert.deepEqual(prior, JSON.parse(JSON.stringify(review)), "Roster changed. Reconcile manually.");
    db.set("review", review);
    let added = 0;
    for (const { host, title, caption, shot } of briefs) {
      const key = "brief:" + host + ":" + title;
      if (db.get(key)) continue;
      const occupied = new Set(
        cards.filter((x) => x.host === host).map((x) => dateInDubai(Date.parse(x.when))),
      );
      let n = 1;
      while (occupied.has(dateInDubai(Date.parse(slot(n))))) n++;
      const p = db.seed(host, slot(n), [
        field(title, 110),
        "Editorial brief",
        field(shot, 1000),
        field(caption, 2200),
      ]);
      db.set(key, p.id);
      added++;
    }
    console.log({ verified: review.length, added });
  });
} finally {
  db.close();
}
