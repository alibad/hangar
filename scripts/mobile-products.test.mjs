import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "esbuild";
import sharp from "sharp";
import { productArt } from "../src/lib/product-art.ts";
import { seal, maxFrame } from "../relay/wire.mjs";

const product = {
  id: "sample", name: "Sample", domain: "sample.vercel.app", icon: null,
  repos: ["team/backend"], sites: [{ repo: "Team/App", domain: "sample.vercel.app" }],
  publicRepos: [], feedback: { week: 3, open: 4 }, usage: { week: 20, previous: 10 },
  releases: { week: 2, failed: 1, last: { at: "2026-12-01", state: "ready", message: "private commit" } },
  attention: 1, quiet: false,
};

test("the same site, repository and favicon ordering serves desktop and phone", () => {
  const logos = new Map([["team/backend", { id: "other", hash: "b" }], ["team/app", { id: "app", hash: "a" }]]);
  const p = { ...product, icon: "https://example.com/icon.png", domain: "example.com" };
  assert.deepEqual(productArt(p, logos), { icon: p.icon, logo: logos.get("team/app"), favicon: "https://example.com/favicon.ico" });
  assert.equal(productArt(product, logos).favicon, null);
});

test("private projection includes small cached artwork, site work, focus and unknown metrics", async t => {
  const { outputFiles } = await build({
    entryPoints: ["src/lib/mobile-portfolio.ts"], bundle: true, write: false, format: "cjs",
    platform: "node", packages: "external",
    plugins: [{ name: "isolated-islands", setup(b) {
      b.onResolve({ filter: /\/island-store$/ }, () => ({ path: "islands", namespace: "fixture" }));
      b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: "export const islandStore={apply:doc=>doc}" }));
    } }],
  });
  const lib = {};
  new Function("require", "module", outputFiles[0].text)(createRequire(import.meta.url), lib);
  const { mobileProducts } = lib.exports;
  const png = await sharp({ create: { width: 512, height: 512, channels: 3, background: "blue" } }).png().toBuffer();
  let reads = 0;
  t.mock.method(globalThis, "fetch", async url => {
    const path = new URL(url).pathname;
    if (path === "/api/atlas") return Response.json({
      families: [{ id: "home", name: "Home" }],
      repos: [{ id: "app", fullName: "team/app", family: "home", attention: "focus", sites: [{ logo: { hash: "a" } }] }],
    });
    assert.equal(path, "/api/logo");
    reads++;
    return new Response(png);
  });
  const report = { products: [product], totals: { feedbackWeek: 3, usersWeek: 20, releasesWeek: 2, failedWeek: 1 },
    sources: { github: { ok: true }, analytics: { ok: false }, vercel: { ok: true } } };
  const result = { errors: [] };
  await mobileProducts(report, result);
  await mobileProducts(report, result);
  assert.equal(reads, 1);
  const [p] = result.products;
  assert.equal(p.island, "Home");
  assert.ok(p.focused && p.starred && p.needs);
  assert.deepEqual(p.repos, ["team/backend", "team/app"]);
  assert.equal(p.users, null);
  assert.equal(result.totals.users, null);
  assert.equal(p.failed, 1);
  assert.equal(p.fresh, 3);
  assert.doesNotMatch(JSON.stringify(result), /private commit|\/api\/|127\.0\.0\.1/);
  assert.match(p.image, /^data:image\/webp;base64,/);
  const image = await sharp(Buffer.from(p.image.split(",")[1], "base64")).metadata();
  assert.deepEqual([image.width, image.height, image.format], [80, 80, "webp"]);
  assert.ok(seal(result, new Uint8Array(32)).length < maxFrame - 36);
});

test("the standalone UI shares product components without the catalog or desktop transport", async () => {
  const result = await build({ entryPoints: ["relay/client.tsx"], platform: "browser", bundle: true, write: false,
    outdir: "unused", metafile: true, minify: true, jsx: "automatic", target: "safari16" });
  const inputs = Object.keys(result.metafile.inputs);
  for (const file of ["src/components/products/product-surface.tsx", "src/components/products/product-surface.css",
    "src/app/workspace-tokens.css", "src/app/mobile/mobile-console.tsx"]) assert.ok(inputs.includes(file), file);
  assert.ok(!inputs.some(file => /^(config|var|src\/app\/api)\/|\/local-console\.tsx|\/mobile-portfolio\.ts/.test(file)));
  for (const file of result.outputFiles) assert.doesNotMatch(file.text, /["'`]\/api\/|127\.0\.0\.1|localhost|\/Users\//);
});
