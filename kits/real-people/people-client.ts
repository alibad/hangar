// The browser half of the real-people funnel. It remembers this browser under a random id and tells the server how far
// its person got. Nothing is sent, and no id is made, before the first input a person makes on the live site.
// Each step is sent once and repeated only if it failed, so a whole visit is a few small requests.
//
//   startPeople({ siteUrl })         once, when the page loads
//   personUsed("feature_name")       whenever someone does something the product is for
//   personSignedIn(uid, getToken)    whenever a real account is signed in (never an anonymous one)

import { FEATURE, isLiveSite, PERSON_INPUT_EVENTS, sourceOf } from "./people-rules";
import { ENGAGED_SECONDS, IDLE_AFTER_SECONDS } from "./real-people";

/** Keep this key when signing out clears the browser's storage, or the same person is counted again. */
export const PERSON_KEY = "real-people:visitor";
const SESSION_KEY = "real-people:session";
const TICK_MS = 1000;

interface Person {
  id: string;
  /** Month first seen, from the server. Missing until the first visit was accepted. */
  since?: string;
  /** Last UTC day a visit was accepted. */
  day?: string;
  /** Account already linked. */
  uid?: string;
  todo: string[];
  done: string[];
}

interface Session {
  seconds: number;
  /** The page of the first input in this tab; another path after it is a second page. */
  path?: string;
  source: string;
}

type Send = { stage: string; extra?: Record<string, unknown>; token?: string };
type Result = { ok: boolean; refused: boolean; since?: string };

let endpoint = "/api/people";
let stop: (() => void) | null = null;
let arrived = false;
let session: Session = { seconds: 0, source: "other" };
let early: string[] = [];
let member: { uid: string; getToken: () => Promise<string> } | null = null;
let busy = false;
let blocked = false;

function load<T>(from: () => Storage, key: string): T | null {
  try {
    return JSON.parse(from().getItem(key) || "null") as T | null;
  } catch {
    return null;
  }
}

function save(to: () => Storage, key: string, value: unknown): boolean {
  try {
    to().setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const readPerson = (): Person | null => {
  const p = load<Person>(() => localStorage, PERSON_KEY);
  return p && typeof p.id === "string" && Array.isArray(p.todo) && Array.isArray(p.done) ? p : null;
};
const savePerson = (p: Person) => save(() => localStorage, PERSON_KEY, p);
const saveSession = () => save(() => sessionStorage, SESSION_KEY, session);
const today = () => new Date().toISOString().slice(0, 10);

async function send(p: Person, { stage, extra, token }: Send): Promise<Result> {
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ id: p.id, since: p.since, stage, automated: navigator.webdriver === true, ...extra }),
      keepalive: true,
    });
    const body = (await res.json().catch(() => ({}))) as { since?: string };
    return { ok: res.ok, refused: res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429, since: body.since };
  } catch {
    return { ok: false, refused: false };
  }
}

/** Sends what is still to be sent, in order, one at a time. Stops at a failure; the next step or page tries again. */
async function deliver(): Promise<void> {
  if (busy || blocked || !arrived) return;
  busy = true;
  try {
    for (;;) {
      const p = readPerson();
      if (!p) return;
      let step: Send;
      let note: (latest: Person, result: Result) => Person;
      if (p.day !== today() || !p.since) {
        const day = today();
        step = { stage: "visited", extra: { source: session.source } };
        note = (l, r) => ({ ...l, day, since: l.since ?? r.since });
      } else if (member && p.uid !== member.uid) {
        const { uid, getToken } = member;
        const token = await getToken().catch(() => "");
        if (!token) {
          member = null;
          continue;
        }
        step = { stage: "member", token };
        note = (l, r) => {
          if (r.ok) return { ...l, uid };
          member = null;
          return l;
        };
      } else if (p.todo.length) {
        const [name] = p.todo;
        const [stage, event] = name.split(":");
        step = event ? { stage: "used", extra: { event, member: stage === "member-used" } } : { stage };
        note = (l) => ({ ...l, todo: l.todo.filter((n) => n !== name), done: [...new Set([...l.done, name])] });
      } else return;

      const result = await send(p, step);
      if (!result.ok && !result.refused) return;
      // A server that refuses the visit itself would refuse everything after it.
      if (step.stage === "visited" && (!result.ok || !(p.since ?? result.since))) {
        blocked = true;
        return;
      }
      const latest = readPerson();
      if (latest?.id !== p.id || !savePerson(note(latest, result))) return;
    }
  } finally {
    busy = false;
  }
}

