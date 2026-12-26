/** Walks the phone app against scripts/mobile-demo.mjs and saves pictures to screenshots/mobile-app. */
import { fork } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

// Playwright is not a dependency here. PLAYWRIGHT points at any installed copy.
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || "playwright");

/** Waits for sheets to finish sliding. Endless spinners are ignored. */
const settle = page => page.evaluate(() => Promise.race([new Promise(done => setTimeout(done, 900)), new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))).then(() =>
  Promise.allSettled(document.getAnimations().filter(a => a.effect.getComputedTiming().iterations !== Infinity).map(a => a.finished)))]));
mkdirSync("screenshots/mobile-app", { recursive: true });
const only = process.argv[2];
const demo = fork("scripts/mobile-demo.mjs", { silent: true });
demo.stderr.on("data", d => process.stderr.write(d));
const first = await new Promise(done => demo.stdout.once("data", d => done(String(d).trim())));
const invite = async used => used ? new Promise(done => { demo.once("message", done); demo.send("next"); }) : first;
const browser = await chromium.launch();
const problems = [];
let used = false;
try {
  for (const [name, width, height, theme] of [["light", 390, 844, "light"], ["dark", 390, 844, "dark"], ["small", 320, 568, "light"]].filter(v => !only || v[0] === only)) {
    const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true })).newPage();
    page.setDefaultTimeout(8000);
    page.on("console", m => { if (m.type() === "error") problems.push(name + ": " + m.text()); });
    page.on("pageerror", e => problems.push(name + ": " + e.message));
    await page.addInitScript(t => localStorage.setItem("bt-theme", t), theme);
    const shot = async label => { await settle(page);
      const wide = await page.evaluate(() => [...document.querySelectorAll(".hm, dialog[open] .hx-sheet-body")].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className));
      if (wide.length) problems.push(`${name} ${label}: wider than the screen ${wide}`);
      await page.screenshot({ path: `screenshots/mobile-app/${name}-${label}.png` }); };
    const tab = t => page.getByRole("navigation").getByRole("button", { name: t, exact: true }).click();
    const close = () => page.locator("dialog[open]").last().getByRole("button", { name: "Close" }).click();
    await page.goto(await invite(used)); used = true;
    await page.getByRole("heading", { name: "Needs you" }).waitFor();
    await shot("home");
    await page.getByRole("button", { name: /Choose how invoices/ }).click(); await shot("reply");
    await page.getByRole("textbox").fill("Keep counting."); await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByRole("heading", { name: "Keep counting." }).waitFor(); await shot("replied");
    await page.getByRole("button", { name: "Stop", exact: true }).click(); await shot("stop");
    await page.getByRole("button", { name: "Stop task" }).click(); await page.waitForTimeout(400);
    await page.goBack(); await page.waitForTimeout(300);
    if (await page.locator("dialog[open]").count()) problems.push(name + ": back did not close the task");
    await page.getByRole("button", { name: "New task" }).click(); await page.locator(".sp-trigger").click();
    await page.getByPlaceholder("Search project options").fill("orch"); await shot("picker"); await page.keyboard.press("Enter");
    await page.getByPlaceholder("What should get done?").fill("Add a harvest calendar with a reminder a week before each crop."); await shot("task");
    await page.getByRole("button", { name: "Start", exact: true }).click(); await page.getByRole("heading", { name: /harvest calendar/ }).waitFor(); await close();
    await tab("Projects"); await page.getByText("Tide Clock").first().waitFor(); await shot("projects");
    await page.getByRole("button", { name: /Paper Trail/ }).click(); await shot("project");
    await page.locator("dialog[open]").last().getByRole("button", { name: "Push", exact: true }).click(); await shot("push"); await page.locator("dialog[open]").last().getByRole("button", { name: "Push" }).click();
    await page.getByText("Pushed 2 commits").waitFor(); await close(); await settle(page);
    await page.getByRole("button", { name: "Products" }).click(); await shot("products");
    await tab("Studio"); await shot("studio");
    await page.getByRole("button", { name: /^Chat/ }).click(); await page.getByPlaceholder("Message").fill("When is a spring tide?"); await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByLabel("Copy answer").waitFor({ timeout: 15000 }); await shot("chat"); await close(); await settle(page);
    await page.getByRole("button", { name: /^Image/ }).click(); await shot("image-off");
    if (await page.getByRole("button", { name: "Start it" }).count()) await page.getByRole("button", { name: "Start it" }).click();
    await page.getByText("is off.").waitFor({ state: "detached" });
    await page.getByRole("textbox").fill("A kite over dunes"); await shot("image"); await page.getByRole("button", { name: "Make", exact: true }).click();
    await page.getByText("A kite over dunes").waitFor(); await shot("making");
    await page.getByRole("button", { name: /lighthouse/ }).click(); await page.locator(".hx-stage img").waitFor(); await shot("viewer"); await close(); await settle(page);
    await page.getByRole("button", { name: /^Library/ }).click(); await page.getByText("Tide dial").waitFor(); await shot("library"); await close();
    await tab("Mac"); await page.getByText("Agent usage").waitFor(); await shot("mac");
    await page.locator(".hx-usage").scrollIntoViewIfNeeded(); await shot("usage");
    await page.evaluate(() => scrollTo(0, 1e5)); await shot("settings");
    const small = await page.evaluate(() => [...document.querySelectorAll("button:not([disabled])")].filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.height < 39 || r.width < 38); }).map(b => b.textContent || b.ariaLabel));
    if (small.length) problems.push(name + ": small targets " + small.join(", "));
    await page.context().close();
  }
} catch (e) { problems.push(e.message.split("\n").slice(0, 6).join("\n")); await browser.contexts()[0]?.pages()[0]?.screenshot({ path: "screenshots/mobile-app/stuck.png" }).catch(() => {}); }
finally { await browser.close(); demo.kill(); }
console.log(problems.length ? problems.join("\n") : "Walkthrough finished with no problems.");
process.exit(problems.length ? 1 : 0);
