// Read-only checks against the enrolled roster. A calendar date or complete
// series never grants consent to share any clip.
export function seriesCoverage(review, stories) {
  const enrolled = new Set(review.map((x) => x.host));
  const clips = stories.filter((p) => enrolled.has(p.host) && p.series && !p.series.merged);
  const volumeOf = (clip) => clip.series.volume ?? 1;
  const volumes = [...new Set([1, ...clips.map(volumeOf)])];
  const gaps = [];
  let complete = 0;
  for (const host of enrolled) {
    const episodes = clips.filter((s) => s.host === host && s.media?.hash && s.state !== "Skipped");
    const hashes = new Set(episodes.map((s) => s.media.hash));
    const valid = hashes.size === episodes.length && volumes.every((volume) => {
      const parts = episodes.filter((s) => volumeOf(s) === volume);
      return (
        parts.length === 5 &&
        parts.every((s) => s.series.title && s.series.size === 5 && s.series.title === parts[0].series.title) &&
        [1, 2, 3, 4, 5].every((n) => parts.some((s) => s.series.episode === n))
      );
    });
    if (valid) complete++;
    else gaps.push(host);
  }
  return { complete, episodes: clips.filter((x) => x.media).length, gaps };
}
