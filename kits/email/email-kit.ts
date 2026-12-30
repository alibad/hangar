/**
 * One email design for every app. An app describes an email (what happened, what to do, the facts) and names its brand;
 * this file turns that into a subject, HTML and plain text. No app writes email HTML of its own.
 *
 * It has no imports, so it runs in a website, a cloud function or a script. The HTML is tables with inline styles because
 * Outlook and Gmail need that; the style block only adds dark mode and phone sizes, and may be stripped without harm.
 */

export type Brand = {
  name: string;
  /** The app's main colour, as #rrggbb. Buttons and links use it, made darker or lighter where it would be hard to read. */
  color: string;
  /** A square PNG at a public https address. Without one the first letter is shown. */
  logo?: string;
  site: string;
  /** One quiet line under every email. */
  tagline?: string;
};
export type Tone = "plain" | "good" | "warn" | "bad";
export type Link = { label: string; url: string };
export type Fact = { label: string; value: string | number; url?: string; note?: string };
export type Item = { title: string; text?: string; url?: string; value?: string };
export type Block =
  | { type: "text"; text: string; title?: string }
  | { type: "facts"; rows: Fact[]; title?: string }
  | { type: "quote"; text: string; from?: string }
  | { type: "steps"; items: Item[]; title?: string }
  | { type: "list"; items: Item[]; title?: string }
  | { type: "stats"; items: { label: string; value: string | number; change?: string; up?: boolean }[]; title?: string }
  /** Bars are drawn against the largest value, or against `max` when the values are out of something, such as 100. */
  | { type: "bars"; rows: { label: string; value: number; second?: number; shown?: string }[]; max?: number; title?: string; note?: string }
  | { type: "days"; rows: { label: string; sub?: string; value: number }[]; title?: string; note?: string }
  /** `cid` names a picture attached to the email, which shows even where Gmail hides web pictures; `url` is then where it opens. */
  | { type: "image"; url: string; alt: string; title?: string; cid?: string }
  | { type: "code"; text: string; title?: string }
  | { type: "note"; text: string; tone?: Tone };
export type Email = {
  subject: string;
  /** The grey line an inbox shows after the subject. Says something the subject doesn't. */
  preview?: string;
  /** What sort of email this is, in a word or two: "Game error", "Weekly report". */
  kind?: string;
  tone?: Tone;
  title: string;
  lead?: string;
  blocks?: Block[];
  /** The one thing to do next. */
  action?: Link;
  /** Other places to go, as quiet links under the button. */
  links?: Link[];
  /** Facts needed only when digging: ids, versions, addresses. Small, last. */
  details?: Fact[];
  /** Why this person got it. */
  why?: string;
  /** Where to change or stop these emails. Every email that isn't about the person's own action needs one. */
  manage?: Link;
};
export type Message = { subject: string; html: string; text: string };

/** The strictest limits among the apps' database rules. */
const MAX_SUBJECT = 190, MAX_BODY = 32_000;
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const INK = "#17181a", SOFT = "#5f6368", LINE = "#e6e7e9", PANEL = "#f5f6f7", PAGE = "#eef0f2", CARD = "#ffffff";
const D = { ink: "#f1f2f3", soft: "#a9aeb4", line: "#33373c", panel: "#26292d", page: "#101214", card: "#1b1e21" };
const TONES: Record<Tone, { ink: string; bg: string; dInk: string; dBg: string }> = {
  plain: { ink: "#43484e", bg: "#dfe2e6", dInk: "#c9cdd2", dBg: "#30343a" },
  good: { ink: "#0b6b3a", bg: "#dff5e8", dInk: "#7fe0a9", dBg: "#12382a" },
  warn: { ink: "#8a4b00", bg: "#ffedd1", dInk: "#ffc56e", dBg: "#44300f" },
  bad: { ink: "#b3261e", bg: "#fde4e1", dInk: "#ffaaa2", dBg: "#4a1f1c" },
};

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ENTITIES[c]);
/** Escaped text where **bold** and line breaks still work. */
const rich = (value: string) => esc(value).replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/\r?\n/g, "<br>");
const flat = (value: string) => value.replace(/\*\*([^*\n]+)\*\*/g, "$1");
/** Only web and mail addresses become links. */
const href = (url: string) => (/^(https?:|mailto:)/i.test(url) ? esc(url) : "");
const clip = (value: string, max: number) => (value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`);

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const light = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
/** The colour, moved towards `to` until it reads on `on`. */
function readable(color: string, on: string, to: string) {
  const from = rgb(color), end = rgb(to);
  for (let step = 0; step <= 20; step++) {
    const mixed = `#${from.map((v, i) => Math.round(v + ((end[i] - v) * step) / 20).toString(16).padStart(2, "0")).join("")}`;
    if (contrast(mixed, on) >= 4.5) return mixed;
  }
  return to;
}

