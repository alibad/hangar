import type { Outreach } from "./portfolio-data-shared";

export type ReachProvider = "postiz" | "whatsapp" | "syften";
export type ReachChannel = "Reddit" | "Instagram" | "WhatsApp";
export type Opportunity = {
  id: string; url: string; community: string; title: string; context: string;
  fit: "Consider" | "Research" | "Unreviewed"; reason: string; caution: string;
  observedAt: string; postedAt?: string; source: "Research snapshot" | "Syften";
};
export type ReachAccount = { id: string; name: string; detail: string; channel: "Instagram" | "WhatsApp"; disabled: boolean; phone?: string };
export type ReachConnection = { provider: ReachProvider; checkedAt: string; accounts: ReachAccount[]; selected?: string; error?: string };
export type ReachDraft = { sourceId: string; channel: ReachChannel; text: string; asset?: string; updatedAt: string };
export const testerOutcomes = ["pending", "next-step", "completed", "stuck", "withdrawn"] as const;
export type ResearchVolunteer = {
  id: string; label: string; source: string; optedInAt: string;
  outcome: typeof testerOutcomes[number];
  friction?: string;
};
export type ReachState = {
  revision: number; opportunities: Opportunity[]; skipped: string[]; drafts: ReachDraft[];
  connections: Partial<Record<ReachProvider, ReachConnection>>; feedCheckedAt?: string;
  volunteers?: ResearchVolunteer[];
};
export const reachProviders: ReachProvider[] = ["postiz", "whatsapp", "syften"];
export const reachChannels: ReachChannel[] = ["Reddit", "Instagram", "WhatsApp"];

export function redditUrl(value: unknown): string | null {
  try {
    const u = new URL(String(value));
    if (u.protocol !== "https:" || !["www.reddit.com", "reddit.com"].includes(u.hostname) || u.username || u.password || u.port) return null;
    if (!/^\/r\/[\w]+\/comments\/[a-z0-9]+(?:\/[\w-]*)?(?:\/[a-z0-9]+)?\/?$/i.test(u.pathname)) return null;
    return `https://www.reddit.com${u.pathname}`;
  } catch { return null; }
}

export function initialReach(outreach?: Outreach): ReachState {
  return { revision: 0, skipped: [], drafts: [], connections: {}, opportunities: outreach?.reach?.opportunities ?? [] };
}

/** Starting copy for owner editing, never a generated claim about a person. */
export function startingReachDraft(reach: NonNullable<Outreach["reach"]>, source: Opportunity, channel: ReachChannel, landing: string): string {
  const { research, reddit, bySource, instagram, whatsapp } = reach.drafts;
  if (source.fit !== "Consider") return research;
  const draft = channel === "Reddit" ? bySource?.[source.id] ?? reddit : channel === "Instagram" ? instagram : whatsapp;
  return draft.replaceAll("{{link}}", landing);
}
