import { CLOUD_PLATFORM_SCOPE, googleToken } from "@/lib/products";
import { readPortfolio } from "@/lib/portfolio-data";
import type { OperationsSource as Source } from "@/lib/portfolio-data-shared";
import type { ProductAccount, ProductEvent, ProductOperations } from "@/lib/product-operations-shared";

type Field = { stringValue?: string; integerValue?: string; timestampValue?: string; booleanValue?: boolean; mapValue?: { fields?: Record<string, Field> } };
type Document = { name: string; fields?: Record<string, Field> };
type Auth = Awaited<ReturnType<typeof googleToken>>;
const usersLimit = 2500;
const eventsLimit = 3000;
const time = (field?: Field) => field?.timestampValue ? Date.parse(field.timestampValue) : Number(field?.integerValue);
const iso = (milliseconds: number) => Number.isFinite(milliseconds) && milliseconds > 0 && milliseconds <= 8.64e15
  ? new Date(milliseconds).toISOString() : null;

async function documents(source: Source, auth: Auth, collectionId: string, fields: string[], order: string, limit: number, from?: number) {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(source.project)}/databases/(default)/documents:runQuery`;
  const response = await fetch(url, {
    method: "POST", headers: { Authorization: `Bearer ${auth.token}`, "Content-Type": "application/json", "x-goog-user-project": auth.project ?? source.project },
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId }], select: { fields: fields.map(fieldPath => ({ fieldPath })) },
      orderBy: [{ field: { fieldPath: order }, direction: "DESCENDING" }], limit: limit + 1,
      ...(from === undefined ? {} : { where: { fieldFilter: { field: { fieldPath: order }, op: "GREATER_THAN_OR_EQUAL", value: { integerValue: String(from) } } } }),
    } }), signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Firestore returned HTTP ${response.status}.`);
  const rows = await response.json() as { document?: Document }[];
  const valid = rows.flatMap(row => row.document ? [row.document] : []);
  return { docs: valid.slice(0, limit), limited: valid.length > limit };
}

function maskEmail(value?: string) {
  if (!value) return null;
  const at = value.lastIndexOf("@");
  return at > 0 ? `${Array.from(value)[0]}•••@${value.slice(at + 1)}` : null;
}

function avatarUrl(source: Source, uid: string, value?: string): URL | null {
  const url = value && value.length < 2048 ? URL.parse(value) : null;
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (url.hostname === "lh3.googleusercontent.com") return url;
  if (url.hostname !== "firebasestorage.googleapis.com" || !source.avatarBucket) return null;
  const prefix = `/v0/b/${source.avatarBucket}/o/`;
  if (!url.pathname.startsWith(prefix)) return null;
  try {
    const objectPath = decodeURIComponent(url.pathname.slice(prefix.length));
    return objectPath.startsWith(`users/${uid}/`) && !objectPath.split("/").includes("..") ? url : null;
  } catch {
    return null;
  }
}

type Snapshot = { report: ProductOperations; avatars: Map<string, URL> };
const cache = new Map<string, { until: number; snapshot: Promise<Snapshot> }>();

function readSnapshot(host: string) {
  const now = Date.now();
  const cached = cache.get(host);
  if (cached && now < cached.until) return cached.snapshot;
  const snapshot = load(readPortfolio().operations[host].source, now).then(result => {
    const current = cache.get(host);
    if (current?.snapshot === snapshot && Object.keys(result.report.errors).length) current.until = Math.min(current.until, Date.now() + 5000);
    return result;
  }).catch(error => { if (cache.get(host)?.snapshot === snapshot) cache.delete(host); throw error; });
  cache.set(host, { until: now + 60_000, snapshot });
  return snapshot;
}

export async function readProductOperations(host: string) {
  return (await readSnapshot(host)).report;
}

export async function readProductAvatar(host: string, account: string) {
  const photo = (await readSnapshot(host)).avatars.get(account);
  if (!photo) return null;
  const response = await fetch(photo, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(7000) });
  const mime = response.headers.get("content-type")?.split(";")[0];
  const maxBytes = 2_000_000;
  if (!response.ok || !mime || !/^image\/(jpeg|png|webp|gif|avif)$/.test(mime) || Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(maxBytes);
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return length ? { bytes: bytes.slice(0, length), mime } : null;
    if (length + value.length > maxBytes) { await reader.cancel(); return null; }
    bytes.set(value, length);
    length += value.length;
  }
}

const countField = (field?: Field) => {
  const count = Number(field?.integerValue);
  return Number.isSafeInteger(count) && count >= 0 ? count : null;
};