const table = (inner: string, attrs = "", style = "") =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${attrs}${style ? ` style="${style}"` : ""}>${inner}</table>`;
const row = (inner: string, pad = "0") => `<tr><td style="padding:${pad}">${inner}</td></tr>`;

function blockHtml(block: Block, link: (url: string, text: string, style?: string) => string, accent: string): string {
  const head = "title" in block && block.title ? `<div class="i" style="padding-bottom:10px;font-size:15px;line-height:20px;font-weight:700;color:${INK}">${esc(block.title)}</div>` : "";
  const note = "note" in block && block.note ? `<div class="s" style="padding-top:8px;font-size:13px;line-height:18px;color:${SOFT}">${esc(block.note)}</div>` : "";
  const line = (first: boolean) => (first ? "" : `border-top:1px solid ${LINE};`);
  const track = (share: number, color: string, height: number) => {
    const pct = share > 0 ? Math.max(3, Math.round(share * 100)) : 0;
    const part = (width: string, bg: string, cls = "") => `<td${cls} width="${width}" height="${height}" bgcolor="${bg}" style="height:${height}px;background:${bg};font-size:0;line-height:0">&nbsp;</td>`;
    return table(`<tr>${pct ? part(`${pct}%`, color) : ""}${pct < 100 ? part(`${100 - pct}%`, PANEL, ' class="p"') : ""}</tr>`);
  };
  switch (block.type) {
    case "text":
      return `${head}<div class="i" style="font-size:16px;line-height:25px;color:${INK}">${rich(block.text)}</div>`;
    case "quote":
      return table(`<tr><td class="p i" bgcolor="${PANEL}" style="padding:16px 18px;border-radius:12px;background:${PANEL};font-size:17px;line-height:26px;color:${INK};word-break:break-word">${esc(block.text).replace(/\r?\n/g, "<br>")}${block.from ? `<div class="s" style="padding-top:8px;font-size:14px;line-height:20px;color:${SOFT}">${esc(block.from)}</div>` : ""}</td></tr>`);
    case "facts":
      return head + table(block.rows.map((f, i) => `<tr><td class="l" style="${line(!i)}padding:${i ? 12 : 0}px 0 12px"><div class="s" style="font-size:13px;line-height:18px;color:${SOFT}">${esc(f.label)}</div><div class="i" style="font-size:16px;line-height:23px;color:${INK};word-break:break-word">${f.url ? link(f.url, String(f.value)) : esc(f.value)}</div>${f.note ? `<div class="s" style="font-size:13px;line-height:19px;color:${SOFT};word-break:break-word">${rich(f.note)}</div>` : ""}</td></tr>`).join(""));
    case "steps":
      return head + table(block.items.map((s, i) => `<tr><td width="40" valign="top" style="padding:0 0 16px"><div class="p i" style="width:28px;height:28px;border-radius:14px;background:${PANEL};text-align:center;font-size:14px;line-height:28px;font-weight:700;color:${INK}">${i + 1}</div></td><td valign="top" style="padding:2px 0 16px"><div class="i" style="font-size:16px;line-height:23px;font-weight:600;color:${INK}">${s.url ? link(s.url, s.title) : rich(s.title)}</div>${s.text ? `<div class="s" style="font-size:14px;line-height:21px;color:${SOFT};word-break:break-word">${rich(s.text)}</div>` : ""}</td></tr>`).join(""));
    case "list":
      return head + table(block.items.map((s, i) => `<tr><td class="l" valign="top" style="${line(!i)}padding:12px 12px 12px 0"><div class="i" style="font-size:16px;line-height:23px;font-weight:600;color:${INK};word-break:break-word">${s.url ? link(s.url, s.title) : esc(s.title)}</div>${s.text ? `<div class="s" style="font-size:14px;line-height:21px;color:${SOFT};word-break:break-word">${rich(s.text)}</div>` : ""}</td><td class="l i" align="right" valign="top" style="${line(!i)}padding:12px 0;font-size:16px;line-height:23px;font-weight:700;color:${INK};white-space:nowrap">${esc(s.value)}</td></tr>`).join(""));
    case "stats": {
      // Four go two and two; anything else goes in threes.
      const across = block.items.length === 4 ? 2 : Math.min(3, block.items.length), width = Math.floor(100 / across), rows = [];
      for (let i = 0; i < block.items.length; i += across) rows.push(block.items.slice(i, i + across));
      return head + rows.map((r, n) => table(`<tr>${r.map((s) => `<td width="${width}%" valign="top" style="padding:${n ? 18 : 0}px 8px 0 0"><div class="i big" style="font-size:30px;line-height:34px;font-weight:700;letter-spacing:-.5px;color:${INK}">${esc(s.value)}</div><div class="i" style="padding-top:2px;font-size:14px;line-height:19px;color:${INK}">${esc(s.label)}</div>${s.change ? `<div class="${s.up === undefined ? "s" : s.up ? "tg" : "tb"}" style="font-size:13px;line-height:18px;color:${s.up === undefined ? SOFT : s.up ? TONES.good.ink : TONES.bad.ink}">${esc(s.change)}</div>` : ""}</td>`).join("")}</tr>`)).join("");
    }
    case "bars": {
      const max = Math.max(block.max ?? 1, ...block.rows.map((r) => Math.max(r.value, r.second ?? 0)));
      return head + table(block.rows.map((r) => `<tr><td class="i" width="34%" style="padding:6px 12px 6px 0;font-size:14px;line-height:19px;color:${INK}">${esc(r.label)}</td><td style="padding:6px 0">${track(r.value / max, accent, 10)}${r.second === undefined ? "" : `<div style="height:3px;font-size:0;line-height:3px">&nbsp;</div>${track(r.second / max, "#8b9198", 5)}`}</td><td class="i" width="64" align="right" style="padding:6px 0 6px 10px;font-size:14px;line-height:19px;font-weight:700;color:${INK};white-space:nowrap">${esc(r.shown ?? r.value)}</td></tr>`).join("")) + note;
    }
    case "days": {
      const max = Math.max(1, ...block.rows.map((r) => r.value)), width = Math.floor(100 / block.rows.length);
      const bar = (v: number) => `<table role="presentation" align="center" width="28" cellpadding="0" cellspacing="0" border="0"><tr><td${v ? "" : ' class="p"'} height="${v ? Math.max(6, Math.round((v / max) * 72)) : 3}" bgcolor="${v ? accent : LINE}" style="background:${v ? accent : LINE};border-radius:4px 4px 0 0;font-size:0;line-height:0;height:${v ? Math.max(6, Math.round((v / max) * 72)) : 3}px">&nbsp;</td></tr></table>`;
      return head + table(`<tr>${block.rows.map((r) => `<td width="${width}%" align="center" valign="bottom"><div class="i" style="padding-bottom:4px;font-size:14px;font-weight:700;color:${INK}">${r.value || "&nbsp;"}</div>${bar(r.value)}</td>`).join("")}</tr><tr>${block.rows.map((r) => `<td class="s l" align="center" style="border-top:1px solid ${LINE};padding-top:6px;font-size:13px;line-height:17px;color:${SOFT}">${esc(r.label)}${r.sub ? `<span class="x"><br>${esc(r.sub)}</span>` : ""}</td>`).join("")}</tr>`) + note;
    }
    case "image": {
      const picture = `<img src="${block.cid ? `cid:${esc(block.cid)}` : href(block.url)}" alt="${esc(block.alt)}" width="496" style="display:block;width:100%;max-width:496px;height:auto;border:0;border-radius:12px">`;
      return head + (block.cid && href(block.url) ? `<a href="${href(block.url)}">${picture}</a>` : picture);
    }
    case "code":
      return `${head}<div class="p i" style="padding:14px 16px;border-radius:12px;background:${PANEL};font:13px/20px ${MONO};color:${INK};white-space:pre-wrap;word-break:break-word">${esc(block.text)}</div>`;
    case "note": {
      const tone = block.tone ?? "plain";
      return `<div class="t-${tone}" style="padding:12px 16px;border-radius:12px;background:${TONES[tone].bg};font-size:14px;line-height:21px;color:${TONES[tone].ink}">${rich(block.text)}</div>`;
    }
  }
}

function html(brand: Brand, email: Email): string {
  const color = /^#[0-9a-f]{6}$/i.test(brand.color) ? brand.color : "#3366cc";
  const onLight = readable(color, PAGE, "#000000"), onDark = readable(color, D.panel, "#ffffff");
  // White on the brand colour where that reads; a bright colour keeps itself and takes dark words.
  const words = contrast("#ffffff", color) >= 4.5 ? "#ffffff" : contrast(INK, color) >= 4.5 ? INK : "#ffffff";
  const button = words === "#ffffff" ? readable(color, "#ffffff", "#000000") : color;
  const link = (url: string, text: string, style = "") => (href(url) ? `<a class="a" href="${href(url)}" style="color:${onLight};text-decoration:underline;${style}">${esc(text)}</a>` : esc(text));
  const tone = email.tone ?? "plain";
  const mark = brand.logo && href(brand.logo)
    ? `<img src="${href(brand.logo)}" width="32" height="32" alt="" style="display:block;width:32px;height:32px;border:0;border-radius:8px">`
    : `<div style="width:32px;height:32px;border-radius:8px;background:${button};color:${words};text-align:center;font-size:17px;line-height:32px;font-weight:700">${esc(brand.name.slice(0, 1))}</div>`;
  const parts = [
    `<h1 class="i h" style="margin:0;font-size:26px;line-height:32px;font-weight:700;letter-spacing:-.4px;color:${INK};word-break:break-word">${esc(email.title)}</h1>${email.lead ? `<div class="s" style="padding-top:8px;font-size:17px;line-height:26px;color:${SOFT}">${rich(email.lead)}</div>` : ""}`,
    ...(email.blocks ?? []).map((b) => blockHtml(b, link, color)),
  ];
  const action = email.action && href(email.action.url)
    ? table(`<tr><td class="b" align="center" bgcolor="${button}" style="border-radius:12px;background:${button}"><a href="${href(email.action.url)}" style="display:block;padding:15px 20px;font-size:17px;line-height:22px;font-weight:700;color:${words};text-decoration:none">${esc(email.action.label)}</a></td></tr>`) : "";
  const links = email.links?.length ? `<div class="s" style="font-size:15px;line-height:24px;color:${SOFT};text-align:center">${email.links.map((l) => link(l.url, l.label)).join(" &nbsp;·&nbsp; ")}</div>` : "";
  const details = email.details?.length ? table(email.details.map((f) => `<tr><td class="s" width="34%" valign="top" style="padding:4px 12px 4px 0;font-size:13px;line-height:19px;color:${SOFT}">${esc(f.label)}</td><td class="s" valign="top" style="padding:4px 0;font-size:13px;line-height:19px;color:${SOFT};word-break:break-word">${f.url ? link(f.url, String(f.value)) : esc(f.value)}</td></tr>`).join("")) : "";
  const foot = [
    email.why ? esc(email.why) : "",
    [link(brand.site, brand.site.replace(/^https?:\/\/(www\.)?|\/$/g, "")), email.manage ? link(email.manage.url, email.manage.label) : ""].filter(Boolean).join(" &nbsp;·&nbsp; "),
    brand.tagline ? esc(brand.tagline) : "",
  ].filter(Boolean).join("<br>");
  const tones = (Object.keys(TONES) as Tone[]).map((t) => `.t-${t}{background:${TONES[t].dBg}!important;color:${TONES[t].dInk}!important}`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(email.subject)}</title><style>
@media(max-width:480px){.c{padding:24px 20px!important}.h{font-size:24px!important;line-height:30px!important}.big{font-size:26px!important}.x{display:none!important}}
@media(prefers-color-scheme:dark){.g{background:${D.page}!important}.k{background:${D.card}!important}.p{background:${D.panel}!important}.i{color:${D.ink}!important}.s{color:${D.soft}!important}.l{border-color:${D.line}!important}.a{color:${onDark}!important}.tg{color:${TONES.good.dInk}!important}.tb{color:${TONES.bad.dInk}!important}${tones}}
</style></head><body class="g" style="margin:0;padding:0;background:${PAGE}"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(email.preview ?? email.lead ?? "")}${"&#847;&zwnj;&nbsp;".repeat(40)}</div>
${table(`<tr><td align="center" style="padding:20px 10px 32px">${table(
    row(table(`<tr><td width="42" valign="middle">${mark}</td><td class="i" valign="middle" style="font-size:16px;line-height:20px;font-weight:700;color:${INK}">${esc(brand.name)}</td>${email.kind ? `<td align="right" valign="middle"><span class="t-${tone}" style="display:inline-block;padding:5px 12px;border-radius:14px;background:${TONES[tone].bg};font-size:13px;line-height:18px;font-weight:600;color:${TONES[tone].ink}">${esc(email.kind)}</span></td>` : ""}</tr>`), "0 6px 14px") +
    `<tr><td class="k c" bgcolor="${CARD}" style="padding:32px;border-radius:18px;background:${CARD}">${table([...parts, action, links].filter(Boolean).map((p, i) => row(p, `${i ? 24 : 0}px 0 0`)).join("") + (details ? `<tr><td style="padding:28px 0 0"><div class="l" style="border-top:1px solid ${LINE};padding-top:16px">${details}</div></td></tr>` : ""))}</td></tr>` +
    `<tr><td class="s" align="center" style="padding:20px 16px 0;font-size:13px;line-height:21px;color:${SOFT}">${foot}</td></tr>`,
    "", `max-width:560px;text-align:left;font-family:${FONT}`)}</td></tr>`, ` class="g" bgcolor="${PAGE}"`, `background:${PAGE}`)}</body></html>`;
}

