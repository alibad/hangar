// Made-up products for recording Hangar. Its real page lists the owner's numbers and people's feedback.
const day = 86400000,
  ago = (days) => new Date(Date.now() - days * day).toISOString();
const product = (id, name, domain, people, before, fresh, open, released, shipped = 1) => ({
  id,
  name,
  domain,
  icon: null,
  sites: domain ? [{ project: id, domain, repo: null }] : [],
  repos: [],
  publicRepos: [],
  feedback: { week: fresh, open, total: open + fresh + 6, latest: [], where: [] },
  releases: {
    last: { at: ago(released), state: "READY", project: id, message: null },
    week: shipped,
    failed: 0,
    lastFailure: null,
  },
  usage: { week: people, previous: before, properties: [] },
  attention: fresh,
  quiet: false,
});
const products = [
  product("harbor", "Harbor", "harbor.example", 240, 210, 3, 5, 0.4, 4),
  product("juniper", "Juniper", "juniper.example", 85, 60, 2, 3, 1, 2),
  product("systemdesigner", "Systemdesigner", "systemdesigner.net", 320, 290, 1, 2, 2, 3),
  product("lantern", "Lantern", "lantern.example", 130, 142, 0, 1, 3),
  product("tidepool", "Tidepool", "tidepool.example", 54, 40, 0, 0, 4),
  product("orchard", "Orchard", "orchard.example", 76, 71, 1, 4, 5),
  product("meadow", "Meadow", "meadow.example", 38, 30, 0, 2, 6),
  product("compass", "Compass", "compass.example", 112, 98, 0, 1, 6),
];
const notes = [
  ["harbor", "Could the calendar start on Sunday?"],
  ["harbor", "The new search is much faster"],
  ["juniper", "Export button is hard to find on a phone"],
  ["systemdesigner", "More practice for load balancers, please"],
  ["orchard", "Dark mode looks great"],
];
const total = (pick) => products.reduce((sum, p) => sum + pick(p), 0);

module.exports = async (page) => {
  await page.route(/\/api\/products(\?|$)/, async (route) => {
    // Keep the shape the running version sends, and none of its contents.
    const real = await (await route.fetch()).json();
    const empty = (v) => (Array.isArray(v) ? [] : v && typeof v === "object" ? {} : null);
    const portfolio = Object.fromEntries(
      Object.entries(real.portfolio || {}).map(([k, v]) => [k, empty(v)]),
    );
    portfolio.tours = { systemdesigner: "system" };
    portfolio.accounts = { aliases: {}, observations: [] };
    const at = ago(0.02),
      source = { ok: true, at, message: "" };
    await route.fulfill({
      json: {
        schema: real.schema,
        generatedAt: at,
        products,
        inbox: notes.map(([id, title], i) => ({
          repo: "sample/" + id,
          number: i + 1,
          title,
          url: "https://example.com/",
          at: ago(i * 0.6 + 0.1),
          open: true,
          labels: [],
          product: id,
        })),
        totals: {
          feedbackWeek: total((p) => p.feedback.week),
          feedbackOpen: total((p) => p.feedback.open),
          usersWeek: total((p) => p.usage.week),
          usersPrevious: total((p) => p.usage.previous),
          releasesWeek: total((p) => p.releases.week),
          failedWeek: 0,
        },
        sources: { vercel: source, github: source, analytics: { ...source, state: "ready" } },
        configured: true,
        refreshing: false,
        stale: false,
        portfolio,
      },
    });
  });
};
