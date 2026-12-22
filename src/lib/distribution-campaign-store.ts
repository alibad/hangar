import { randomUUID } from "node:crypto";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { campaignReach, campaignStage, channels, decisions, type Campaign, type CampaignPlan, type CampaignSummary } from "./distribution-campaign-shared";

export class CampaignError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export function text(value: unknown, label: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new CampaignError(`${label} needs 1 to ${max} characters.`);
  }
  return value.trim();
}

export function validatePlan(input: unknown): CampaignPlan {
  if (!input || typeof input !== "object") throw new CampaignError("Enter the campaign details.");
  const raw = input as Record<string, unknown>;
  if (!channels.includes(raw.channel as CampaignPlan["channel"])) throw new CampaignError("Choose a channel.");
  const channel = raw.channel as CampaignPlan["channel"];
  const url = URL.parse(text(raw.url, "Destination", 1200));
  if (!url || url.protocol !== "https:" || url.username || url.password) throw new CampaignError("Enter a public HTTPS destination.");
  return {
    title: text(raw.title, "Title", 140),
    audience: text(raw.audience, "Audience", 300),
    goal: text(raw.goal, "Outcome to measure", 180),
    subject: channel === "Email" ? text(raw.subject, "Subject", 160) : "",
    message: text(raw.message, "Message", channel === "Email" ? 4000 : 8000),
    url: url.href,
    channel,
  };
}

/** `starters` are the owner's prepared campaigns. Each is listed until saved, and saved the first time its product opens. */
export function openCampaignStore(file: string, starters: Campaign[] = []) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  closeSync(openSync(file, "a", 0o600));
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY, host TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS campaigns_host ON campaigns(host);
  `);
  const list = db.prepare("SELECT payload FROM campaigns WHERE host = ? ORDER BY rowid DESC");
  const get = db.prepare("SELECT payload FROM campaigns WHERE host = ? AND id = ?");
  const insert = db.prepare("INSERT OR IGNORE INTO campaigns(id, host, revision, payload) VALUES (?, ?, ?, ?)");
  const update = db.prepare("UPDATE campaigns SET revision = ?, payload = ? WHERE host = ? AND id = ? AND revision = ?");

  return {
    summaries(): CampaignSummary[] {
      const rows = db.prepare(`SELECT payload FROM campaigns WHERE rowid IN
        (SELECT MAX(rowid) FROM campaigns GROUP BY host)`).all();
      const campaigns = rows.map(row => JSON.parse(String(row.payload)) as Campaign);
      for (const starter of starters) if (!campaigns.some(campaign => campaign.host === starter.host)) campaigns.push(starter);
      return campaigns.map(campaign => {
        const { title, audience, channel, goal } = campaign.plan;
        return { host: campaign.host, title, audience, channel, goal, stage: campaignStage(campaign),
          reached: campaignReach(campaign), outcomes: campaign.feedback.filter(note => note.outcome).length };
      });
    },
    list(host: string): Campaign[] {
      for (const starter of starters) if (starter.host === host) insert.run(starter.id, host, 0, JSON.stringify(starter));
      return list.all(host).map((row) => JSON.parse(String(row.payload)) as Campaign);
    },
    get(host: string, id: string): Campaign {
      const row = get.get(host, id);
      if (!row) throw new CampaignError("Campaign not found.", 404);
      return JSON.parse(String(row.payload)) as Campaign;
    },
    create(host: string, plan: CampaignPlan): Campaign {
      const campaign: Campaign = { id: randomUUID(), host, plan, contacts: {}, reached: 0, feedback: [], revision: 0 };
      insert.run(campaign.id, host, 0, JSON.stringify(campaign));
      return campaign;
    },
    update(campaign: Campaign, expected: number, patch: Partial<Campaign>): Campaign {
      const next = { ...campaign, ...patch, revision: expected + 1 };
      const result = update.run(next.revision, JSON.stringify(next), campaign.host, campaign.id, expected);
      if (result.changes !== 1) throw new CampaignError("This campaign changed in another tab. Reload it and retry.", 409);
      return next;
    },
    close: () => db.close(),
  };
}

export function reviewDecision(value: unknown) {
  if (!decisions.includes(value as typeof decisions[number])) throw new CampaignError("Choose a review decision.");
  return value as typeof decisions[number];
}
