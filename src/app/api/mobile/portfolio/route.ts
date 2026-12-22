import { mobileProducts } from "@/lib/mobile-portfolio";
import { readPortfolio } from "@/lib/portfolio-data";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { DATA_DIR } from "@/lib/db";
import { fleetGuard } from "@/lib/fleet";
import { GATE_PORT } from "@/lib/fleet-policy";
import { ensureGate } from "@/lib/tailnet";
import { tailnet } from "@/lib/tailnet-cli";
import { campaignReach, campaignStage, type Campaign } from "@/lib/distribution-campaign-shared";
import { PRODUCTS_SCHEMA, type ProductsReport } from "@/lib/products-shared";
import type { Marketing, Portfolio } from "@/lib/mobile";

export const dynamic = "force-dynamic";

function readRows(file: string, query: string) {
  const db = new DatabaseSync(file, { readOnly: true });
  try { return db.prepare(query).all(); }
  finally { db.close(); }
}

export async function GET(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  const portfolio: Portfolio = { products: [], at: null, marketing: [], errors: [], connection: { status: "Unavailable", url: null, phones: 0 } };
  try {
    const report = JSON.parse(await readFile(join(DATA_DIR, "products.json"), "utf8")) as ProductsReport;
    if (report.schema !== PRODUCTS_SCHEMA) throw new Error();
    await mobileProducts(report, portfolio, readPortfolio());
  } catch { portfolio.errors.push("Refresh the Products report on desktop to load product metrics."); }
  const byHost = new Map<string, Marketing>();
  const get = (host: string) => {
    const entry = byHost.get(host) || { host, campaign: [], drafts: null, scheduled: null, published: null };
    byHost.set(host, entry);
    return entry;
  };
  try {
    for (const row of readRows(join(DATA_DIR, "distribution-campaigns.sqlite"), "SELECT payload FROM campaigns ORDER BY rowid DESC")) {
      const c = JSON.parse(String(row.payload)) as Campaign;
      const { title, goal, channel } = c.plan;
      get(c.host).campaign.push({ title, goal, channel, stage: campaignStage(c), reached: campaignReach(c), outcomes: c.feedback.filter(f => f.outcome).length });
    }
  } catch { portfolio.errors.push("Saved campaigns are unavailable."); }
  try {
    const counts = readRows(join(DATA_DIR, "instagram", "studio.sqlite"), `SELECT host,
      SUM(json_extract(body,'$.state')='Draft') AS drafts, SUM(json_extract(body,'$.state')='Scheduled') AS scheduled,
      SUM(json_extract(body,'$.state')='Published') AS published FROM cards GROUP BY host`);
    for (const row of counts) {
      Object.assign(get(String(row.host)), { drafts: Number(row.drafts), scheduled: Number(row.scheduled), published: Number(row.published) });
    }
  } catch { portfolio.errors.push("Instagram counts are unavailable."); }
  portfolio.marketing = [...byHost.values()];
  try {
    const gate = await ensureGate();
    const net = await tailnet();
    portfolio.connection = {
      status: !gate.on ? "Sharing disabled" : !net.self ? "Tailscale disconnected" : gate.listening ? "Private connection" : "Listener unavailable",
      phones: net.phones?.filter(p => p.online).length || 0,
      url: gate.listening && net.self ? "http://" + net.self.ip + ":" + GATE_PORT + "/mobile" : null,
    };
  } catch { portfolio.errors.push("Phone connection status unavailable."); }
  return Response.json(portfolio, { headers: { "Cache-Control": "private, no-store" } });
}
