import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { isPrivateIp } from "next/dist/server/is-private-ip";
import sharp from "sharp";
import { islandStore } from "./island-store";
import { engineAddress } from "./project-engine";
import { flatRepos } from "./project-groups";
import { productArt } from "./product-art";
import { discontinuedProducts, priorityOf, productRepositories, productsByIsland, productTargets, type Plans, type PriorityAtlas } from "./project-priorities";
import { emptyPortfolio } from "./portfolio-files";
import { withoutProducts, type ProductsReport } from "./products-shared";
import type { MobileProduct, Portfolio } from "./mobile";

// Only the Mac resolves artwork. Pin a public address for this request, never follow
// a site-provided redirect or pass cookies, and cap both encoded and decoded input.
export async function siteImage(raw: string, signal: AbortSignal) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.port || !url.hostname.includes(".")) throw Error();
  const { address } = await lookup(url.hostname, { family: 4 });
  if (isPrivateIp(address)) throw Error();
  return new Promise<Buffer>((resolve, reject) => {
    get(url, { signal, agent: false, family: 4, lookup: (_, __, cb) => cb(null, address, 4) }, response => {
      if (response.statusCode !== 200 || !response.headers["content-type"]?.startsWith("image/")) {
        response.destroy(); reject(Error()); return;
      }
      const chunks: Buffer[] = [];
      let length = 0;
      response.on("data", chunk => {
        length += chunk.length;
        if (length > 1024 * 1024) response.destroy(Error());
        else chunks.push(chunk);
      });
      response.on("error", reject);
      response.on("end", () => resolve(Buffer.concat(chunks)));
    }).on("error", reject);
  });
}

export async function thumbnail(input: Buffer) {
  // A multi-size favicon may wrap PNGs inside an ICO directory.
  if (input.readUInt32LE(0) === 65536) {
    let largest = 0, image = input;
    for (let i = 0; i < Math.min(64, input.readUInt16LE(4)); i++) {
      const pos = 6 + i * 16, offset = input.readUInt32LE(pos + 12), size = input.readUInt32LE(pos + 8);
      if (size > largest && offset + size <= input.length && input.toString("ascii", offset + 1, offset + 4) === "PNG") {
        largest = size; image = input.subarray(offset, offset + size);
      }
    }
    input = image;
  }
  const bytes = await sharp(input, { limitInputPixels: 4096 * 4096 }).resize(80, 80).webp({ quality: 82 }).toBuffer();
  if (bytes.length > 6400) throw Error();
  return "data:image/webp;base64," + bytes.toString("base64");
}

const cache = new Map<string, { expires: number; image: Promise<string | undefined> }>();
function artwork(art: ReturnType<typeof productArt>) {
  const key = JSON.stringify(art);
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.image;
  if (cache.size >= 256) cache.delete(cache.keys().next().value!);
  const image = (async () => {
    for (const source of [art.icon, art.logo, art.favicon]) {
      if (!source) continue;
      try {
        const signal = AbortSignal.timeout(3500);
        if (typeof source === "string") return await thumbnail(await siteImage(source, signal));
        const res = await fetch(engineAddress() + "/api/logo?repo=" + encodeURIComponent(source.id), { signal, redirect: "error", cache: "no-store" });
        if (res.ok) return await thumbnail(Buffer.from(await res.arrayBuffer()));
      } catch { /* Try the next desktop fallback. */ }
    }
  })();
  const entry = { image, expires: Date.now() + 3600000 };
  cache.set(key, entry);
  void image.then(result => { if (!result) entry.expires = Date.now() + 300000; });
  return image;
}

export async function mobileProducts(report: ProductsReport, portfolio: Portfolio, plans: Plans = emptyPortfolio()) {
  const { sources: { github, analytics, vercel } } = report;
  portfolio.at = report.generatedAt;
  let atlas: PriorityAtlas | undefined;
  try {
    const response = await fetch(engineAddress() + "/api/atlas", { signal: AbortSignal.timeout(2500), redirect: "error", cache: "no-store" });
    if (!response.ok) throw Error();
    const doc: PriorityAtlas & Parameters<typeof islandStore.apply>[0] = await response.json();
    const world = await islandStore.apply(doc);
    // Products name repositories, so a project in several of them counts as each one here.
    atlas = { ...world, repos: flatRepos(world.repos) as PriorityAtlas["repos"] };
  } catch { portfolio.errors.push("World groups and focus are unavailable."); }
  // What you stopped is not part of the portfolio on the phone either.
  const current = withoutProducts(report, discontinuedProducts(report.products, plans, atlas ?? null));
  const t = current.totals;
  portfolio.totals = { fresh: github.ok ? t.feedbackWeek : null, users: analytics.ok ? t.usersWeek : null,
    releases: vercel.ok ? t.releasesWeek : null, failed: vercel.ok ? t.failedWeek : null };
  const logos = new Map(atlas?.repos.flatMap(r => r.fullName ? [[r.fullName.toLowerCase(), {
    id: r.id, hash: r.sites?.find(s => s.logo)?.logo?.hash, attention: priorityOf(r),
  }] as const] : []));
  const targets = productTargets(current.products, logos, plans, atlas?.productAttention);
  const groups = atlas ? productsByIsland(current.products, atlas) : [{ name: "Portfolio", products: current.products }];
  const pending: (() => Promise<void>)[] = [];
  const images = new Map<string, string>();
  portfolio.products = groups.flatMap(group => group.products.map(p => {
    const target = targets.get(p.id);
    const last = vercel.ok && p.releases.last;
    const product: MobileProduct = {
      id: p.id, name: p.name, domain: p.domain, repos: productRepositories(p), publicRepos: p.publicRepos,
      hosts: [...new Set([p.domain, ...p.sites.map(site => site.domain)].filter((h): h is string => !!h))],
      island: group.name, focused: target?.inFocus, starred: target?.allFocused, quiet: p.quiet, needs: p.attention > 0,
      open: github.ok ? p.feedback.open : null, fresh: github.ok ? p.feedback.week : null,
      users: analytics.ok ? p.usage.week : null, previous: analytics.ok ? p.usage.previous : null,
      releases: vercel.ok ? p.releases.week : null, failed: vercel.ok ? p.releases.failed : null,
      last: last ? { at: last.at, state: last.state } : null,
    };
    pending.push(async () => {
      const image = await artwork(productArt(p, logos));
      if (image) images.set(p.id, image);
    });
    return product;
  }));
  // Do not hold up status and metrics on a slow site. Later polls reuse warmed artwork.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const workers = Array.from({ length: 6 }, async () => { while (pending.length) await pending.shift()!(); });
  portfolio.loadingImages = await Promise.race([Promise.all(workers).then(() => false),
    new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(true), 1600); })]);
  clearTimeout(timer);
  // Leave room in the 1 MiB encrypted relay frame for campaigns and the envelope.
  let remaining = 320 * 1024;
  for (const product of portfolio.products) {
    const image = images.get(product.id);
    if (!image || image.length > remaining) continue;
    product.image = image;
    remaining -= image.length;
  }
}
