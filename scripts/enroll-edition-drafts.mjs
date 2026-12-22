import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { portfolioDir } from "./portfolio-dir.mjs";

const [root, films] = process.argv.slice(2);
assert(root && films && existsSync(join(root, "studio.sqlite")), "Pass the local Instagram Studio directory and the edition films directory");
assert(existsSync(new URL("../src/lib/instagram/store.ts", import.meta.url)), "Run enrollment in the local Instagram Studio checkout");
const { openStudio, slot } = await import("../src/lib/instagram/store.ts");
const { ingest, readClip } = await import("../src/lib/instagram/media.ts");
const plans = JSON.parse(readFileSync(join(portfolioDir(), "edition-campaigns.json"), "utf8"));
const rollout = JSON.parse(readFileSync(join(portfolioDir(), "instagram-rollout.json"), "utf8"));
const db = openStudio(root);
try {
  for (const { domain, handle, audience, activation, items } of plans) {
    if (db.get("review")?.some(item => item.host === domain)) continue;
    const [name, bio, link] = rollout[domain].brief;
    const clips = new Map();
    for (const [hook, , , file] of items) {
      if (!file) continue;
      const clip = await ingest(root, readFileSync(join(films, file)), "Walkthrough", hook);
      await readClip(root, clip.hash);
      clips.set(file, clip);
    }
    db.tx(() => {
      const roster = db.get("review");
      assert(Array.isArray(roster), "Initialize the local review roster first");
      if (roster.some(item => item.host === domain)) return;
      assert(!db.all().some(item => item.host === domain), "Review existing drafts for " + domain);
      assert(!db.brands().some(item => item.id === domain), "Review existing profile for " + domain);
      db.profile({ id: domain, name, bio, link, handle, audience, goal: activation, revision: 0 });
      const stories = items.map(([hook, shot, caption, film], index) => {
        const story = db.seed(domain, slot(index + 1), [hook, film ? "Walkthrough" : "Editorial brief", shot, caption]);
        return film ? db.save({ ...story, media: clips.get(film) }, "import edition walkthrough") : story;
      });
      db.set("review", [...roster, { host: domain, storyId: stories[0].id, destination: link, delivery: "none" }]);
      console.log(domain, stories.length, "drafts,", clips.size, "videos");
    });
  }
} finally {
  db.close();
}