function blockText(block: Block): string {
  const head = "title" in block && block.title ? `${block.title.toUpperCase()}\n` : "";
  const item = (s: Item, mark: string) => `${mark} ${flat(s.title)}${s.value ? `: ${s.value}` : ""}${s.text ? `\n  ${flat(s.text)}` : ""}${s.url ? `\n  ${s.url}` : ""}`;
  switch (block.type) {
    case "text": case "note": return head + flat(block.text);
    case "quote": return `"${block.text}"${block.from ? `\n- ${block.from}` : ""}`;
    case "facts": return head + block.rows.map(factText).join("\n");
    case "steps": return head + block.items.map((s, i) => item(s, `${i + 1}.`)).join("\n");
    case "list": return head + block.items.map((s) => item(s, "-")).join("\n");
    case "stats": return head + block.items.map((s) => `${s.label}: ${s.value}${s.change ? ` (${s.change})` : ""}`).join("\n");
    case "bars": case "days": return `${head}${block.rows.map((r) => `${r.label}${"sub" in r && r.sub ? ` ${r.sub}` : ""}: ${"shown" in r && r.shown ? r.shown : r.value}`).join("\n")}${block.note ? `\n${block.note}` : ""}`;
    case "image": return `${head}${block.alt}: ${block.url}`;
    case "code": return head + block.text;
  }
}
const factText = (f: Fact) => `${f.label}: ${f.value}${f.url ? ` ${f.url}` : ""}${f.note ? `\n  ${flat(f.note)}` : ""}`;

