export const briefFields = {
  offer: ["What we’re selling", "What does the customer get? Include the price or pilot terms if known."],
  audience: ["Who it’s for", "Who needs this now?"],
  problem: ["The problem", "What happened the last time they tried?"],
  promise: ["The promise", "What gets easier for them?"],
  action: ["Call to action", "What one step should they take?"],
  activation: ["First useful action", "What will you observe when it works?"],
  returnAction: ["Reason to return", "Which action and time window count as a return?"],
  experiment: ["How we’ll decide", "Which channel, how many people, over what period, and what would justify continuing?"],
} as const;

export const pilotFields = {
  source: ["Channel and observation period", "Describe the group, channel and dates. Leave out personal details."],
  reached: ["People reached", ""],
  activated: ["Of those, activated", ""],
  returned: ["Of those, returned", ""],
} as const;
export type Brief = Record<keyof typeof briefFields, string>;
export type Pilot = Record<keyof typeof pilotFields, string>;
export type DistributionRecord = { brief: Brief | null; pilot: Pilot | null; revision: number };

export function validateRecord(value: unknown): DistributionRecord | null {
  if (!value || typeof value !== "object") return null;
  const { brief, pilot, revision } = value as DistributionRecord;
  if (!Number.isSafeInteger(revision) || revision < 0) return null;
  function validFields(item: unknown, keys: object) {
    if (!item || typeof item !== "object" || Object.keys(item).length !== Object.keys(keys).length) return false;
    return Object.entries(item).every(([key, field]) => Object.hasOwn(keys, key) && typeof field === "string" &&
      field.length <= (key === "audience" ? 300 : 1200));
  }
  if (brief !== null && !validFields(brief, briefFields)) return null;
  if (pilot !== null) {
    if (!validFields(pilot, pilotFields) || !pilot.source.trim()) return null;
    const counts = [pilot.reached, pilot.activated, pilot.returned].filter(Boolean);
    if (counts.some((count, i) => !/^(0|[1-9]\d{0,8})$/.test(count) || i > 0 && Number(count) > Number(counts[i - 1]))) return null;
  }
  return { brief, pilot, revision };
}

export function pilotRate(count: string, total: string) {
  if (!count || !Number(total)) return "—";
  return new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 }).format(Number(count) / Number(total));
}
