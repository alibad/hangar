import config from "../../../../../config/product-distribution.json";
import { fleetGuard } from "@/lib/fleet";
import { CLOUD_PLATFORM_SCOPE, googleToken } from "@/lib/products";
import { summarizeActivity, type DistributionActivityConfig, type DistributionRead } from "@/lib/product-distribution-shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const ttl = 10 * 60_000;
const maxRows = 5000;
type GoogleAuth = Awaited<ReturnType<typeof googleToken>>;
type Field = { stringValue?: string; timestampValue?: string };
type QueryRow = { document?: { name: string; fields: Record<string, Field> } };
const cached = new Map<string, { until: number; read: DistributionRead }>();
let inflight: Promise<Record<string, DistributionRead>> | null = null;

function firestoreQuery(project: string, auth: GoogleAuth, query: object) {
  return fetch(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(project)}/databases/(default)/documents:runQuery`, {
    method: "POST",
    headers: { Authorization: `Bearer ${auth.token}`, "Content-Type": "application/json", "x-goog-user-project": auth.project ?? project },
    body: JSON.stringify({ structuredQuery: { ...query, limit: maxRows + 1 } }),
    signal: AbortSignal.timeout(15_000),
  });
}

async function readReceipts(project: string, auth: GoogleAuth): Promise<DistributionRead["feedbackReceipts"]> {
  const response = await firestoreQuery(project, auth, {
    select: { fields: [{ fieldPath: "deliveryStatus" }] },
    from: [{ collectionId: "feedbackReports" }],
  });
  if (!response.ok) return null;
  const rows = await response.json() as QueryRow[];
  const documents = rows.flatMap((row) => row.document ? [row.document] : []);
  if (documents.length > maxRows) return null;
  const delivered = documents.filter((document) => document.fields.deliveryStatus?.stringValue === "delivered").length;
  return { delivered, remaining: documents.length - delivered };
}

async function activity(source: DistributionActivityConfig, auth: GoogleAuth, now: number): Promise<DistributionRead> {
  const through = new Date(now).toISOString();
  const windowStart = now - 28 * 86_400_000;
  const from = new Date(windowStart).toISOString();
  // DoneOS has a ledger per account. It has no collection-group time index,
  // so read only the projected fields, cap the scan, then apply the UTC window.
  const query = source.executionLedger ? {
    select: { fields: [{ fieldPath: "type" }, { fieldPath: "createdAt" }] },
    from: [{ collectionId: "executionEvents", allDescendants: true }],
  } : {
    select: { fields: ["uid", "name", "at"].map((fieldPath) => ({ fieldPath })) },
    from: [{ collectionId: "events" }],
    where: { fieldFilter: { field: { fieldPath: "at" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: from } } },
  };
  const response = await firestoreQuery(source.project, auth, query);
  if (!response.ok) return { checkedAt: through, metrics: null, message: `The event source returned HTTP ${response.status}.` };
  const rows = await response.json() as QueryRow[];
  const documents = rows.flatMap((row) => row.document ? [row.document] : []);
  if (documents.length > maxRows) {
    return { checkedAt: through, metrics: null, message: "The event source exceeds the live read limit. Use a pre-aggregated report." };
  }
  const events = documents.flatMap(({ name: path, fields }) => {
    const id = source.executionLedger
      ? path.match(/\/documents\/users\/([^/]+)\/executionEvents\/[^/]+$/)?.[1]
      : fields.uid?.stringValue;
    const name = source.executionLedger ? fields.type?.stringValue : fields.name?.stringValue;
    const at = source.executionLedger ? fields.createdAt?.timestampValue : fields.at?.stringValue;
    const time = Date.parse(at ?? "");
    return id && name && at && time >= windowStart && time <= now ? [{ id, name, at }] : [];
  });
  return { checkedAt: through, metrics: { from, through, ...summarizeActivity(events, source.startEvent, source.completionEvent) } };
}

function readActivity(): Promise<Record<string, DistributionRead>> {
  const now = Date.now();
  if (inflight) return inflight;
  const sources = Object.entries(config).flatMap(([host, entry]) => "firebaseActivity" in entry ? [{ host, source: entry.firebaseActivity }] : []);
  inflight = (async () => {
    let auth: ReturnType<typeof googleToken> | undefined;
    const entries = await Promise.all(sources.map(async ({ host, source }: { host: string; source: DistributionActivityConfig }) => {
      const saved = cached.get(host);
      if (saved && saved.until > now) return [host, saved.read] as const;
      const unavailable = { checkedAt: new Date(now).toISOString(), metrics: null };
      const read: DistributionRead = await (auth ??= googleToken(CLOUD_PLATFORM_SCOPE)).then(
        async (token): Promise<DistributionRead> => {
          const [events, receipts] = await Promise.all([
            activity(source, token, now).catch(() => ({ ...unavailable, message: "Unable to read the event source." })),
            source.feedbackReceipts ? readReceipts(source.project, token).catch(() => null) : undefined,
          ]);
          return receipts === undefined ? events : { ...events, feedbackReceipts: receipts };
        },
        () => ({ ...unavailable, message: "Connect Google Cloud to read app activity." }),
      );
      const sourceTtl = source.executionLedger ? 60 * 60_000 : ttl;
      const fresh = read.metrics && read.feedbackReceipts !== null;
      cached.set(host, { read, until: now + (fresh ? sourceTtl : 60_000) });
      return [host, read] as const;
    }));
    return Object.fromEntries(entries);
  })().finally(() => { inflight = null; });
  return inflight;
}

export async function GET(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  return Response.json(await readActivity(), { headers });
}