function text(brand: Brand, email: Email): string {
  return [
    email.title, email.lead && flat(email.lead), ...(email.blocks ?? []).map(blockText),
    email.action && `${email.action.label}: ${email.action.url}`, email.links?.map((l) => `${l.label}: ${l.url}`).join("\n"),
    email.details?.map(factText).join("\n"),
    ["--", email.why, `${brand.name}: ${brand.site}`, email.manage && `${email.manage.label}: ${email.manage.url}`].filter(Boolean).join("\n"),
  ].filter(Boolean).join("\n\n") + "\n";
}

/** Shortens every long piece of text, so an oversized email loses words rather than breaking its layout. */
function shorten<T>(value: T, max: number): T {
  if (typeof value === "string") return (/^(https?:|mailto:)/i.test(value) ? value : clip(value, max)) as T;
  if (Array.isArray(value)) return value.map((v) => shorten(v, max)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shorten(v, max)])) as T;
  return value;
}

/** `max` is the longest HTML and text the app's database accepts; Gmail itself cuts an email off at about 100,000. */
export function renderEmail(brand: Brand, email: Email, max = MAX_BODY): Message {
  const subject = clip(email.subject.replace(/\s+/g, " ").trim(), MAX_SUBJECT);
  let made = { subject, html: html(brand, email), text: text(brand, email) };
  for (const words of [6000, 2000, 600, 200]) {
    if (made.html.length <= max && made.text.length <= max) return made;
    const less = shorten(email, words);
    made = { subject, html: html(brand, less), text: text(brand, less) };
  }
  for (let blocks = [...(email.blocks ?? [])]; blocks.length && (made.html.length > max || made.text.length > max);) {
    blocks = blocks.slice(0, -1);
    const less = shorten({ ...email, blocks }, 200);
    made = { subject, html: html(brand, less), text: text(brand, less) };
  }
  return made;
}

