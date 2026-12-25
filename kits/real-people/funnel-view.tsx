"use client";

// The funnel as an app's own admin page shows it. It brings its own styles and takes its text color from the page, so
// it fits a light or a dark theme; give it the app's accent color.

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { makeFunnelDrill, type FunnelUi } from "./funnel-drill";
import { FUNNEL_SCHEMA, type FunnelRange, type FunnelReport, type FunnelWindow } from "./real-people";

const CSS = `
.rpf{--rpf-line:color-mix(in srgb,currentColor 16%,transparent);--rpf-soft:color-mix(in srgb,currentColor 9%,transparent);display:grid;gap:16px;font-size:14px;line-height:1.5}
.rpf *{box-sizing:border-box;margin:0;padding:0}
.rpf p,.rpf small{font-size:12px;opacity:.72}
.rpf-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
.rpf-ranges{display:inline-flex;gap:2px;padding:3px;border-radius:10px;background:var(--rpf-soft)}
.rpf button{min-height:36px;padding:0 14px;border:0;border-radius:8px;background:none;color:inherit;font:inherit;cursor:pointer}
.rpf button:focus-visible{outline:2px solid var(--rpf-accent);outline-offset:2px}
.rpf button[aria-pressed=true]{font-weight:600;box-shadow:inset 0 0 0 1.5px var(--rpf-accent)}
.rpf-card{padding:18px;border:1px solid var(--rpf-line);border-radius:14px;min-width:0}
.rpf-card h2{margin-bottom:14px;font-size:15px;font-weight:600;line-height:1.3;font-family:inherit;letter-spacing:0;color:inherit}
.rpf ol,.rpf ul{display:grid;gap:14px;list-style:none}
.rpf-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.rpf-row b{font-size:18px;font-variant-numeric:tabular-nums}
.rpf-row small{margin-left:8px}
.rpf-track{height:20px;margin:5px 0 4px;border-radius:6px;overflow:hidden;background:var(--rpf-soft)}
.rpf ul .rpf-track{height:8px;margin:4px 0 0}
.rpf ul .rpf-row b{font-size:14px}
.rpf-track i{display:block;height:100%;border-radius:inherit;background:var(--rpf-accent)}
.rpf-two{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))}
.rpf-days{display:flex;align-items:flex-end;gap:2px;height:120px;border-bottom:1px solid var(--rpf-line)}
.rpf-days span{display:flex;flex:1;flex-direction:column;justify-content:flex-end;height:100%;min-width:0}
.rpf-dates{display:flex;justify-content:space-between;gap:12px;margin:4px 0 8px;white-space:nowrap}
.rpf-days i{display:block;background:var(--rpf-accent)}
.rpf-days i:first-child{border-radius:3px 3px 0 0;opacity:.38}
.rpf-days i:first-child:last-child{opacity:1}
.rpf button.rpf-go{display:block;width:100%;min-height:0;margin:-6px -8px;padding:6px 8px;width:calc(100% + 16px);text-align:left}
.rpf button.rpf-go:hover{background:var(--rpf-soft)}
.rpf-go .rpf-row b::after{content:"›";margin-left:8px;opacity:.5;font-weight:400}
.rpf-days button{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%;min-width:0;min-height:0;padding:0;border-radius:3px 3px 0 0}
.rpf-days button:hover{background:var(--rpf-soft)}
.rpf-note{padding:40px 18px;border:1px dashed var(--rpf-line);border-radius:14px;text-align:center}
.rpf-note button{margin-top:12px;border:1px solid var(--rpf-line)}
`;

