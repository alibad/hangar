// Sends the review email from this Mac. The address and server live in the private studio, the password in Keychain.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createTransport } from "nodemailer";
import { buildDigest, needsPick, type Digest, type Picture } from "./digest.ts";
import { preview } from "./previews.ts";
import type { ReelBoard } from "./reels.ts";
import { check, dateInDubai, field, type openStudio } from "./store.ts";

type Db = ReturnType<typeof openStudio>;
export const mailFrequencies = ["day", "week", "off"] as const;
export type MailEvery = (typeof mailFrequencies)[number];
export type MailSettings = { to: string; from: string; host: string; port: number; user: string; keychain: string; every: MailEvery };
export type MailLog = {
  day: string; at: string; status: "sending" | "sent" | "failed" | "nothing"; detail?: string; tries: number;
  /** Apps without an account that an email has already shown in full. */
  shown: string[];
};
export const reviewLinks = {
  phone: "https://hangar.humanquest.net/go#reels",
  mac: "http://127.0.0.1:8003/?products=distribution&view=instagram&picks=1#products",
};
const settingsKey = "review-mail", logKey = "review-mail-log";
export const mailSettings = (db: Db) => db.get<MailSettings>(settingsKey);
export const mailLog = (db: Db) => db.get<MailLog>(logKey);

const address = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i;
export function saveMailSettings(db: Db, body: Record<string, unknown>) {
  const port = Number(body.port ?? 465);
  const next = { to: field(body.to, 200), from: field(body.from, 200), host: field(body.host, 200), user: field(body.user, 200), keychain: field(body.keychain, 100), port, every: body.every ?? "day" };
  check(address.test(next.to) && address.test(next.from) && /^[a-z0-9.-]+$/i.test(next.host) && port > 0 && port < 65536, "Check the email addresses and server.");
  check(mailFrequencies.includes(next.every as MailEvery), "Choose how often.");
  db.set(settingsKey, next);
}
export function setMailFrequency(db: Db, every: unknown) {
  const saved = mailSettings(db);
  check(saved, "The review email isn’t set up yet.", 409);
  check(mailFrequencies.includes(every as MailEvery), "Choose how often.");
  db.set(settingsKey, { ...saved, every });
}

/** What today’s scheduled email should do. Apps that can post come first; the others return in full on Mondays. */
export function mailPlan(board: ReelBoard, every: MailEvery, log: Pick<MailLog, "shown"> | undefined, now = Date.now()) {
  const { ready, saving } = needsPick(board);
  const monday = new Date(now + 4 * 3600000).getUTCDay() === 1;
  const full = monday || saving.some((a) => !log?.shown.includes(a.host));
  if (every === "off") return { send: false, brief: false, reason: "The email is off." };
  if (every === "week" && !monday) return { send: false, brief: false, reason: "It comes on Mondays." };
  if (!ready.length && !saving.length) return { send: false, brief: false, reason: "Nothing needed a pick." };
  if (!ready.length && !full) return { send: false, brief: false, reason: "Only apps without an account were waiting. They come on Mondays." };
  return { send: true, brief: !full, reason: "" };
}

/** Once a day, from 9:00 to 22:00 Dubai. A send that certainly never reached the server is tried again, four times at most. */
export function mailTurn(log: MailLog | undefined, now = Date.now()) {
  const hour = new Date(now + 4 * 3600000).getUTCHours();
  if (hour < 9 || hour >= 22) return false;
  if (log?.day !== dateInDubai(now)) return true;
  return log.status === "failed" && log.tries > 0 && log.tries < 4 && now - Date.parse(log.at) > 1800000;
}

type Artwork = (picture: Picture) => Promise<{ bytes: Buffer; type: string } | null>;
export const artwork = (root: string, logo: (name: string) => Promise<Buffer>): Artwork => async ({ kind, of }) => {
  if (kind !== "logo") return { bytes: await preview(root, of, kind), type: kind === "loop" ? "image/gif" : "image/jpeg" };
  const sharp = (await import("sharp")).default;
  // On white, so a dark logo stays visible in a dark mail app.
  return { bytes: await sharp(await logo(of)).resize(96, 96, { fit: "contain", background: "#fff" }).flatten({ background: "#fff" }).png({ palette: true }).toBuffer(), type: "image/png" };
};

