import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { kitFile } from "../kits/email/install.mjs";

const INSTALL = fileURLToPath(new URL("../kits/email/install.mjs", import.meta.url));
const run = (...args) => execFileSync(process.execPath, [INSTALL, ...args], { encoding: "utf8" });
const source = await kitFile();
const { renderEmail, contrast, feedbackEmail, issueClosedEmail, feedbackDoneEmail, activityEmail, facts } = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source)).toString("base64")}`);
const brand = { name: "Notes", color: "#ffd400", site: "https://notes.example" };

test("the email kit installs, says when a copy is current, and notices an edited one", async () => {
  const folder = join(await mkdtemp(join(tmpdir(), "email-kit-")), "email");
  assert.match(run(folder), /Wrote .*email-kit\.ts/);
  assert.match(run(folder), /Already current/);
  assert.match(run(folder, "--check"), /Current/);
  await writeFile(join(folder, "email-kit.ts"), "// mine");
  assert.equal(spawnSync(process.execPath, [INSTALL, folder, "--check"]).status, 1);
});

test("the kit imports nothing, so it runs anywhere", () => assert.doesNotMatch(source, /^import |require\(/m));

test("people's words can't become markup, and only web and mail addresses become links", () => {
  const evil = '<img src=x onerror=alert(1)>"\'';
  const { html } = renderEmail(brand, { subject: evil, title: evil, lead: evil, kind: evil, why: evil,
    action: { label: evil, url: "javascript:alert(1)" }, details: [{ label: evil, value: evil, url: "data:text/html,x" }],
    blocks: [{ type: "text", text: evil }, { type: "quote", text: evil, from: evil }, { type: "facts", rows: [{ label: evil, value: evil, note: evil, url: "javascript:x" }] },
      { type: "steps", items: [{ title: evil, text: evil }] }, { type: "list", items: [{ title: evil, value: evil }] }, { type: "stats", items: [{ label: evil, value: evil, change: evil }] },
      { type: "bars", rows: [{ label: evil, value: 1, shown: evil }], note: evil }, { type: "days", rows: [{ label: evil, sub: evil, value: 1 }] }, { type: "code", text: evil }, { type: "note", text: evil },
      { type: "image", url: "https://notes.example/a.png", alt: evil }] });
  assert.doesNotMatch(html, /<img src=x|javascript:|data:text/);
});

test("every email also reads as plain text, with its links", () => {
  const { text } = renderEmail(brand, { subject: "s", title: "Your week", blocks: [{ type: "stats", items: [{ label: "Notes", value: 4, change: "+1" }] }], action: { label: "Open", url: "https://notes.example/week" }, why: "You asked for this." });
  assert.equal(text, "Your week\n\nNotes: 4 (+1)\n\nOpen: https://notes.example/week\n\n--\nYou asked for this.\nNotes: https://notes.example\n");
});

test("buttons and links are readable whatever the app's colour", () => {
  for (const color of ["#ffd400", "#00ff88", "#ff0000", "#777777", "#111111", "#ffffff", "#3366cc", "#ef5b3f"]) {
    const { html } = renderEmail({ ...brand, color }, { subject: "s", title: "t", action: { label: "Go", url: "https://notes.example" } });
    const [, button, words] = html.match(/background:(#\w{6})"><a [^>]*color:(#\w{6})/);
    assert.ok(contrast(button, words) >= 4.5, `button ${color}`);
    assert.ok(contrast(html.match(/class="a"[^>]*style="color:(#\w{6})/)[1], "#eef0f2") >= 4.5, `link ${color}`);
    assert.ok(contrast(html.match(/\.a\{color:(#\w{6})/)[1], "#1b1e21") >= 4.5, `dark link ${color}`);
  }
});

test("an email too long for the database loses words, not its layout", () => {
  const { html, text } = renderEmail(brand, { subject: "x".repeat(500), title: "t", blocks: Array.from({ length: 60 }, () => ({ type: "text", text: "&".repeat(9000) })) });
  assert.ok(html.length <= 32_000 && text.length <= 32_000);
  assert.ok(html.endsWith("</html>"));
  assert.equal((html.match(/<table/g)).length, (html.match(/<\/table>/g)).length);
});

test("the emails every app sends need only the brand and the facts", () => {
  const f = feedbackEmail(brand, { category: "Bug", text: "The list is empty\nafter I sign in", page: "/notes", pageUrl: "https://notes.example/notes", from: { email: "sam@example.com" }, url: "https://notes.example/r/1" });
  assert.equal(f.subject, "Feedback (Bug): The list is empty");
  assert.match(f.text, /after I sign in/);
  assert.match(f.text, /sam@example\.com/);
  assert.match(f.text, /Notes team group/);
  assert.equal(feedbackEmail(brand, {}).subject, "Feedback: New feedback");
  assert.equal(issueClosedEmail(brand, { number: 4, title: "Empty list", comment: "Fixed the filter." }).subject, "Fixed: Empty list (#4)");
  assert.match(feedbackDoneEmail(brand, { title: "Empty list", name: "Sam Lee" }).text, /Done, Sam\. Thank you/);
  const a = activityEmail(brand, { title: "Sam signed up", who: { name: "Sam Lee", email: "sam@example.com" }, rows: facts([{ label: "Plan", value: "" }, { label: "City", value: "Doha" }]) });
  assert.match(a.text, /Who: Sam Lee \(sam@example\.com\)/);
  assert.doesNotMatch(a.text, /Plan/);
});
