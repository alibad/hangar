// Each name is a once-per-tab event emitted by an ordered product flow.
// Use native GA4 source / medium so attribution needs no custom dimensions.
export const ravenSteps = {
  guide_viewed: "Guide views", guide_clicked: "Guide clicks", entered: "Practice entries",
  sample_viewed: "Puzzle shown", answered: "Puzzle answered", auth_clicked: "Account link",
  signed_up: "New accounts", returned: "Signed-in returns", started: "Full starts",
  completed: "Full saves", after_sample_saved: "Saves after sample",
};
export const bigFiveSteps = { viewed: "Library views", started: "Starts", completed: "Completions" };
export const experiments = [
  { label: "Raven’s Matrices", entry: "entered", steps: ravenSteps,
    arms: [{ prefix: "raven_open_", label: "Shown upfront" }, { prefix: "raven_button_", label: "Try button" }] },
  { label: "Big Five", entry: "viewed", steps: bigFiveSteps,
    arms: [{ prefix: "big_five_entry_control_", label: "Card only" }, { prefix: "big_five_entry_featured_", label: "Featured" }] },
] as const;

export const events = experiments.flatMap(test => test.arms.flatMap(arm =>
  Object.keys(test.steps).map(step => arm.prefix + step)));
const legacy = "ravens_matrices_completed";
export type SourceCounts = { source: string; counts: Record<string, number> };
export type AssessmentReport = { sources: SourceCounts[]; limited: boolean; days: number; zone: string };
type Report = {
  rowCount?: number;
  metadata?: { subjectToThresholding?: boolean; dataLossFromOtherRow?: boolean; timeZone?: string };
  rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[];
};

export function assessmentQuery(days: number) {
  const include = (fieldName: string, values: string[]) => ({ filter: { fieldName, inListFilter: { values, caseSensitive: true } } });
  return {
    dateRanges: [{ startDate: `${days - 1}daysAgo`, endDate: "today" }],
    dimensions: [{ name: "sessionSourceMedium" }, { name: "eventName" }],
    metrics: [{ name: "eventCount" }],
    dimensionFilter: { andGroup: { expressions: [
      include("hostName", ["www.innerquest.app", "innerquest.app"]),
      include("eventName", [...events, legacy]),
    ] } }, limit: 10000,
  };
}

export function summarizeAssessments(data: Report, days: number): AssessmentReport {
  const bySource = new Map<string, SourceCounts>();
  for (const row of data.rows ?? []) {
    const [raw, name] = row.dimensionValues.map(d => d.value);
    if (name !== legacy && !events.includes(name)) continue;
    const count = Number(row.metricValues[0].value);
    if (!Number.isSafeInteger(count) || count < 0) throw Error("Invalid event count");
    // Never display a campaign string that looks like contact information or a URL.
    const source = /^[\w.() -]{1,80} \/ [\w.() -]{1,50}$/.test(raw) || raw === "(not set)" ? raw : "Other / unknown";
    const item = bySource.get(source) ?? { source, counts: {} as Record<string, number> };
    item.counts[name] = (item.counts[name] ?? 0) + count;
    bySource.set(source, item);
  }
  const limited = !!(data.metadata?.subjectToThresholding || data.metadata?.dataLossFromOtherRow ||
    (data.rowCount ?? 0) > (data.rows?.length ?? 0));
  return { sources: [...bySource.values()].sort((a,b) => a.source.localeCompare(b.source)), days, limited,
    zone: data.metadata?.timeZone ?? "property time" };
}

export function completionRate(entries: number, completed: number) {
  return entries > 0 && completed <= entries ? `${(100 * completed / entries).toFixed(1)}%` : "—";
}