function want(name: string): void {
  const p = readPerson();
  if (!p || p.todo.includes(name) || p.done.includes(name)) return;
  if (savePerson({ ...p, todo: [...p.todo, name] })) void deliver();
}

function arrive(): void {
  if (arrived) return;
  if (!readPerson()) {
    if (typeof crypto.randomUUID !== "function") return;
    // No storage would mean a new id on every page, counting one person many times.
    if (!savePerson({ id: crypto.randomUUID(), todo: [], done: [] })) return;
  }
  arrived = true;
  void deliver();
  for (const name of early.splice(0)) personUsed(name);
}

/** Starts counting. Returns a function that stops it. Does nothing anywhere but the live site. */
export function startPeople(options: { siteUrl: string; endpoint?: string }): () => void {
  if (stop) return stop;
  if (typeof window === "undefined" || !isLiveSite(window.location.hostname, options.siteUrl)) return () => {};
  endpoint = options.endpoint ?? endpoint;
  session = load<Session>(() => sessionStorage, SESSION_KEY) ?? { seconds: 0, source: sourceOf(window.location.href, document.referrer) };
  saveSession();
  let lastInput = 0;
  let engaged = false;

  const check = () => {
    if (!arrived || engaged) return;
    // A second page counts only after an input, so a redirect on arrival doesn't.
    const secondPage = session.path !== undefined && window.location.pathname !== session.path;
    if (!secondPage && session.seconds < ENGAGED_SECONDS) return;
    engaged = true;
    want("engaged");
  };
  const onInput = (e: Event) => {
    if (!e.isTrusted) return;
    lastInput = Date.now();
    if (session.path === undefined) {
      session.path = window.location.pathname;
      saveSession();
    }
    if (arrived) return;
    arrive();
    check();
  };
  const listen: AddEventListenerOptions = { capture: true, passive: true };
  for (const type of PERSON_INPUT_EVENTS) window.addEventListener(type, onInput, listen);
  const timer = setInterval(() => {
    if (engaged) return;
    if (lastInput && document.visibilityState === "visible" && Date.now() - lastInput <= IDLE_AFTER_SECONDS * 1000) {
      session.seconds += TICK_MS / 1000;
      saveSession();
    }
    check();
  }, TICK_MS);

  // On a site of full page loads, this page may be the second one of a person who already did something.
  if (session.path !== undefined && readPerson()) {
    arrive();
    check();
  }

  stop = () => {
    clearInterval(timer);
    for (const type of PERSON_INPUT_EVENTS) window.removeEventListener(type, onInput, listen);
    stop = null;
    arrived = blocked = false;
    early = [];
    member = null;
  };
  return stop;
}

/** Someone did something the product is for. Use a coarse feature name; the server accepts only the ones it knows. */
export function personUsed(feature: string): void {
  if (typeof window === "undefined" || !FEATURE.test(feature)) return;
  if (!arrived) {
    if (early.length < 10 && !early.includes(feature)) early.push(feature);
    return;
  }
  // Told apart, so using a feature after signing up shows even when it was already used before.
  want(`${member || readPerson()?.uid ? "member-used" : "used"}:${feature}`);
}

/** Forgets this browser's id. Call it when the person deletes their account. */
export function forgetPerson(): void {
  arrived = false;
  blocked = true;
  try {
    localStorage.removeItem(PERSON_KEY);
  } catch {
    /* nothing was kept */
  }
}

/** Links the account, so a signup is credited to the visit it came from, and staff are left out. */
export function personSignedIn(uid: string, getToken: () => Promise<string>): void {
  member = { uid, getToken };
  void deliver();
}
