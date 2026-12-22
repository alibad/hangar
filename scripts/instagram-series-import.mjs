// Import the reviewed local roster's five-episode story packs as private drafts only.
// Usage: node scripts/instagram-series-import.mjs STUDIO_DIR PRODUCTION_DIR [--follow]
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { openStudio, dateInDubai, field, slot } from "../src/lib/instagram/store.ts";
import { digest, readClip } from "../src/lib/instagram/media.ts";
import assert from "node:assert/strict";
const [root, folder, mode] = process.argv.slice(2);
assert(existsSync(join(root, "studio.sqlite")));
const read = (name) => JSON.parse(readFileSync(join(folder, name), "utf8"));
const roster = read("reel-manifest.json");
const series = ["a", "b", "c"].flatMap((x) => read("series-" + x + ".json"));
assert.equal(roster.length, 35);
assert.deepEqual(
  series.map((s) => s.host),
  roster.map((r) => r.id),
);
assert.equal(new Set(series.flatMap((s) => s.episodes.map((p) => p.hook))).size, 175);
assert.equal(new Set(series.flatMap((s) => s.episodes.map((p) => p.caption))).size, 175);
const report = [],
  seen = new Set(),
  limit = Date.now() + 30 * 60 * 1000;
const db = openStudio(root);
function ensureRoster() {
  const enrolled = db.get("review");
  assert.equal(enrolled.length, 35);
  assert.deepEqual(
    enrolled.map((t) => t.host),
    roster.map((t) => t.id),
  );
}
async function checkClip(i, e, item) {
  const name = String(i + 1).padStart(2, "0") + "-" + (e + 1) + ".mp4",
    file = join(folder, "stories", name);
  while (!existsSync(file) && mode === "--follow" && Date.now() < limit) await wait(3000);
  const bytes = readFileSync(file),
    hash = digest(bytes);
  assert(!seen.has(hash) && bytes.length > 100000 && bytes.length < 64 * 1024 * 1024, name);
  seen.add(hash);
  const meta = JSON.parse(
    execFileSync(
      "ffprobe",
      [
        "-hide_banner",
        "-v",
        "error",
        "-show_entries",
        "stream=codec_type,codec_name,width,height,pix_fmt,sample_rate,r_frame_rate,duration,nb_frames",
        "-of",
        "json",
        file,
      ],
      { encoding: "utf8", timeout: 90000 },
    ),
  );
  const video = meta.streams.find((x) => x.codec_type === "video"),
    audio = meta.streams.find((x) => x.codec_type === "audio");
  const duration = Number(video?.duration);
  assert(
    video &&
      video.width === 720 &&
      video.height === 1280 &&
      video.codec_name === "h264" &&
      video.r_frame_rate === "24/1" &&
      video.pix_fmt === "yuv420p" &&
      Number(video.nb_frames) === 24 * duration &&
      [16, 20].includes(duration),
    name,
  );
  assert(
    audio &&
      audio.codec_name === "aac" &&
      +audio.sample_rate === 48000 &&
      Math.abs(+audio.duration - duration) < 0.1,
    name,
  );
  assert.equal(item.beats.length, 3);
  const destination = join(root, hash + ".mp4");
  if (!existsSync(destination)) writeFileSync(destination, bytes, { flag: "wx", mode: 0o600 });
  await readClip(root, hash);
  const lines = [item.hook, ...item.beats];
  return {
    file: "stories/" + name,
    media: { hash, seconds: duration, kind: "Illustrated story · original instrumental" },
    shot: lines.map((s, j) => (j * duration) / 4 + "–" + ((j + 1) * duration) / 4 + "s · " + s).join("\n"),
  };
}
try {
  ensureRoster();
  for (const [i, s] of series.entries()) {
    assert.equal(s.episodes.length, 5);
    const clips = [];
    for (const [e, item] of s.episodes.entries()) clips.push(await checkClip(i, e, item));
    const episodes = db.tx(() => {
      ensureRoster();
      const cards = db.all().filter((p) => p.host === s.host);
      const existing = cards.filter((p) => p.series?.title === s.title);
      assert(!existing.length || existing.length === 5, "Partial series for " + s.host);
      const busy = new Set(
        cards.filter((x) => x.state !== "Skipped").map((x) => dateInDubai(Date.parse(x.when))),
      );
      let day = 1;
      while (
        Array.from({ length: 5 }, (_, j) => dateInDubai(Date.parse(slot(day + j)))).some((d) => busy.has(d))
      )
        day++;
      return s.episodes.map((item, e) => {
        const { media, file, shot } = clips[e];
        const prior = existing.find((p) => p.series.episode === e + 1);
        if (prior)
          assert(
            prior.hook === item.hook && prior.media?.hash === media.hash && prior.caption === item.caption,
            "A saved episode changed. Keep the owner edit for " + s.host,
          );
        assert(prior || !cards.some((x) => x.media?.hash === media.hash), "Duplicate media for " + s.host);
        const episode =
          prior ||
          db.save(
            {
              id: randomUUID(),
              revision: 0,
              host: s.host,
              series: { title: field(s.title, 60), episode: e + 1, size: 5 },
              hook: field(item.hook, 110),
              format: "Illustrated series",
              shot: field(shot, 1000),
              caption: field(item.caption, 2200),
              media,
              when: slot(day + e),
              state: "Draft",
            },
            "private series created",
          );
        return {
          id: episode.id,
          episode: e + 1,
          file,
          hash: media.hash,
          seconds: media.seconds,
          hook: item.hook,
          caption: item.caption,
          beats: item.beats,
        };
      });
    });
    report.push({ host: s.host, brand: roster[i].name, title: s.title, hold: roster[i].hold, episodes });
    const dest = join(folder, "stories", "verified.json");
    writeFileSync(dest + ".partial", JSON.stringify(report, null, 2), { mode: 0o600 });
    renameSync(dest + ".partial", dest);
    console.log("verified", report.length, s.host, episodes.length);
  }
} finally {
  db.close();
}
