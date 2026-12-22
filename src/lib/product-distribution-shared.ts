export type DistributionActivityConfig = {
  project: string;
  startEvent: string;
  completionEvent: string;
  executionLedger?: boolean;
  feedbackReceipts?: boolean;
};

export type DistributionMetrics = {
  from: string;
  through: string;
  started: number;
  completed: number;
  repeat: number;
  sessions: number;
};

export type DistributionRead = {
  checkedAt: string;
  metrics: DistributionMetrics | null;
  message?: string;
  feedbackReceipts?: { delivered: number; remaining: number } | null;
};

export function campaignLink(destination: string, fields: { source: string; medium: string; campaign: string }): string | null {
  if (Object.values(fields).some((value) => !value.trim())) return null;
  const url = new URL(destination);
  for (const [key, value] of Object.entries(fields)) url.searchParams.set(`utm_${key}`, value.trim());
  return url.href;
}

export function summarizeActivity(events: { id: string; at: string; name: string }[], start: string, completion: string): Omit<DistributionMetrics, "from" | "through"> {
  const started = new Set<string>();
  const daysByAccount = new Map<string, Set<string>>();
  let sessions = 0;
  for (const event of events) {
    if (event.name === start) started.add(event.id);
    if (event.name !== completion) continue;
    const days = daysByAccount.get(event.id) ?? new Set<string>();
    days.add(event.at.slice(0, 10));
    daysByAccount.set(event.id, days);
    sessions += 1;
  }
  return { started: started.size, completed: daysByAccount.size, repeat: [...daysByAccount.values()].filter((days) => days.size > 1).length, sessions };
}
