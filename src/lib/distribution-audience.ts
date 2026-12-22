import { createHash } from "node:crypto";
import { CLOUD_PLATFORM_SCOPE, googleToken } from "@/lib/products";
import type { AudienceRead } from "@/lib/distribution-campaign-shared";

type Fields = Record<string, { stringValue?: string; timestampValue?: string; arrayValue?: { values?: { stringValue?: string }[] } }>;
type Contact = AudienceRead["contacts"][number] & { email: string };
const project = "stack-quest-hq";
const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;

export async function stackQuestAudience(includeMailHistory = true): Promise<Contact[]> {
  const auth = await googleToken(CLOUD_PLATFORM_SCOPE);
  const headers = { Authorization: `Bearer ${auth.token}`, "x-goog-user-project": auth.project ?? project };
  const url = new URL(`${base}/waitlist`);
  url.searchParams.set("pageSize", "100");
  for (const field of ["email", "platform", "source", "createdAt"]) url.searchParams.append("mask.fieldPaths", field);
  const response = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error("Waitlist unavailable");
  const data = await response.json() as { nextPageToken?: string; documents?: { fields: Fields }[] };
  if (data.nextPageToken) throw new Error("Waitlist exceeds the pilot read limit");
  const contacts = new Map<string, Contact>();
  for (const { fields } of data.documents ?? []) {
    const email = fields.email?.stringValue?.trim();
    if (fields.platform?.stringValue !== "ios" || fields.source?.stringValue !== "web" ||
      !email || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) continue;
    const key = email.toLowerCase();
    contacts.set(key, {
      email, id: createHash("sha256").update(`stackquest-ios-access:${key}`).digest("hex"),
      label: `${email[0]}…@${email.split("@")[1]}`, requestedAt: fields.createdAt?.timestampValue ?? null,
      priorMail: null,
    });
  }
  const records = [...contacts.values()].sort((a, b) => (a.requestedAt ?? "").localeCompare(b.requestedAt ?? ""));
  if (!includeMailHistory) return records;
  // A mail record is a prompt to verify earlier contact, regardless of provider delivery state.
  for (let offset = 0; offset < records.length; offset += 30) {
    const batch = records.slice(offset, offset + 30);
    try {
      const mail = await fetch(`${base}:runQuery`, {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        cache: "no-store", signal: AbortSignal.timeout(8_000),
        body: JSON.stringify({ structuredQuery: {
          select: { fields: [{ fieldPath: "to" }] }, from: [{ collectionId: "mail" }],
          where: { fieldFilter: { field: { fieldPath: "to" }, op: "ARRAY_CONTAINS_ANY",
            value: { arrayValue: { values: batch.map(({ email }) => ({ stringValue: email })) } } } },
        } }),
      });
      if (!mail.ok) continue;
      const rows = await mail.json() as { document?: { fields?: Fields } }[];
      const previous = new Set(rows.flatMap(({ document }) => document?.fields?.to?.arrayValue?.values?.map((entry) => entry.stringValue?.toLowerCase()) ?? []));
      for (const record of batch) record.priorMail = previous.has(record.email.toLowerCase());
    } catch { /* A missing receipt read stays unknown. */ }
  }
  return records;
}