export async function renderDigest(board: ReelBoard, art: Artwork, options: { logos: Record<string, string>; brief?: boolean; now?: number; inline?: boolean }) {
  const first = buildDigest(board, { ...options, ...reviewLinks });
  const made = new Map<string, { bytes: Buffer; type: string }>();
  await Promise.all(first.pictures.map(async (p) => {
    const file = await art(p).catch(() => null);
    if (file) made.set(p.cid, file);
  }));
  // A logo that cannot be read falls back to initials. A video without a picture still keeps its title and link.
  const logos = Object.fromEntries(Object.entries(options.logos).filter(([, of]) => first.pictures.some((p) => p.kind === "logo" && p.of === of && made.has(p.cid))));
  const digest = buildDigest(board, { ...options, ...reviewLinks, logos, src: options.inline
    ? (p) => { const file = made.get(p.cid); return file ? `data:${file.type};base64,${file.bytes.toString("base64")}` : ""; } : undefined });
  return { digest, files: digest.pictures.flatMap((p) => { const file = made.get(p.cid); return file ? [{ cid: p.cid, ...file }] : []; }) };
}

const readPassword = async ({ keychain, user }: MailSettings) =>
  (await promisify(execFile)("security", ["find-generic-password", "-s", keychain, "-a", user, "-w"], { timeout: 10000 })).stdout.replace(/\n$/, "");
type Send = (settings: MailSettings, digest: Digest, files: { cid: string; bytes: Buffer; type: string }[]) => Promise<unknown>;
export const smtp = (password = readPassword, ca?: string): Send => async (settings, digest, files) => {
  const pass = await password(settings).catch(() => { throw Object.assign(Error("The mailbox password isn’t in this Mac’s Keychain."), { command: "CONN" }); });
  const transport = createTransport({
    host: settings.host, port: settings.port, secure: true, auth: { user: settings.user, pass },
    connectionTimeout: 20000, greetingTimeout: 20000, socketTimeout: 120000, ...(ca ? { tls: { ca } } : {}),
  });
  try {
    await transport.sendMail({
      from: `Hangar <${settings.from}>`, to: settings.to, subject: digest.subject, text: digest.text, html: digest.html,
      attachments: files.map((f, i) => ({ filename: `${i + 1}.${f.type.split("/")[1]}`, content: f.bytes, cid: f.cid, contentType: f.type, contentDisposition: "inline" as const })),
    });
  } finally { transport.close(); }
};

/** `scheduled` keeps to once a day. `now` is a button press, and always shows every app. */
export async function sendReview(db: Db, board: () => Promise<ReelBoard>, logos: (board: ReelBoard) => Record<string, string>, art: Artwork,
  mode: "scheduled" | "now", { send = smtp(), now = Date.now() }: { send?: Send; now?: number } = {}): Promise<MailLog | undefined> {
  const settings = mailSettings(db);
  check(settings, "The review email isn’t set up yet.", 409);
  const before = mailLog(db);
  if (mode === "scheduled" && !mailTurn(before, now)) return before;
  const day = dateInDubai(now), at = new Date(now).toISOString();
  const tries = before?.day === day && before.status === "failed" ? before.tries + 1 : 1;
  const ready = await board();
  const plan = mode === "now" ? { send: true, brief: false, reason: "" } : mailPlan(ready, settings.every, before, now);
  const { saving, ready: due } = needsPick(ready);
  if (mode === "now") check(saving.length || due.length, "Every app already has a pick. There is nothing to send.", 409);
  const waiting = saving.map((a) => a.host);
  const kept = (before?.shown ?? []).filter((host) => waiting.includes(host));
  const shown = plan.send && !plan.brief ? waiting : kept;
  if (!plan.send) {
    const log: MailLog = { day, at, status: "nothing", detail: plan.reason, tries, shown };
    db.set(logKey, log);
    return log;
  }
  const { digest, files } = await renderDigest(ready, art, { logos: logos(ready), brief: plan.brief, now });
  // Claim the send first, so two runs can never both email.
  db.tx(() => {
    const current = mailLog(db);
    check(current?.at === before?.at && (current?.status !== "sending" || now - Date.parse(current.at) > 600000), "An email is already being sent.", 409);
    db.set(logKey, { day, at, status: "sending", tries, shown: kept });
  });
  try {
    await send(settings, digest, files);
    db.set(logKey, { day, at, status: "sent", detail: digest.subject, tries, shown });
  } catch (e) {
    const { command = "", code = "", responseCode = 0 } = e as { command?: string; code?: string; responseCode?: number };
    // Only a failure before the message was handed over is safe to try again.
    const early = command === "CONN" || command.startsWith("AUTH") || ["EAUTH", "EDNS", "ECONNECTION"].includes(code);
    db.set(logKey, { day, at, status: "failed", tries: early ? tries : 0, shown: kept,
      detail: early ? "Couldn’t reach or sign in to the mail server." : responseCode >= 400 ? `The mail server refused the email (${responseCode}).` : "The mail server stopped answering. The email may still have arrived." });
  }
  return mailLog(db);
}
