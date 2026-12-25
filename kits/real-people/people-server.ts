// The server half of the real-people funnel: takes the steps browsers send, and answers the report that the app's own
// admin page and Hangar both read. It talks to a store (people-store-*.ts) and to the app through a few hooks.

import { createHash, timingSafeEqual } from "node:crypto";
import { FEATURE, isMonth, isSoftware, SOURCES, VISITOR_ID } from "./people-rules";
import { buildFunnelReport, FUNNEL_RANGES, funnelPeople, utcDay, type FunnelReport, type VisitorRecord } from "./real-people";

/** What a store keeps for one browser. */
export interface StoredVisitor extends VisitorRecord {
  /** A one-way code of the account's id, to count one person once and to delete them on request. */
  account?: string;
  /** Did something after signing up. */
  memberUsedAt?: number;
}

export type Step =
  | { stage: "visited"; source: string }
  | { stage: "engaged" }
  | { stage: "used"; event: string; member: boolean }
  | { stage: "member"; account: string; createdAt: number; staff: boolean };

export interface PeopleStore {
  /** Apply a step to one visitor: `applyStep` says what changes. `since` is the month the visitor was first seen. */
  record(id: string, since: string, step: Step, now: number): Promise<void>;
  /** Visitors first seen since a time, and the first visit ever counted. */
  read(since: number, now: number): Promise<{ visitors: StoredVisitor[]; firstSeenAt: number | null }>;
  /** Delete every visitor linked to an account. */
  forget(account: string): Promise<void>;
}

/** A report can say its app has no accounts, so the last two steps mean nothing there. */
export type PeopleReport = FunnelReport & { noAccounts?: true };

export interface PeopleOptions {
  app: FunnelReport["app"];
  /** Null while the store is not configured. */
  store: () => PeopleStore | null;
  /** The features that count as use. */
  features: readonly string[];
  /** The signed-in account behind an ID token, or null. Anonymous accounts must give null. Omit if the app has none. */
  account?: (token: string) => Promise<{ uid: string; createdAt: number; staff: boolean } | null>;
  /** Whether an ID token belongs to an admin. */
  isAdmin?: (token: string) => Promise<boolean>;
  /** The read-only key Hangar uses; at least 32 characters. */
  readKey?: () => string | undefined;
}

// Someone can sign up before the visit's first request lands.
const SIGNUP_SLACK = 10 * 60_000;
const MAX_BODY = 2000;
// What this kit counts as active, in words that fit any app.
const ACTIVE_MEANS = "Used a feature after signing up, or came back on another day.";

const digest = (s: string) => createHash("sha256").update(s).digest();
export const accountCode = (uid: string) => createHash("sha256").update(`real-people:${uid}`).digest("hex").slice(0, 32);
const bearer = (req: Request) => req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";

/** The fields a step changes. The first time of each step stays, so a repeated request changes nothing. */
export function applyStep(had: StoredVisitor | null, step: Step, now: number): Partial<StoredVisitor> {
  const change: Partial<StoredVisitor> = had?.firstSeenAt ? {} : { firstSeenAt: now };
  if (step.stage === "visited") {
    const day = utcDay(now);
    if (!had?.days?.includes(day)) change.days = [...(had?.days ?? []), day];
    if (!had?.source) change.source = step.source;
  } else if (step.stage === "engaged") {
    if (!had?.engagedAt) change.engagedAt = now;
  } else if (step.stage === "used") {
    if (!had?.usedAt) change.usedAt = now;
    if (!had?.used?.[step.event]) change.used = { ...had?.used, [step.event]: true };
    if (step.member && !had?.memberUsedAt) change.memberUsedAt = now;
  } else {
    if (step.staff && !had?.staff) change.staff = true;
    // The first account decides; a second one on the same browser changes nothing.
    if (!had?.account) {
      change.account = step.account;
      if (step.createdAt >= (had?.firstSeenAt ?? now) - SIGNUP_SLACK) change.signedUpAt = now;
      else change.existingMember = true;
    }
  }
  return change;
}

