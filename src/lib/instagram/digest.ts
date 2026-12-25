// The review email: every app that needs a pick, with a picture of every video. Links only open the review page.
import { createHash } from "node:crypto";
import type { ReelAccount, ReelBoard, ReelCard } from "./reels.ts";

export type Picture = { cid: string; kind: "still" | "loop" | "logo"; of: string };
export type Digest = { subject: string; html: string; text: string; pictures: Picture[]; ready: number; saving: number };
type Options = { now?: number; phone: string; mac: string; logos?: Record<string, string>; brief?: boolean; src?: (p: Picture) => string };

const dubai = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", ...options });
const weekday = dubai({ weekday: "long" });
const today = dubai({ weekday: "long", day: "numeric", month: "long" });
const evening = dubai({ weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
const clock = dubai({ weekday: "long", hour: "numeric", minute: "2-digit", hour12: true });
const at = (f: Intl.DateTimeFormat, iso: string) => f.format(new Date(iso)).replace(" am", " AM").replace(" pm", " PM");
const most = 40;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const names = (all: string[]) => {
  const shown = all.slice(0, all.length > 3 ? 2 : all.length);
  const last = all.length > shown.length ? `${all.length - shown.length} more` : shown.pop()!;
  return shown.length ? shown.join(", ") + " and " + last : last;
};
const short = (s: string, max: number) => {
  const line = s.replace(/\s+/g, " ").trim();
  return line.length <= max ? line : line.slice(0, line.lastIndexOf(" ", max)).replace(/[.,;:!?]$/, "") + "…";
};
const seconds = (r: ReelCard) => `${Math.round(r.seconds)} sec`;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export const needsPick = (board: ReelBoard) => ({
  ready: board.accounts.filter((a) => a.due && !a.blocker),
  saving: board.accounts.filter((a) => a.due && a.blocker),
});

export function buildDigest(board: ReelBoard, options: Options): Digest {
  const { now = Date.now(), logos = {}, brief = false, phone, mac } = options;
  const { ready, saving } = needsPick(board);
  const pictures: Picture[] = [];
  const src = options.src ?? ((p: Picture) => "cid:" + p.cid);
  const image = (kind: Picture["kind"], of: string) => {
    const picture = { kind, of, cid: `${kind}-${kind === "logo" ? createHash("sha256").update(of).digest("hex").slice(0, 12) : of.slice(0, 16)}@hangar` };
    if (!pictures.some((p) => p.cid === picture.cid)) pictures.push(picture);
    return src(picture);
  };
  const open = (a?: ReelAccount, r?: ReelCard) => esc(phone + (a ? "/" + encodeURIComponent(a.host) + (r ? "/" + r.id : "") : ""));
  const evenings = [...new Set(ready.map((a) => a.slot!))];
  const day = evenings.length === 1 ? at(weekday, evenings[0]) + "’s" : "the next";
  const cutoff = ready.map((a) => a.check).filter(Boolean).sort()[0];

  const subject = ready.length ? `Pick ${day} Reels for ${names(ready.map((a) => a.name))}`
    : `Save Reels for ${names(saving.map((a) => a.name))}`;
  const lead = ready.length
    ? `Pick one or more for each app.${cutoff ? ` Choose before ${at(clock, cutoff)} to make that evening.` : ""}`
    : "These apps are waiting for an Instagram account. Save the Reels you like now.";
  const title = ready.length ? (evenings.length === 1 ? `What should go out on ${at(weekday, evenings[0])}?` : "What should go out next?") : "Which Reels should we keep?";

  const mark = (a: ReelAccount, size: number) => logos[a.host]
    ? `<img src="${image("logo", logos[a.host])}" width="${size}" height="${size}" alt="" style="display:block">`
    : `<div class="mark" style="width:${size}px;height:${size}px;line-height:${size}px;border-radius:${Math.round(size / 4)}px;background:#e9ecfb;color:#2f46c4;text-align:center;font-size:${Math.round(size / 2.7)}px;font-weight:700">${esc(a.name.slice(0, 2).toUpperCase())}</div>`;
  const button = (href: string, label: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td class="button" align="center" bgcolor="#2f46c4" style="border-radius:12px;background:#2f46c4"><a href="${href}" style="display:block;padding:15px 20px;color:#ffffff;font-size:16px;font-weight:700;text-decoration:none">${esc(label)}</a></td></tr></table>`;
  const head = (a: ReelAccount, size: number, detail: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td width="${size + 12}" valign="middle">${mark(a, size)}</td><td valign="middle"><div class="ink" style="font-size:${size > 40 ? 19 : 16}px;line-height:1.25;font-weight:700;color:#1d1b19">${esc(a.name)}</div><div class="soft" style="font-size:13px;line-height:1.4;color:#655e56">${detail}</div></td></tr></table>`;

  const entry = (a: ReelAccount, r: ReelCard) => `<tr><td class="line" style="padding:14px 0;border-top:1px solid #ebe6de"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
<td width="128" valign="top"><a href="${open(a, r)}"><img src="${image("loop", r.hash)}" width="114" height="152" alt="${esc(r.hook)}" style="display:block;width:114px;height:152px;border-radius:12px;background:#ddd8d0"></a></td>
<td valign="top"><div class="soft" style="font-size:12px;line-height:1.4;color:#655e56">${esc(r.kind)} · ${seconds(r)}</div>
<div style="padding:4px 0 5px"><a class="ink" href="${open(a, r)}" style="font-size:17px;line-height:1.28;font-weight:700;color:#1d1b19;text-decoration:none">${esc(r.hook)}</a></div>
<div class="soft" style="font-size:14px;line-height:1.45;color:#655e56">${esc(short(r.caption, 80))}</div>
<div style="padding-top:8px"><a class="link" href="${open(a, r)}" style="font-size:14px;font-weight:700;color:#2f46c4;text-decoration:none">Watch and pick&nbsp;›</a></div></td></tr></table></td></tr>`;

  const card = (inner: string, pad = 20) => `<table role="presentation" class="card" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#ffffff" style="background:#ffffff;border-radius:18px;margin:0 0 14px"><tr><td style="padding:${pad}px">${inner}</td></tr></table>`;
  const big = (a: ReelAccount) => card(head(a, 48, `@${esc(a.handle ?? "")} · next free evening ${esc(at(evening, a.slot!))}`) +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:14px">${a.next.map((r) => entry(a, r)).join("")}</table>` +
    button(open(a), `Pick for ${a.name}`));
  // Kept lean: Gmail cuts off a message over 102 KB, and this repeats for every app.
  const small = (a: ReelAccount) => card(head(a, 40, `${a.waiting} finished Reels · <a class="link" href="${open(a)}" style="color:#2f46c4">Choose&nbsp;›</a>`) +
    `<table role="presentation" class="three" cellpadding="0" cellspacing="0" width="100%"><tr>${a.next.map((r) =>
      `<td width="33%" valign="top"><a class="soft" href="${open(a, r)}"><img src="${image("still", r.hash)}" width="100%" alt="${esc(r.hook)}">${esc(r.kind.split(" ")[0])} · ${seconds(r)}</a></td>`).join("")}</tr></table>`, 16);

  const section = (heading: string, detail: string) => `<div style="padding:14px 4px 12px"><div class="ink" style="font-size:20px;line-height:1.3;font-weight:700;color:#1d1b19">${esc(heading)}</div><div class="soft" style="font-size:14px;line-height:1.5;color:#655e56">${esc(detail)}</div></div>`;
  const later = !saving.length ? "" : brief
    ? card(`<div class="ink" style="font-size:16px;font-weight:700;color:#1d1b19">${plural(saving.length, "more app")} waiting for an Instagram account</div><div class="soft" style="font-size:14px;line-height:1.5;color:#655e56;padding-top:3px">You can save Reels for them now. <a class="link" href="${open()}" style="color:#2f46c4;font-weight:700;text-decoration:none">See all&nbsp;›</a></div>`, 18)
    : section(ready.length ? "Save for later" : "Your apps", `${saving.length === 1 ? "This app is" : `These ${saving.length} apps are`} waiting for an Instagram account. Save the Reels you like. You’ll be asked again before anything is posted.`) + saving.slice(0, most).map(small).join("") +
      (saving.length > most ? card(`<a class="link" href="${open()}" style="color:#2f46c4">See ${saving.length - most} more on the review page&nbsp;›</a>`, 18) : "");
  const step = (time: string, what: string) => `<tr><td width="92" valign="top" class="ink" style="padding:3px 0;font-size:13px;font-weight:700;color:#1d1b19">${time}</td><td class="soft" style="padding:3px 0;font-size:13px;line-height:1.45;color:#655e56">${what}</td></tr>`;

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(subject)}</title><style>
.three{margin-top:12px}.three td{padding:0 3px}.three a{font-size:12px;line-height:1.7;color:#655e56;text-decoration:none}.three img{display:block;width:100%;height:auto;border-radius:10px}.link{font-weight:700;text-decoration:none}
@media (prefers-color-scheme:dark){.page{background:#141210!important}.card{background:#201d1a!important}.ink{color:#f5f1ea!important}.soft{color:#b8afa4!important}.link{color:#a9b6ff!important}.line{border-color:#37322c!important}.mark{background:#2b3052!important;color:#c3ccff!important}}
</style></head><body class="page" style="margin:0;padding:0;background:#f4f1ec"><div style="display:none;max-height:0;overflow:hidden">${esc(lead)}</div>
<table role="presentation" class="page" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#f4f1ec" style="background:#f4f1ec"><tr><td align="center" style="padding:22px 12px 36px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;text-align:left"><tr><td>
<div style="padding:0 4px 18px"><div class="soft" style="font-size:13px;color:#655e56"><b class="ink" style="color:#1d1b19">Hangar</b> · ${esc(today.format(now))}</div>
<h1 class="ink" style="margin:10px 0 8px;font-size:28px;line-height:1.18;letter-spacing:-.5px;color:#1d1b19">${esc(title)}</h1>
<div class="soft" style="font-size:16px;line-height:1.5;color:#655e56;padding-bottom:16px">${esc(lead)}</div>${button(open(), "See everything in one place")}</div>
${ready.map(big).join("")}${later}
${card(`<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${step("6:15 AM", "Hangar prepares the videos")}${step("9:00 AM", "This email, only when an app needs a pick")}${step("8:00 AM", "Next day, your picks are handed to Instagram")}${step("7:00 PM", "They are posted")}</table>`, 18)}
<div class="soft" style="padding:2px 4px;font-size:13px;line-height:1.55;color:#655e56">Nothing is posted until you confirm it on the review page. Opening a link does not approve anything. Keep your MacBook awake to play the videos on your phone. On the MacBook itself, <a class="link" href="${esc(mac)}" style="color:#2f46c4">open the page here</a>, where you can also change how often this comes.</div>
</td></tr></table></td></tr></table></body></html>`;

  const lines = (a: ReelAccount) => [`${a.name}${a.slot && !a.blocker ? ` (@${a.handle}, ${at(evening, a.slot)})` : ""}`,
    ...a.next.map((r) => `- ${r.hook} (${r.kind}, ${seconds(r)})`), decodeURIComponent(phone) + "/" + a.host, ""];
  const text = [title, lead, "", ...ready.flatMap(lines),
    ...(saving.length ? [`${plural(saving.length, "app")} waiting for an Instagram account`, "", ...(brief ? [] : saving.flatMap(lines))] : []),
    "Nothing is posted until you confirm it on the review page.", "On the MacBook: " + mac].join("\n");
  return { subject, html, text, pictures, ready: ready.length, saving: saving.length };
}