/*
 * Emails that every app sends in the same words. `team` ones go to the app's Google Group.
 */
type Person = { name?: string | null; email?: string | null; id?: string | null };
const whoIs = (p?: Person) => (p?.name && p.email ? `${p.name} (${p.email})` : p?.name || p?.email || p?.id || "");
const teamWhy = (brand: Brand) => `Sent to the ${brand.name} team group.`;
/** "Bug" is red, everything else is plain. */
const feedbackTone = (category?: string): Tone => (/bug|error|broken|crash/i.test(category ?? "") ? "bad" : "plain");
/** Rows without a value are left out. */
export const facts = (rows: { label: string; value?: string | number | null; url?: string }[]): Fact[] =>
  rows.filter((r): r is Fact => r.value !== undefined && r.value !== null && r.value !== "");

/** Team: someone sent feedback. */
export function feedbackEmail(brand: Brand, f: { category?: string; title?: string; text?: string; page?: string; pageUrl?: string; from?: Person; url?: string; urlLabel?: string; image?: string; details?: Fact[] }): Message {
  const title = f.title?.trim() || (f.text ? clip(f.text.trim().split(/\r?\n/)[0], 90) : "New feedback");
  const words = f.text?.trim(), from = whoIs(f.from);
  return renderEmail(brand, {
    subject: `Feedback${f.category ? ` (${f.category})` : ""}: ${title}`,
    preview: words && words !== title ? words : f.page ? `On ${f.page}` : "",
    kind: f.category || "Feedback",
    tone: feedbackTone(f.category),
    title,
    blocks: [
      ...(words && words !== title ? [{ type: "quote" as const, text: words, from }] : []),
      ...(f.image ? [{ type: "image" as const, url: f.image, alt: "Screenshot sent with the feedback" }] : []),
      { type: "facts" as const, rows: facts([{ label: "Page", value: f.page || f.pageUrl, url: f.pageUrl }, { label: "From", value: words && words !== title ? "" : from }]) },
    ].filter((b) => b.type !== "facts" || b.rows.length),
    action: f.url ? { label: f.urlLabel ?? "Open the report", url: f.url } : undefined,
    details: f.details,
    why: teamWhy(brand),
  });
}

