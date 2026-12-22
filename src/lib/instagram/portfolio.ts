import type { InstagramAccounts } from "../portfolio-data-shared";
import type { Brand, Studio } from "./store";

// World can change a product's public host. Keep the existing Reel library ID.
export function libraryId(id: string, accounts?: Pick<InstagramAccounts, "aliases">) {
  return accounts && Object.hasOwn(accounts.aliases, id) ? accounts.aliases[id] : id;
}

type WorldRepo = { id: string; fullName?: string | null; sites?: { logo?: { hash: string } | null }[] };

/** The logo World found in the first of these repositories that has one, each named "owner/name" or just "name". */
export function worldLogo(repos: WorldRepo[], names: string[]) {
  for (const name of names.map((n) => n.toLowerCase())) {
    for (const { id, fullName, sites } of repos) {
      const full = fullName?.toLowerCase();
      if (full !== name && full?.split("/")[1] !== name) continue;
      const hash = sites?.find((s) => s.logo?.hash)?.logo?.hash;
      if (hash) return `/api/world/local/proxy/logo?repo=${encodeURIComponent(id)}&v=${encodeURIComponent(hash)}`;
    }
  }
}

export function accountRows(data: Studio) {
  const review = new Map(data.review?.map((r) => [r.host, r]));
  const saved = new Map(data.setup?.entries.map((e) => [e.host, e]));
  return data.brands.map((brand: Brand) => {
    const row = review.get(brand.id);
    const entry = saved.get(brand.id);
    const handle = row?.handle || entry?.handle || brand.account?.profile.replace(/^@/, "");
    const hold = brand.paused
      ? "This app is paused in Studio."
      : row?.hold || data.destinations[brand.id]?.issue;
    const ready = row?.delivery === "api" || (row?.delivery === "browser" && !!row.composer);
    const status =
      brand.paused || (hold && !handle) ? "held" : ready ? "ready" : handle ? "verify" : "missing";
    const clips = data.stories.filter((p) => p.host === brand.id && p.media && p.state !== "Skipped");
    return { brand, row, handle, hold, entry, status, clips };
  });
}

// Dated observations are display-only. They cannot authorize a delivery.
export function metaObservation(accounts: Pick<InstagramAccounts, "observations"> | undefined, id: string, handle?: string) {
  return accounts?.observations.find((x) => x.host === id && x.handle === handle)?.note;
}