async function load(source: Source, now: number): Promise<Snapshot> {
  const from = now - 28 * 86_400_000;
  const result: ProductOperations = { checkedAt: new Date(now).toISOString(), from: new Date(from).toISOString(), events: null, users: null, errors: {} };
  const auth = await googleToken(CLOUD_PLATFORM_SCOPE);
  const { users, events, feedback } = source;
  const userFields = [users.joined, users.signIn, users.email, "displayName", "photoURL"];
  if (users.onboarding) userFields.push("onboarding.onboardingCompleted");
  if (users.learning) userFields.push("stats.totalLessonsCompleted", "stats.totalQuizzesTaken");
  const [userRead, eventRead, feedbackRead] = await Promise.allSettled([
    documents(source, auth, users.collection, userFields, users.joined, usersLimit),
    events && documents(source, auth, events.collection, [events.type, events.actor, events.time], events.time, eventsLimit, from),
    feedback && documents(source, auth, feedback.collection, ["userId", "isAnonymous", "resolved", "timestamp"], "timestamp", eventsLimit),
  ]);
  const signals = new Map<string, NonNullable<ProductAccount["recentSignals"]>>();
  if (events && eventRead.status === "fulfilled" && eventRead.value) {
    const keys = new Map(Object.entries(events.definitions).flatMap(([key, definition]) =>
      [key, ...(definition.aliases ?? [])].map(name => [name, key] as const)));
    const counts = new Map<string, { count: number; accounts: Set<string>; latest: string | null }>();
    let other = 0;
    let total = 0;
    for (const { fields = {} } of eventRead.value.docs) {
      const atMs = time(fields[events.time]);
      const at = iso(atMs);
      if (!at || atMs < from || atMs > now) continue;
      total++;
      const key = keys.get(fields[events.type]?.stringValue ?? "");
      const actor = fields[events.actor]?.stringValue;
      if (!key) { other++; continue; }
      const definition = events.definitions[key];
      const count = counts.get(key) ?? { count: 0, accounts: new Set<string>(), latest: at };
      count.count++;
      if (actor) {
        count.accounts.add(actor);
        if (definition.account) {
          const recent = signals.get(actor) ?? [];
          if (recent.length < 8) recent.push({ label: definition.label, at });
          signals.set(actor, recent);
        }
      }
      counts.set(key, count);
    }
    result.events = { total, other, limited: eventRead.value.limited,
      items: Object.entries(events.definitions).map(([key, definition]): ProductEvent => {
        const value = counts.get(key);
        return { key, label: definition.label, description: definition.description, count: value?.count ?? 0,
          accounts: value?.accounts.size ?? 0, latest: value?.latest ?? null };
      }) };
  } else if (eventRead.status === "rejected") result.errors.events = eventRead.reason.message;

  const reports = new Map<string, NonNullable<ProductAccount["feedback"]>>();
  const feedbackRows = feedbackRead.status === "fulfilled" && feedbackRead.value && !feedbackRead.value.limited ? feedbackRead.value.docs : null;
  for (const { fields = {} } of feedbackRows ?? []) {
    const uid = fields.userId?.stringValue;
    if (!uid || fields.isAnonymous?.booleanValue !== false) continue;
    const entry = reports.get(uid) ?? { reports: 0, open: 0, latest: iso(time(fields.timestamp)) };
    entry.reports++;
    if (fields.resolved?.booleanValue !== true) entry.open++;
    reports.set(uid, entry);
  }
  if (feedbackRead.status === "rejected") result.errors.feedback = feedbackRead.reason.message;
  else if (feedbackRead.value?.limited) result.errors.feedback = "The feedback source exceeded the live read limit.";

  const avatars = new Map<string, URL>();
  if (userRead.status === "fulfilled") {
    result.users = { limited: userRead.value.limited, items: userRead.value.docs.flatMap(({ fields = {}, name }) => {
      const id = name.split("/").at(-1);
      if (!id) return [];
      const photo = avatarUrl(source, id, fields.photoURL?.stringValue);
      if (photo) avatars.set(id, photo);
      const stats = fields.stats?.mapValue?.fields;
      const lessons = countField(stats?.totalLessonsCompleted);
      const quizzes = countField(stats?.totalQuizzesTaken);
      return [{ id, avatar: Boolean(photo), displayName: fields.displayName?.stringValue?.trim().slice(0, 120) || null,
        maskedEmail: maskEmail(fields[users.email]?.stringValue), joined: iso(time(fields[users.joined])), lastSignIn: iso(time(fields[users.signIn])),
        onboarding: fields.onboarding?.mapValue?.fields?.onboardingCompleted?.booleanValue ?? null,
        learning: lessons === null && quizzes === null ? null : { lessons, quizzes },
        feedback: feedbackRows ? reports.get(id) ?? { reports: 0, open: 0, latest: null } : null,
        recentSignals: result.events ? signals.get(id) ?? [] : null }];
    }) };
  } else result.errors.users = userRead.reason.message;
  return { report: result, avatars };
}
