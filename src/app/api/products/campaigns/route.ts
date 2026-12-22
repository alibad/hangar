import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { DATA_DIR } from "@/lib/db";
import { readPortfolio } from "@/lib/portfolio-data";
import { fleetGuard } from "@/lib/fleet";
import { stackQuestAudience } from "@/lib/distribution-audience";
import { campaignActive, campaignCopy, campaignReach, type Campaign } from "@/lib/distribution-campaign-shared";
import { CampaignError, openCampaignStore, reviewDecision, text, validatePlan } from "@/lib/distribution-campaign-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };
const reply = (body: unknown, status = 200) => Response.json(body, { headers, status });
const open = () => openCampaignStore(join(DATA_DIR, "distribution-campaigns.sqlite"), readPortfolio().campaigns);

function hostFrom(request: Request) {
  const value = new URL(request.url).searchParams.get("host");
  if (!value || !/^[a-z0-9](?:[a-z0-9.-]{0,248}[a-z0-9])?\.[a-z]{2,30}$/.test(value)) {
    throw new CampaignError("Select a product.");
  }
  return value;
}

function failure(error: unknown) {
  return error instanceof CampaignError ? reply({ error: error.message }, error.status)
    : reply({ error: "Hangar could not load or save this campaign." }, 500);
}

async function readAudience() {
  try {
    const records = await stackQuestAudience();
    return { status: "ready", contacts: records.map(({ id, label, requestedAt, priorMail }) => ({ id, label, requestedAt, priorMail })) };
  } catch {
    return { status: "unavailable", contacts: [], message: "Stack Quest’s waitlist could not be read. Check local Google Cloud access and retry." };
  }
}

export async function GET(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  try {
    if (new URL(request.url).searchParams.get("portfolio") === "1") {
      const store = open();
      try { return reply({ campaigns: store.summaries() }); } finally { store.close(); }
    }
    const host = hostFrom(request);
    const store = open();
    let campaigns: Campaign[];
    try { campaigns = store.list(host); } finally { store.close(); }
    const includeAudience = new URL(request.url).searchParams.get("audience") === "1";
    const audience = includeAudience && campaigns.some((entry) => entry.source) ? await readAudience() : undefined;
    return reply({ campaigns, audience });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  try {
    const host = hostFrom(request);
    const raw = await request.text();
    if (raw.length > 16_384) throw new CampaignError("This update is too large.", 413);
    const command = JSON.parse(raw) as Record<string, unknown> | null;
    if (!command || typeof command !== "object") throw new CampaignError("Enter a campaign update.");
    const store = open();
    try {
      if (command.action === "create") return reply({ campaign: store.create(host, validatePlan(command.plan)) }, 201);
      const campaign = store.get(host, text(command.id, "Campaign", 100));
      const revision = command.revision;
      if (revision !== campaign.revision) throw new CampaignError("This campaign changed in another tab. Reload it and retry.", 409);
      const now = new Date().toISOString();
      const save = (patch: Partial<Campaign>) => reply({ campaign: store.update(campaign, revision, patch) });
      if (command.action === "save") {
        if (campaign.approvedAt) throw new CampaignError("Reopen the draft to edit it.");
        const plan = validatePlan(command.plan);
        if (campaign.source && (plan.channel !== "Email" || plan.audience !== campaign.plan.audience)) {
          throw new CampaignError("Keep this access update tied to the iPhone email requests.");
        }
        return save({ plan });
      }
      if (command.action === "approve") {
        if (campaign.approvedAt) throw new CampaignError("This draft is already approved.");
        return save({ approvedAt: now });
      }
      if (command.action === "reopen") {
        if (!campaign.approvedAt || campaign.bufferIdea || campaignReach(campaign) || campaign.feedback.length || campaign.review) {
          throw new CampaignError("Create a new campaign to revise a message that has already been used.");
        }
        return save({ approvedAt: undefined });
      }
      if (!campaignActive(campaign)) throw new CampaignError("Approve an open draft before recording campaign activity.");
      const contactId = command.contactId === undefined ? undefined : text(command.contactId, "Recipient", 64);
      if (command.action === "draft" || command.action === "contact") {
        if (!contactId || !campaign.source) throw new CampaignError("Choose a waitlist recipient.");
        const records = await stackQuestAudience(false).catch(() => { throw new CampaignError("The waitlist is unavailable. Try again when it can be read.", 503); });
        const contact = records.find((record) => record.id === contactId);
        if (!contact) throw new CampaignError("This recipient no longer appears in the waitlist.", 404);
        const current = store.get(host, campaign.id);
        if (current.revision !== revision) throw new CampaignError("This campaign changed in another tab. Reload it and retry.", 409);
        if (command.action === "draft") {
          if (campaign.contacts[contactId]) throw new CampaignError("This recipient is already marked sent or skipped.");
          const fields = new URLSearchParams({ subject: campaign.plan.subject, body: campaignCopy(campaign.plan) });
          const address = contact.email.split("@").map(encodeURIComponent).join("@");
          return reply({ draft: `mailto:${address}?${fields.toString().replaceAll("+", "%20")}` });
        }
        const state = command.state;
        if (state !== "sent" && state !== "skipped" && state !== "pending") throw new CampaignError("Choose a recipient status.");
        if (state !== "sent" && campaign.feedback.some((entry) => entry.contactId === contactId)) {
          throw new CampaignError("This recipient already has feedback recorded.");
        }
        const contacts = { ...campaign.contacts };
        if (state === "pending") delete contacts[contactId];
        else contacts[contactId] = state;
        return save({ contacts });
      }
      if (command.action === "reach") {
        const count = command.count;
        if (campaign.source || typeof count !== "number" || !Number.isSafeInteger(count) || count < 0 || count > 1_000_000_000) {
          throw new CampaignError("Enter a valid reach count for this campaign.");
        }
        return save({ reached: count });
      }
      if (command.action === "feedback") {
        if (campaign.source && (!contactId || campaign.contacts[contactId] !== "sent")) {
          throw new CampaignError("Log the recipient’s sent email before recording their feedback.");
        }
        if (contactId && (!campaign.source || campaign.feedback.some((entry) => entry.contactId === contactId))) {
          throw new CampaignError("This recipient already has a reply logged.");
        }
        return save({ feedback: [...campaign.feedback, {
          id: randomUUID(), at: now, text: text(command.text, "Feedback", 1000), outcome: command.outcome === true, ...(contactId ? { contactId } : {}),
        }] });
      }
      if (command.action === "review") {
        return save({
          ...(campaign.review ? { previousReviews: [...campaign.previousReviews ?? [], campaign.review] } : {}),
          review: { decision: reviewDecision(command.decision), evidence: text(command.evidence, "Evidence and next action", 1000), at: now },
        });
      }
      throw new CampaignError("Unknown campaign update.");
    } finally { store.close(); }
  } catch (error) {
    if (error instanceof SyntaxError) return reply({ error: "Invalid campaign update." }, 400);
    return failure(error);
  }
}