const share = (part: number, whole: number) => {
  if (!whole) return "–";
  const p = (100 * part) / whole;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
};
const words = (name: string) => {
  const text = name.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const shortDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en", { day: "numeric", month: "short", timeZone: "UTC" });
const people = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "person" : "people"}`;

function Frame({ accent, children }: { accent: string; children: ReactNode }) {
  return (
    <section className="rpf" aria-label="Real people" style={{ "--rpf-accent": accent } as CSSProperties}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {children}
    </section>
  );
}

/** A row that opens its details when there is somewhere to open them. */
const Go = ({ onOpen, children }: { onOpen?: () => void; children: ReactNode }) =>
  onOpen ? <button type="button" className="rpf-go" onClick={onOpen}>{children}</button> : <>{children}</>;

const Bar = ({ part, whole }: { part: number; whole: number }) => (
  <span className="rpf-track" aria-hidden="true" style={{ display: "block" }}>
    {part > 0 && <i style={{ width: `max(4px, ${(100 * part) / whole}%)` }} />}
  </span>
);

function List({ title, empty, rows }: { title: string; empty: string; rows: { name: string; count: number; note?: string; onOpen?: () => void }[] }) {
  const top = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="rpf-card">
      <h2>{title}</h2>
      {rows.length ? (
        <ul>
          {rows.map((r) => (
            <li key={r.name}>
              <Go onOpen={r.onOpen}>
                <span className="rpf-row">
                  <span>{words(r.name)}</span>
                  <span>
                    {r.note && <small style={{ marginRight: 8 }}>{r.note}</small>}
                    <b>{r.count.toLocaleString("en")}</b>
                  </span>
                </span>
                <Bar part={r.count} whole={top} />
              </Go>
            </li>
          ))}
        </ul>
      ) : (
        <p>{empty}</p>
      )}
    </div>
  );
}

function Days({ window: w, from, onDay }: { window: FunnelWindow; from: string; onDay?: (date: string) => void }) {
  // Days before counting began have no number, not a zero.
  const days = w.daily.filter((d) => d.date >= from);
  const top = Math.max(1, ...days.map((d) => d.visited));
  if (!days.length) return null;
  return (
    <div className="rpf-card">
      <h2>New people per day</h2>
      {/* Few days stay narrow bars, and the dates stay under the first and the last. */}
      <div style={{ maxWidth: Math.max(120, days.length * 38) }}>
        <div className="rpf-days" role={onDay ? "group" : "img"} aria-label={`New people per day, at most ${top} on one day`}>
          {days.map((d) => {
            const title = `${shortDate(d.date)}: ${people(d.visited)}, ${d.engaged} engaged`;
            const bars = (
              <>
                {d.visited > d.engaged && <i style={{ height: `${(100 * (d.visited - d.engaged)) / top}%` }} />}
                {d.engaged > 0 && <i style={{ height: `${(100 * d.engaged) / top}%` }} />}
              </>
            );
            return onDay && d.visited
              ? <button key={d.date} type="button" title={title} aria-label={title} onClick={() => onDay(d.date)}>{bars}</button>
              : <span key={d.date} title={title}>{bars}</span>;
          })}
        </div>
        <div className="rpf-dates">
          <small>{shortDate(days[0].date)}</small>
          {days.length > 1 && <small>{shortDate(days[days.length - 1].date)}</small>}
        </div>
      </div>
      <p>Solid is engaged, faded only visited. Most in a day: {top}.</p>
    </div>
  );
}

/** With `ui`, every number opens the visits it counts. */
export function FunnelView({ report, accent = "#6366f1", ui }: { report: FunnelReport; accent?: string; ui?: FunnelUi }) {
  const [range, setRange] = useState<FunnelRange>(30);
  const w = report.windows.find((x) => x.days === range) ?? report.windows[0];
  const drill = useMemo(() => (ui && w ? makeFunnelDrill(report, w, ui) : null), [report, w, ui]);
  if (!report.countedFrom || !w) {
    return (
      <Frame accent={accent}>
        <div className="rpf-note">Counting is on. The first person to click, tap, type or scroll on the live site shows up here.</div>
      </Frame>
    );
  }
  const top = w.steps[0].people;
  const { staff, existingMembers } = w.leftOut;
  return (
    <Frame accent={accent}>
      <div className="rpf-bar">
        <p>New people whose first visit was in this range. Counted since {shortDate(report.countedFrom)}.</p>
        <div className="rpf-ranges" role="group" aria-label="Range">
          {report.windows.map((x) => (
            <button key={x.days} type="button" aria-pressed={range === x.days} onClick={() => setRange(x.days)}>
              {x.days} days
            </button>
          ))}
        </div>
      </div>
      <div className="rpf-card">
        <h2>From visit to active member</h2>
        <ol>
          {w.steps.map((s, i) => (
            <li key={s.key}>
              <Go onOpen={drill ? () => drill.step(s.key) : undefined}>
                <span className="rpf-row">
                  <span>{s.label}</span>
                  <span>
                    {i > 0 && <small style={{ marginRight: 8 }}>{share(s.people, w.steps[i - 1].people)} of {w.steps[i - 1].label.toLowerCase()}</small>}
                    <b>{s.people.toLocaleString("en")}</b>
                  </span>
                </span>
                <Bar part={s.people} whole={top} />
              </Go>
              <p>{s.means}</p>
            </li>
          ))}
        </ol>
        <div style={{ marginTop: 18 }}>
          <Go onOpen={drill?.cameBack}>
            <span className="rpf-row"><span>Came back on a later day</span><span><small style={{ marginRight: 8 }}>{share(w.cameBack, top)}</small><b>{w.cameBack.toLocaleString("en")}</b></span></span>
          </Go>
        </div>
      </div>
      <Days window={w} from={report.countedFrom} onDay={drill ? (date) => drill.day(date) : undefined} />
      <div className="rpf-two">
        <List title="Where they came from" empty="Nobody new in this range."
          rows={w.sources.map((s) => ({ name: s.source, count: s.visited, note: `${share(s.engaged, s.visited)} engaged`, onOpen: drill ? () => drill.source(s.source) : undefined }))} />
        <List title="What they used" empty="Nobody has used a feature in this range."
          rows={w.features.map((f) => ({ name: f.name, count: f.people, onOpen: drill ? () => drill.feature(f.name) : undefined }))} />
      </div>
      <p>
        Left out: bots and page loads nobody touched, {staff} staff {staff === 1 ? "browser" : "browsers"}, and {existingMembers} from
        people who already had an account. Your own browser is left out once you have signed in on it.
        {drill && <button type="button" onClick={drill.leftOut} style={{ textDecoration: "underline", fontSize: 12 }}>What is left out</button>}
      </p>
    </Frame>
  );
}

/** Loads the app's own report with the signed-in admin's ID token and shows it. */
export function RealPeopleFunnel({ getToken, accent = "#6366f1", endpoint = "/api/admin/funnel", ui }: {
  getToken: () => Promise<string>;
  accent?: string;
  endpoint?: string;
  ui?: FunnelUi;
}) {
  const [report, setReport] = useState<FunnelReport | null>(null);
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    (async () => {
      try {
        const res = await fetch(endpoint, { headers: { Authorization: `Bearer ${await getToken()}` }, cache: "no-store" });
        const body = await res.json();
        if (!res.ok || body.schema !== FUNNEL_SCHEMA) throw new Error(body.error);
        if (current) setReport(body);
      } catch (e) {
        const said = e instanceof Error && /^The funnel/.test(e.message) ? e.message : "The funnel could not be loaded.";
        if (current) setProblem(said);
      }
    })();
    return () => {
      current = false;
    };
    // getToken is often a new function on every render; the report is read once per visit or retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, attempt]);

  if (report) return <FunnelView report={report} accent={accent} ui={ui} />;
  return (
    <Frame accent={accent}>
      <div className="rpf-note" role={problem ? "alert" : "status"}>
        {problem || "Loading…"}
        {problem && (
          <div>
            <button type="button" onClick={() => { setProblem(""); setAttempt((n) => n + 1); }}>Try again</button>
          </div>
        )}
      </div>
    </Frame>
  );
}
