export const channels = ["Email", "Direct outreach", "Community", "Instagram", "Facebook", "WhatsApp", "Blog", "Paid ads"] as const;
export const decisions = ["Continue", "Revise", "Stop"] as const;

export type CampaignPlan = {
  title: string;
  audience: string;
  channel: typeof channels[number];
  goal: string;
  subject: string;
  message: string;
  url: string;
};
export type ContactState = "sent" | "skipped";
type Review = { decision: typeof decisions[number]; evidence: string; at: string };
export type FeedbackNote = { id: string; at: string; text: string; contactId?: string; outcome?: boolean };
export type Campaign = {
  id: string;
  host: string;
  plan: CampaignPlan;
  source?: "stackquest-beta";
  revision: number;
  approvedAt?: string;
  bufferIdea?: { organization: string; state: "saving" | "saved"; id?: string };
  contacts: Record<string, ContactState | undefined>;
  reached: number;
  feedback: FeedbackNote[];
  review?: Review;
  previousReviews?: Review[];
};
export type AudienceRead = {
  status: "ready" | "unavailable";
  contacts: { id: string; label: string; requestedAt: string | null; priorMail: boolean | null }[];
  message?: string;
};
export type CampaignResponse = { campaigns: Campaign[]; audience?: AudienceRead };
export type CampaignSummary = Pick<CampaignPlan, "title" | "audience" | "channel" | "goal"> & {
  host: string;
  stage: string;
  reached: number;
  outcomes: number;
};
export type CampaignCommand =
  | { action: "create" | "save"; plan: CampaignPlan }
  | { action: "approve" | "reopen" }
  | { action: "contact"; contactId: string; state: ContactState | "pending" }
  | { action: "draft"; contactId: string }
  | { action: "reach"; count: number }
  | { action: "feedback"; text: string; contactId?: string; outcome: boolean }
  | { action: "review"; decision: typeof decisions[number]; evidence: string };

export function usesBuffer(channel: CampaignPlan["channel"]): boolean {
  return channel === "Instagram" || channel === "Facebook" || channel === "Blog";
}

export function campaignCopy(plan: CampaignPlan): string {
  if (plan.message.includes("{{link}}")) return plan.message.replaceAll("{{link}}", () => plan.url);
  return [plan.message, plan.url].join("\n\n");
}

export function campaignReach(campaign: Campaign): number {
  return campaign.source ? Object.values(campaign.contacts).filter((state) => state === "sent").length : campaign.reached;
}

export function campaignActive(campaign: Campaign): boolean {
  return !!campaign.approvedAt && (!campaign.review || campaign.review.decision === "Continue");
}

export function campaignStage(campaign: Campaign): string {
  if (campaign.review?.decision === "Revise") return "Needs revision";
  if (campaign.review?.decision === "Stop") return "Stopped";
  if (!campaign.approvedAt) return "Draft";
  return campaignReach(campaign) ? "In progress" : "Ready to share";
}

function suggestedChange(note: string): [string, string] {
  if (/\b(app store|google play|download|install|testflight)\b/i.test(note)) {
    return ["Check the reported install path and repair the first link or handoff that fails.", "Verify the website-to-store flow on iOS and Android, including the reported entry URL."];
  }
  if (/\b(lesson|exercise|practice|question|onboarding)\b/i.test(note)) {
    return ["Reproduce the reported learning step in a fresh session. Adjust the specific instruction, control, or exercise that causes the friction.", "Repeat the same step from a new account and an existing account. Verify that completing the lesson still records progress."];
  }
  return ["Reproduce the reported behavior and propose the smallest change that addresses it.", "Record the reproduction steps and verify the change through the affected app flow."];
}

export function feedbackProposal(campaign: Campaign, note: FeedbackNote): string {
  const [change, verification] = suggestedChange(note.text);
  return [
    "## Feedback", note.text, "", "## Context", `Campaign: ${campaign.plan.title}`, "",
    "## Proposed change", change, "", "## Verification", verification,
  ].join("\n");
}