/** One account on two browsers is one person: the first browser, with what they did on either. */
export function onePerPerson(rows: StoredVisitor[]): VisitorRecord[] {
  const first = new Map<string, StoredVisitor>();
  const people: StoredVisitor[] = [];
  for (const row of [...rows].sort((a, b) => a.firstSeenAt - b.firstSeenAt)) {
    const known = row.account ? first.get(row.account) : undefined;
    if (!known) {
      const person = { ...row };
      if (row.account) first.set(row.account, person);
      people.push(person);
      continue;
    }
    known.days = [...new Set([...(known.days ?? []), ...(row.days ?? [])])];
    known.used = { ...row.used, ...known.used };
    known.engagedAt ??= row.engagedAt;
    known.usedAt ??= row.usedAt;
    known.memberUsedAt ??= row.memberUsedAt;
    known.staff ||= row.staff;
  }
  return people.map(({ account: _account, memberUsedAt, ...v }) => ({
    ...v,
    active: Boolean(v.signedUpAt && (memberUsedAt || v.days?.some((d) => d > utcDay(v.signedUpAt!)))),
  }));
}

export function createPeople(options: PeopleOptions) {
  const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

  async function readStep(req: Request, body: Record<string, unknown>): Promise<Step | number> {
    switch (body.stage) {
      case "visited":
        return { stage: "visited", source: SOURCES.includes(body.source as string) ? (body.source as string) : "other" };
      case "engaged":
        return { stage: "engaged" };
      case "used":
        return typeof body.event === "string" && FEATURE.test(body.event) && options.features.includes(body.event)
          ? { stage: "used", event: body.event, member: body.member === true }
          : 400;
      case "member": {
        const token = bearer(req);
        const account = token && options.account ? await options.account(token) : null;
        if (!account) return 401;
        if (!Number.isFinite(account.createdAt)) return 503;
        return { stage: "member", account: accountCode(account.uid), createdAt: account.createdAt, staff: account.staff };
      }
      default:
        return 400;
    }
  }

  return {
    /** POST /api/people */
    async post(req: Request): Promise<Response> {
      // Browsers say where a request comes from, and a page elsewhere can't change it.
      const site = req.headers.get("sec-fetch-site");
      if (site && site !== "same-origin") return answer({ ok: false }, 403);
      let body: Record<string, unknown>;
      try {
        const text = await req.text();
        if (text.length > MAX_BODY) return answer({ ok: false }, 413);
        body = JSON.parse(text);
        if (!body || typeof body !== "object") throw new Error("not an object");
      } catch {
        return answer({ ok: false }, 400);
      }
      const now = Date.now();
      if (typeof body.id !== "string" || !VISITOR_ID.test(body.id)) return answer({ ok: false }, 400);
      if (body.since !== undefined && !isMonth(body.since, now)) return answer({ ok: false }, 400);
      const since = (body.since as string | undefined) ?? utcDay(now).slice(0, 7);
      // Software leaves no trace, and isn't told.
      if (body.automated === true || isSoftware(req.headers.get("user-agent"))) return answer({ ok: true, since });

      try {
        const step = await readStep(req, body);
        if (typeof step === "number") return answer({ ok: false }, step);
        const store = options.store();
        if (!store) return answer({ ok: false, reason: "unconfigured" }, 503);
        await store.record(body.id, since, step, now);
        return answer({ ok: true, since });
      } catch (error) {
        // Counting must never get in a visitor's way; the browser tries again later.
        console.error("real people: a step was not saved", error instanceof Error ? error.message : error);
        return answer({ ok: false }, 503);
      }
    },

    /** GET /api/admin/funnel, for an admin's ID token or the read-only key. The key gets counts; an admin also gets one
     *  unnamed row per person, so a number on the admin page can open what it counts. */
    async report(req: Request): Promise<Response> {
      const token = bearer(req);
      const key = options.readKey?.()?.trim() ?? "";
      const byKey = key.length >= 32 && timingSafeEqual(digest(token), digest(key));
      try {
        if (!byKey && !(token && (await options.isAdmin?.(token)))) return answer({ error: "unauthorized" }, 401);
        const store = options.store();
        if (!store) return answer({ error: "The funnel's store is not connected yet." }, 503);
        const now = Date.now();
        const { visitors, firstSeenAt } = await store.read(now - Math.max(...FUNNEL_RANGES) * 86_400_000, now);
        const people = onePerPerson(visitors);
        const report: PeopleReport = buildFunnelReport(options.app, people, now, firstSeenAt);
        if (!byKey) report.people = funnelPeople(people);
        for (const w of report.windows) for (const s of w.steps) if (s.key === "active") s.means = ACTIVE_MEANS;
        if (!options.account) report.noAccounts = true;
        return answer(report);
      } catch (error) {
        console.error("real people: the report failed", error instanceof Error ? error.message : error);
        return answer({ error: "The funnel could not be read." }, 500);
      }
    },

    /** Call when an account is deleted. */
    async forget(uid: string): Promise<void> {
      await options.store()?.forget(accountCode(uid));
    },
  };
}