/** Team: a report was closed. */
export function issueClosedEmail(brand: Brand, i: { number: number | string; title: string; comment?: string; labels?: string; by?: string; url?: string }): Message {
  return renderEmail(brand, {
    subject: `Fixed: ${i.title} (#${i.number})`,
    preview: i.comment || `Report #${i.number} is closed.`,
    kind: "Fixed", tone: "good",
    title: i.title,
    blocks: i.comment ? [{ type: "text", title: "What changed", text: i.comment }] : [],
    action: i.url ? { label: `Open report #${i.number}`, url: i.url } : undefined,
    details: facts([{ label: "Report", value: `#${i.number}` }, { label: "Labels", value: i.labels }, { label: "By", value: i.by }]),
    why: teamWhy(brand),
  });
}

/** The person who sent feedback: it is dealt with. */
export function feedbackDoneEmail(brand: Brand, f: { title: string; comment?: string; name?: string | null; url?: string; urlLabel?: string }): Message {
  const first = f.name?.trim().split(/\s+/)[0];
  return renderEmail(brand, {
    subject: `Your ${brand.name} feedback is dealt with`,
    preview: f.comment || f.title,
    kind: "Your feedback", tone: "good",
    title: first ? `Done, ${first}. Thank you` : "Done. Thank you",
    blocks: [{ type: "quote", text: f.title, from: "Your feedback" }, ...(f.comment ? [{ type: "text" as const, title: "What changed", text: f.comment }] : [])],
    action: { label: f.urlLabel ?? `Open ${brand.name}`, url: f.url || brand.site },
    why: "You got this because you asked to hear back about your feedback.",
  });
}

/** Team: something happened in the app, such as a sign-up or a payment. */
export function activityEmail(brand: Brand, a: { title: string; subject?: string; kind?: string; tone?: Tone; lead?: string; who?: Person; rows?: Fact[]; blocks?: Block[]; action?: Link; links?: Link[]; details?: Fact[] }): Message {
  const rows = [...facts([{ label: "Who", value: whoIs(a.who) }]), ...(a.rows ?? [])];
  return renderEmail(brand, {
    subject: a.subject ?? a.title,
    preview: a.lead ?? rows.map((r) => `${r.label}: ${r.value}`).join(" · "),
    kind: a.kind ?? "Activity", tone: a.tone,
    title: a.title, lead: a.lead,
    blocks: [...(rows.length ? [{ type: "facts" as const, rows }] : []), ...(a.blocks ?? [])],
    action: a.action, links: a.links, details: a.details,
    why: teamWhy(brand),
  });
}
