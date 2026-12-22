import { readFileSync } from "node:fs";
import { join } from "node:path";
import { portfolioDir } from "./portfolio-dir.mjs";

const plans = JSON.parse(readFileSync(join(portfolioDir(), "edition-campaigns.json"), "utf8"));
async function api(path, body) {
  const response = await fetch("http://127.0.0.1:8003/api/products/" + path, {
    method: body ? "POST" : "GET",
    headers: { "X-Hangar": "1", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Hangar returned " + response.status);
  return data;
}

for (const site of plans) {
  const { domain, offer, audience, problem, promise, action, activation, returnAction, experiment } = site;
  const briefPath = "preparation?product=" + domain;
  const campaignsPath = "campaigns?host=" + domain;
  const record = await api(briefPath);
  if (!record.brief) {
    const brief = { offer, audience, problem, promise, action, activation, returnAction, experiment };
    await api(briefPath, { ...record, brief });
  }
  const url = new URL(site.landing, "https://" + domain);
  url.search = new URLSearchParams({ utm_source: "instagram", utm_medium: "organic_social", utm_campaign: site.handle }).toString();
  const { campaigns } = await api(campaignsPath);
  if (!campaigns.some(c => c.plan.title === site.series || c.plan.url === url.href)) {
    await api(campaignsPath, {
      action: "create",
      plan: { title: site.series, audience, channel: "Instagram", goal: activation, message: site.items[0][2], url: url.href },
    });
  }
  const saved = (await api(campaignsPath)).campaigns.find(c => c.plan.url === url.href);
  console.log(domain, (await api(briefPath)).revision, saved?.plan.title, saved?.approvedAt ? "approved" : "draft");
}
