import { join } from "node:path";
import { DATA_DIR } from "@/lib/db";
import { readPortfolio } from "@/lib/portfolio-data";
import { fleetGuard } from "@/lib/fleet";
import { BufferError, bufferKey, bufferOrganizations, connectBuffer, createBufferIdea } from "@/lib/distribution-buffer";
import { campaignActive, campaignCopy, usesBuffer } from "@/lib/distribution-campaign-shared";
import { CampaignError, openCampaignStore, text } from "@/lib/distribution-campaign-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function failed(error: unknown) {
  return error instanceof BufferError || error instanceof CampaignError
    ? reply({ error: error.message }, error.status)
    : reply({ error: "Hangar could not complete the Buffer handoff." }, 502);
}

export async function GET(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  try {
    const key = await bufferKey();
    return reply({ connected: !!key, ...(key && new URL(request.url).searchParams.get("organizations") === "1" ? { organizations: await bufferOrganizations(key) } : {}) });
  } catch (error) { return failed(error); }
}

export async function POST(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  try {
    const raw = await request.text();
    if (raw.length > 4096) return reply({ error: "This request is too large." }, 413);
    const body = JSON.parse(raw);
    if (body?.action === "connect") return reply({ connected: true, organizations: await connectBuffer(body.key) });
    if (body?.action !== "idea") return reply({ error: "Unknown Buffer action." }, 400);
    const key = await bufferKey();
    if (!key) return reply({ error: "Connect Buffer from Tools first." }, 409);
    const organization = text(body.organization, "Buffer organization", 200);
    const organizations = await bufferOrganizations(key);
    if (!organizations.some((entry) => entry.id === organization)) return reply({ error: "Choose an organization on your Buffer account." }, 400);
    const host = text(body.host, "Product", 254);
    const id = text(body.id, "Campaign", 100);
    const store = openCampaignStore(join(DATA_DIR, "distribution-campaigns.sqlite"), readPortfolio().campaigns);
    try {
      const campaign = store.get(host, id);
      if (campaign.revision !== body.revision) throw new CampaignError("The campaign changed. Reload it and check the message.", 409);
      if (!campaignActive(campaign) || !usesBuffer(campaign.plan.channel) || campaign.source) {
        return reply({ error: "Approve a social or blog draft before saving it in Buffer." }, 400);
      }
      if (campaign.bufferIdea) return reply({ error: "This campaign already has a Buffer handoff. Check Ideas before making another copy." }, 409);
      store.update(campaign, campaign.revision, { bufferIdea: { organization, state: "saving" } });
      let idea: string;
      try {
        idea = await createBufferIdea(key, organization, campaign.plan.title, campaignCopy(campaign.plan));
      } catch (error) {
        if (error instanceof BufferError && !error.uncertain) {
          const current = store.get(host, id);
          store.update(current, current.revision, { bufferIdea: undefined });
        }
        const current = store.get(host, id);
        return reply({ campaign: current, error: error instanceof BufferError ? error.message : "Buffer did not confirm the save. Check Ideas." }, 502);
      }
      const current = store.get(host, id);
      return reply({ campaign: store.update(current, current.revision, { bufferIdea: { organization, state: "saved", id: idea } }) });
    } finally { store.close(); }
  } catch (error) {
    if (error instanceof SyntaxError) return reply({ error: "Invalid Buffer request." }, 400);
    return failed(error);
  }
}
