import type { Campaign } from "./distribution-campaign-shared";
import type { Opportunity } from "./distribution-reach-shared";
import type { Brief } from "./distribution-brief";
import type { DistributionActivityConfig } from "./product-distribution-shared";

/**
 * What the owner of this Hangar has written about their own products. None of it ships with the source: it is read
 * from the portfolio folder in Hangar's data folder (portfolio-data.ts), and every part of it may be missing.
 */

export type DistributionPlan = {
  name: string; aliases?: string[]; relatedRepos: string[]; landingPath: string; platforms: Record<string, string>;
  audience?: string; experiment?: string; activation?: string; returnAction?: string;
  /** Words people use for this product, for the app picker. */
  terms?: string;
  brief?: Partial<Brief>;
  firebaseActivity?: DistributionActivityConfig;
};
export type ProductGroup = { id: string; name: string; domain: string; members: string[]; repos: string[] };
export type ProductEdition = { id: string; name: string; domain: string };
export type PlanStarter = { audience?: string; channel?: string; next: string; measure: string; first?: boolean };
export type Monitoring = {
  admin: { label: string; url: string }; signals: string; feedback: string;
  feedbackRepos?: Record<string, string>; activity?: { labels: string[]; description: string };
};
export type InstagramPilot = { name: string; series: string; for: string; goal: string; link: string; items: string[][] };
export type InstagramAccounts = {
  /** The Meta business whose accounts "View in Meta" opens. */
  businessId?: string;
  /** A public host that changed, mapped to the Reel library ID it had before. */
  aliases: Record<string, string>;
  observations: { host: string; handle: string; note: string }[];
};
export type OutreachAsset = { id: string; label: string; detail: string; url: string };
export type ResearchPilot = {
  title: string; intro: string; exercise: string; goal: number;
  sources: { id: string; label: string; url: string | null; detail: string }[];
  context: string; links: { label: string; url: string }[]; invitation: string; steps: string[];
};
export type LearnerFeedback = {
  title: string; intro: string; review: string; reviewNote: string; reviewLabel: string; reviewUrl: string; email: string;
};
export type Outreach = {
  /** Reddit, Instagram and WhatsApp drafts for one product. "{{link}}" becomes its landing page. */
  reach?: {
    assets: OutreachAsset[]; opportunities: Opportunity[];
    drafts: { research: string; reddit: string; bySource?: Record<string, string>; instagram: string; whatsapp: string; inbound: string };
    /** Copy to offer when a caption uses one of the assets. */
    assetCaptions?: Record<string, { note: string; label: string; text: string }>;
  };
  pilot?: ResearchPilot;
  feedback?: LearnerFeedback;
};
export type OperationsSource = {
  project: string;
  users: { collection: string; joined: string; signIn: string; email: string; onboarding?: boolean; learning?: boolean };
  events?: { collection: string; type: string; actor: string; time: string;
    definitions: Record<string, { label: string; description: string; account?: boolean; aliases?: string[] }> };
  feedback?: { collection: string };
  avatarBucket?: string;
};
export type OperationsLinks = { users: string; events?: string; feedback?: string };
export type FirstTaskFunnel = {
  host: string; name: string; project: string; sites: string[]; sitesNote?: string;
  playPackage?: string; playUrl?: string; appleId?: string;
};

/** Where a product serves its real-people funnel, and the .env.local variable that holds its read-only key. */
export type PeopleSource = { name?: string; report: string; keyEnv: string };

export type PortfolioData = {
  distribution: Record<string, DistributionPlan>;
  groups: ProductGroup[];
  editions: Record<string, ProductEdition[]>;
  monitoring: Record<string, Monitoring>;
  seo: Record<string, { name: string; pages: string[]; keywords: string[] }>;
  starters: Record<string, PlanStarter>;
  tours: Record<string, string>;
  operations: Record<string, { links: OperationsLinks; source: OperationsSource }>;
  outreach: Record<string, Outreach>;
  campaigns: Campaign[];
  funnel: FirstTaskFunnel | null;
  people: Record<string, PeopleSource>;
  brands: Record<string, string[]>;
  rollout: Record<string, { product: string; brief: string[] }>;
  challenges: Record<string, string[]>;
  pilots: InstagramPilot[];
  marks: Record<string, string>;
  accounts: InstagramAccounts;
};

/** The part the Products pages read. Provider project IDs, collection names and Instagram scripts stay on the server. */
export type PortfolioView = Pick<PortfolioData, "distribution" | "groups" | "monitoring" | "starters" | "tours" | "outreach" | "brands" | "rollout"> & {
  operations: Record<string, OperationsLinks>;
  funnelHost: string | null;
};

/** One entry of a record keyed by host, never an inherited property. */
export const own = <T>(record: Record<string, T>, key: string): T | undefined => Object.hasOwn(record, key) ? record[key] : undefined;

export function portfolioView(data: PortfolioData): PortfolioView {
  const { distribution, groups, monitoring, starters, tours, outreach, brands, rollout } = data;
  return {
    distribution, groups, monitoring, starters, tours, outreach, brands, rollout,
    operations: Object.fromEntries(Object.entries(data.operations).map(([host, entry]) => [host, entry.links])),
    funnelHost: data.funnel?.host ?? null,
  };
}

/** Each brand's Instagram profile, with the products enrolled later added to the first set. */
export const brandBriefs = ({ brands, rollout }: Pick<PortfolioData, "brands" | "rollout">): Record<string, string[]> => ({
  ...brands, ...Object.fromEntries(Object.entries(rollout).map(([id, entry]) => [id, entry.brief])),
});
