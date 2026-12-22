export type SeoMetrics = { clicks: number; impressions: number; ctr: number | null; position: number | null };

export type SeoPage = {
  path: string;
  url: string;
  title: string;
  checks: { label: string; pass: boolean; detail?: string }[];
};

export type SeoSite = {
  name: string;
  host: string;
  pages: SeoPage[];
  keywords: { query: string; metrics: SeoMetrics | null }[];
  search: { state: "available" | "unavailable"; message?: string; property?: string; metrics?: SeoMetrics };
};

export type SeoReport = {
  checkedAt: string;
  from: string;
  through: string;
  sites: SeoSite[];
  skippedProducts: string[];
  searchConsole: { connected: boolean; message?: string };
  inventoryNote?: string;
};
