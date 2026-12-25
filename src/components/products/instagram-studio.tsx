"use client";
import { useEffect, useState, useRef, type FormEvent } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  Clapperboard,
  CirclePlay,
  Film,
  Link2,
  ListChecks,
  RefreshCw,
  Sparkles,
  Upload,
  Mic,
  Plus,
  Search,
} from "lucide-react";
import { SearchPicker, PickerMark } from "../ui/search-picker";
import { watchPriorityChanges } from "@/lib/project-priorities";
import { workspaceResponse } from "@/lib/workspace-response";
import type { Story, Brand, Studio } from "@/lib/instagram/store";
import "./instagram.css";
import { libraryId } from "@/lib/instagram/portfolio";
import InstagramSetup from "./instagram-setup";
import InstagramReview from "./instagram-review";
import InstagramToday from "./instagram-today";

const api = "/api/products/instagram";
const dubai = (s: string) => new Date(Date.parse(s) + 14400000).toISOString().slice(0, 16);
const when = (s: string) =>
  new Date(s).toLocaleString("en-GB", {
    timeZone: "Asia/Dubai",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const media = (p: Story) => api + "?video=" + p.id + "&v=" + p.media?.hash;
const tabs = [
  ["Picks", ListChecks],
  ["Account setup", Plus],
  ["Review", CirclePlay],
  ["Studio", Clapperboard],
  ["Calendar", CalendarDays],
  ["Accounts", Link2],
  ["Results", ChartNoAxesCombined],
] as const;
type Tab = (typeof tabs)[number][0];
type Run = (action: string, args?: Record<string, unknown>, file?: File) => Promise<boolean>;
const values = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
const option = (b: Brand) => ({
  id: b.id,
  label: b.name,
  detail: b.account ? "@" + b.account.profile : b.link.replace("https://", "") || b.id,
  image: b.image,
  keywords: b.handle + " " + b.audience,
});
function Status({ p }: { p: Story }) {
  return (
    <span className="ig-status" data-state={p.state}>
      {p.release
        ? p.release.status === "ready"
          ? "Private approval"
          : p.release.status
        : p.state === "Draft"
          ? p.media
            ? "Video draft"
            : "Brief"
          : p.state === "Recorded"
            ? "Recorded manually"
            : p.state}
    </span>
  );
}
function Player({ p }: { p: Story }) {
  return p.media ? (
    <video
      className="ig-video"
      key={p.media.hash}
      controls
      playsInline
      preload="metadata"
      src={media(p) + "#t=0.45"}
      aria-label={p.hook}
    />
  ) : (
    <div className="ig-placeholder">
      <Film size={32} />
      No video yet
    </div>
  );
}
function ReelHandoff({ p, run, open }: { p: Story; run: Run; open: boolean }) {
  const [copied, setCopied] = useState("");
  return (
    <details className="ig-note" open={open}>
      <summary>Publish with Meta Business Suite</summary>
      <p>Download the video and use this caption in Meta. After the Reel is live, record its link here.</p>
      <div className="ig-buttons">
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(p.caption);
              setCopied("Caption copied.");
            } catch {
              setCopied("Select and copy the caption above.");
            }
          }}
        >
          Copy caption
        </button>
        <a href="https://business.facebook.com/latest/" target="_blank" rel="noreferrer">
          Open Meta Business Suite <ArrowUpRight size={14} />
        </a>
      </div>
      {copied && <p role="status">{copied}</p>}
      <form onSubmit={(event) => void run("record-reel", values(event))}>
        <label>
          Published Reel link
          <input
            type="url"
            name="url"
            required
            maxLength={500}
            placeholder="https://www.instagram.com/reel/…"
          />
        </label>
        <button>Record Reel link</button>
      </form>
    </details>
  );
}
function Accounts({ data, b, run }: { data: Studio; b: Brand; run: Run }) {
  const [account, setAccount] = useState(b.account?.id ?? "");
  const target = data.review?.find((row) => row.host === b.id);
  const mapped = data.accounts.some((a) => a.id === account);
  return (
    <div className="ig-two">
      <section>
        {data.review ? (
          <>
            <h3>Instagram delivery</h3>
            <p>
              {target?.handle ? "@" + target.handle : "No confirmed account"} ·{" "}
              {target?.delivery === "browser"
                ? "Meta Business Suite"
                : target?.delivery === "api"
                  ? "Meta API"
                  : "Private drafts only"}
            </p>
            {target?.hold && <p>{target.hold}</p>}
            {target?.composer && (
              <a href={target.composer} target="_blank" rel="noreferrer">
                Open Meta Business Suite ↗
              </a>
            )}
            <p>
              Changing a suggested handle does not connect an account. Editing a profile withdraws pending
              approvals.
            </p>
          </>
        ) : (
          <>
            <h3>Connect automatic scheduling</h3>
            <p>
              Connect your professional Instagram accounts in{" "}
              <a target="_blank" rel="noreferrer" href="https://platform.postiz.com/">
                Postiz ↗
              </a>
              . Verify one workspace key here, then match each app to its account. For manual publishing, open
              a video draft in Studio and choose Meta Business Suite.
            </p>
            <form
              onSubmit={(e) => {
                const form = e.currentTarget;
                const v = values(e);
                void run("connect", v).then((ok) => {
                  if (ok) form.reset();
                });
              }}
            >
              <label>
                Postiz API key
                <input
                  type="password"
                  name="token"
                  autoComplete="off"
                  required
                  placeholder="Saved privately on this Mac"
                />
              </label>
              <div className="ig-buttons">
                <button className="ig-primary">
                  {data.configured ? "Replace and verify" : "Verify connection"}
                </button>
                {data.configured && (
                  <>
                    <button type="button" onClick={() => run("verify")}>
                      Recheck
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          confirm(
                            "Clear the local key and all app mappings? Posts already scheduled in Postiz stay scheduled.",
                          )
                        )
                          void run("disconnect");
                      }}
                    >
                      Disconnect
                    </button>
                  </>
                )}
              </div>
            </form>
            <p>
              {data.verified
                ? data.accounts.length + " available accounts · verified " + when(data.verified)
                : "No verified connection"}
            </p>
          </>
        )}
        <hr />
        <h4>Profile link</h4>
        <p>Use this tagged link in the Instagram bio. Hangar does not edit your public profile.</p>
        {b.link && (
          <a href={tagged(b)} target="_blank" rel="noreferrer">
            {tagged(b)}
          </a>
        )}
        <p>Pausing stops local work. Cancel any scheduled posts in the provider calendar.</p>
      </section>
      <form
        onSubmit={(e) => {
          const v = values(e);
          void run("profile", { ...v, account, paused: v.paused === "on" });
        }}
      >
        <h3>{b.name}</h3>
        {!data.review && (
          <SearchPicker
            label="Instagram account"
            value={mapped ? account : ""}
            onChange={setAccount}
            options={[
              { id: "", label: "Unassigned", detail: "Local drafts only", icon: <Link2 size={16} /> },
              ...data.accounts.map((a) => ({
                id: a.id,
                label: "@" + a.profile,
                detail: a.label + " · " + a.kind,
                icon: <CirclePlay size={16} />,
              })),
            ]}
          />
        )}
        {account && !mapped && (
          <p>
            Previously mapped account unavailable. Recheck Postiz or{" "}
            <button type="button" onClick={() => setAccount("")}>
              remove mapping
            </button>
          </p>
        )}
        <label>
          Suggested handle · availability unverified
          <input required name="handle" defaultValue={b.handle} maxLength={30} />
        </label>
        <label>
          Bio
          <textarea required name="bio" defaultValue={b.bio} maxLength={150} />
        </label>
        <label>
          Product URL
          <input type="url" required name="link" defaultValue={b.link} />
        </label>
        <label>
          Audience
          <textarea required name="audience" defaultValue={b.audience} />
        </label>
        <label>
          Outcome to measure
          <textarea required name="goal" defaultValue={b.goal} />
        </label>
        <label className="ig-inline">
          <input type="checkbox" name="paused" defaultChecked={b.paused} />
          Pause this brand
        </label>
        <button className="ig-primary">Save profile &amp; reset approvals</button>
      </form>
    </div>
  );
}
function tagged(b: Brand) {
  const url = new URL(b.link);
  url.searchParams.set("utm_source", "instagram");
  url.searchParams.set("utm_medium", "organic_social");
  url.searchParams.set("utm_campaign", b.handle);
  return url.href;
}
function Editor({
  p,
  b,
  run,
  done,
  next,
}: {
  p?: Story;
  b: Brand;
  run: Run;
  done: () => void;
  next: string;
}) {
  const [local, setLocal] = useState(p ? dubai(p.when) : next);
  return (
    <form
      className="ig-editor"
      onSubmit={(e) => {
        const v = values(e);
        void run(p ? "edit" : "new", { ...v, when: local + ":00+04:00" }).then((ok) => {
          if (ok) done();
        });
      }}
    >
      <h3>{p ? "Edit this post" : "New post for " + b.name}</h3>
      <label>
        Time in Dubai
        <input type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} required />
      </label>
      {!p && (
        <button
          type="button"
          onClick={() =>
            run("write", { when: local + ":00+04:00" }).then((ok) => {
              if (ok) done();
            })
          }
        >
          <Sparkles size={15} /> Write a draft with local AI
        </button>
      )}
      <label>
        Opening line
        <input name="hook" required maxLength={110} defaultValue={p?.hook} />
      </label>
      <label>
        Caption
        <textarea name="caption" rows={5} required maxLength={2200} defaultValue={p?.caption} />
      </label>
      <label>
        Shot plan
        <textarea name="shot" rows={3} required maxLength={1000} defaultValue={p?.shot} />
      </label>
      {p && <p>Editing copy clears the previous video. Any edit clears approval.</p>}
      <div className="ig-buttons">
        <button className="ig-primary">Save draft</button>
        <button type="button" onClick={done}>
          Cancel
        </button>
      </div>
    </form>
  );
}
function Calendar({ data, pick }: { data: Studio; pick: (host: string, id?: string) => void }) {
  const [search, setSearch] = useState("");
  const [start, setStart] = useState(0);
  const dates = Array.from({ length: 7 }, (_, i) =>
    dubai(new Date(Date.now() + 86400000 * (i + start + 1)).toISOString()).slice(0, 10),
  );
  return (
    <>
      <div className="ig-buttons">
        <label className="ig-inline">
          <Search size={16} />
          <input
            type="search"
            aria-label="Filter calendar"
            placeholder="Find a focused app"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <button onClick={() => setStart(start - 7)}>← Previous</button>
        <button onClick={() => setStart(0)}>Upcoming</button>
        <button onClick={() => setStart(start + 7)}>Next →</button>
      </div>
      <div className="ig-scroll">
        <table>
          <thead>
            <tr>
              <th>Focus · Dubai time</th>
              {dates.map((d) => (
                <th key={d}>
                  {new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.brands
              .filter((x) => !data.review || data.review.some((t) => t.host === x.id))
              .filter((x) => (x.name + " " + x.id).toLowerCase().includes(search.toLowerCase()))
              .map((x) => (
                <tr key={x.id}>
                  <th>
                    <button onClick={() => pick(x.id)}>
                      <PickerMark option={option(x)} />
                      {x.name}
                      {x.paused ? " · Paused" : ""}
                    </button>
                  </th>
                  {dates.map((d) => {
                    const day = data.stories.filter(
                      (p) => p.host === x.id && dubai(p.release?.when ?? p.when).startsWith(d),
                    );
                    return (
                      <td key={d}>
                        {day.length
                          ? day.map((p) => (
                              <button key={p.id} title={p.hook} onClick={() => pick(x.id, p.id)}>
                                <Status p={p} />
                                <small>{dubai(p.release?.when ?? p.when).slice(-5)}</small>
                              </button>
                            ))
                          : "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
export default function InstagramStudio({ host, onPick }: { host: string; onPick: (host: string, reviewing?: boolean) => void }) {
  const [data, setData] = useState<Studio>(),
    [selected, setSelected] = useState(""),
    [tab, setTab] = useState<Tab>(() => {
      if (typeof window === "undefined") return "Studio";
      const query = new URLSearchParams(location.search);
      if (query.get("picks") === "1") return "Picks";
      if (query.get("setup") === "1") return "Account setup";
      return query.has("series") || query.has("episode") || query.has("review") ? "Review" : "Studio";
    }),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [edit, setEdit] = useState<"edit" | "new" | null>(null),
    [batch, setBatch] = useState(false);
  const pending = useRef(false);
  function pick(h: string, id = "") {
    onPick(h);
    setSelected(id);
    setTab("Studio");
    setEdit(null);
    setBatch(false);
    setError("");
  }
  const b = data?.brands.find((x) => x.id === libraryId(host, data?.profiles)) ?? (tab === "Account setup" || tab === "Picks" ? data?.brands[0] : undefined);
  const allPosts = data?.stories.filter((p) => p.host === b?.id) ?? [];
  const today = dubai(new Date().toISOString()).slice(0, 10);
  const upcoming = allPosts.filter((x) => dubai(x.when).slice(0, 10) >= today);
  const posts = [...upcoming, ...allPosts.filter((x) => dubai(x.when).slice(0, 10) < today).reverse()];
  const p =
    posts.find((x) => x.id === selected) ??
    posts.find((x) => Date.parse(x.when) > Date.now() && x.state !== "Skipped") ??
    posts[0];
  const run: Run = async (op, args = {}, file) => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(op);
    setError("");
    try {
      const payload = {
        host: b?.id,
        profileRevision: b?.revision,
        id: p?.id,
        revision: p?.revision,
        action: op,
        ...args,
      };
      const url = file
        ? api +
          "?" +
          new URLSearchParams({
            host: b!.id,
            profileRevision: String(b!.revision),
            id: p!.id,
            revision: String(p!.revision),
          })
        : api;
      const result = await workspaceResponse<Studio>(
        await fetch(
          url,
          op === "read"
            ? { cache: "no-store" }
            : {
                method: "POST",
                headers: { "X-Hangar": "1", "Content-Type": file ? "video/mp4" : "application/json" },
                body: file ?? JSON.stringify(payload),
              },
        ),
      );
      if (!result.review?.length && (tab === "Review" || tab === "Picks")) setTab("Studio");
      setData(result);
      if (op === "new" || op === "write")
        setSelected(
          result.stories.find((x) => x.host === b?.id && !posts.some((y) => y.id === x.id))?.id ?? "",
        );
      if (op === "schedule") setBatch(false);
      return true;
    } catch (e) {
      setError((e as Error).message);
      if (op === "schedule" || op === "verify")
        await fetch(api, { cache: "no-store" })
          .then(workspaceResponse<Studio>)
          .then(setData)
          .catch(() => undefined);
      return false;
    } finally {
      pending.current = false;
      setBusy("");
    }
  };
  useEffect(() => {
    void run("read");
    return watchPriorityChanges("local", () => {
      void run("read");
    });
  }, []);
  if (!data || !b)
    return (
      <div className="ig">
        {error || (!data ? "Loading Instagram studio…" : "This product isn’t in Instagram Studio. Add it to Focus in Pick priorities, then refresh to check its account.")}{" "}
        <button onClick={() => run("read")}>Refresh</button>
      </div>
    );
  // These cover every app at once, so the chosen app's own heading and notices don't apply.
  const wide = tab === "Account setup" || tab === "Picks";
  const destination = data.destinations[b.id];
  const held = data.brands.filter((brand) => data.destinations[brand.id]?.issue);
  const approved = upcoming
    .filter((x) => x.state === "Approved" && x.approved && Date.parse(x.when) > Date.now() + 60000)
    .slice(0, 7);
  const future = new Set(posts.filter((x) => x.state !== "Skipped").map((x) => dubai(x.when).slice(0, 10)));
  let days = 1;
  while (future.has(dubai(new Date(Date.now() + days * 86400000).toISOString()).slice(0, 10))) days++;
  const next = dubai(new Date(Date.now() + days * 86400000).toISOString()).slice(0, 10) + "T19:00";
  const mapped =
    b.account && data.accounts.some((x) => x.id === b.account?.id && x.profile === b.account.profile);
  const deliveries = posts.filter(
    (x) => x.state === "Recorded" || ((x.release || x.approved) && x.state !== "Approved"),
  );
  function switchTab(t: Tab) {
    const url = new URL(location.href);
    url.searchParams.delete("episode");
    if (t === "Review") url.searchParams.set("review", "1");
    else {
      url.searchParams.delete("review");
      url.searchParams.delete("series");
      url.searchParams.delete("volume");
    }
    if (t === "Account setup") url.searchParams.set("setup", "1");
    else url.searchParams.delete("setup");
    if (t === "Picks") url.searchParams.set("picks", "1");
    else url.searchParams.delete("picks");
    history.replaceState(history.state, "", url);
    setTab(t);
    setBatch(false);
    setEdit(null);
    setError("");
  }
  return (
    <section className="ig" aria-label="Instagram studio">
      {!wide && <div className="ig-top">
        <div>
          <h3>Instagram · {b.name}</h3>
          <p>{posts.filter(s=>s.media && s.state==="Draft").length} video drafts · {posts.filter(s=>s.state==="Scheduled").length} scheduled · {posts.filter(s=>s.state==="Published").length} published · {posts.filter(s=>s.state==="Recorded").length} recorded manually</p>
        </div>
        <div className="ig-buttons">
          <button aria-label="Refresh Instagram" onClick={() => run("read")}>
            <RefreshCw size={16} />
          </button>
        </div>
      </div>}
      <fieldset disabled={!!busy}>
        <div className="ig-nav">
          {tab !== "Review" && !wide && (
            <SearchPicker
              label="Focus app"
              compact
              value={b.id}
              options={data.brands.map(option)}
              onChange={pick}
              suggest={async (query, signal) =>
                (
                  await workspaceResponse<{ ids: string[] }>(
                    await fetch("/api/products/suggest", {
                      method: "POST",
                      headers: { "Content-Type": "application/json", "X-Hangar": "1" },
                      body: JSON.stringify({ query }),
                      signal,
                    }),
                  )
                ).ids
              }
            />
          )}
          <div className="ig-buttons">
            {tabs
              .filter(([t]) => (t !== "Review" && t !== "Picks") || data.review?.length)
              .map(([t, Icon]) => (
                <button key={t} aria-pressed={tab === t} onClick={() => switchTab(t)}>
                  <Icon size={15} />
                  {t === "Accounts" ? "Publishing access" : t}
                </button>
              ))}
          </div>
        </div>
        {tab !== "Review" && !wide && held.length > 0 && (
          <div className="ig-buttons ig-note">
            <strong>Bio links blocking publication</strong>
            {held.map((x) => (
              <button key={x.id} onClick={() => pick(x.id)}>
                {x.name}
              </button>
            ))}
          </div>
        )}
        {tab !== "Review" && !wide && tab !== "Calendar" && (
          <div className="ig-row">
            <small>
              {destination
                ? (destination.issue || "Bio page responded") + " · " + when(destination.checked) + " Dubai"
                : "Bio link unverified · Check the public page before approving."}
            </small>
            {destination && <button onClick={() => run("links")}>Recheck bio link</button>}
          </div>
        )}
        {busy && (
          <p role="status" className="ig-note">
            Working on {busy}…
          </p>
        )}
        {error && (
          <p className="ig-note" role="alert">
            {error}
          </p>
        )}
        {data.inactive.length > 0 && (
          <p className="ig-note">
            Outside Focus with outstanding delivery records · {data.inactive.map((x) => x.host).join(", ")}.
            Check the provider calendar. Removing Focus does not cancel a scheduled post.
          </p>
        )}
        {tab === "Picks" ? (
          <InstagramToday data={data} run={run} />
        ) : tab === "Account setup" ? (
          <InstagramSetup data={data} run={run} host={libraryId(host, data?.profiles)} select={h => onPick(h,true)} openStudio={pick} />
        ) : tab === "Review" ? (
          <InstagramReview
            data={data}
            busy={!!busy}
            run={run}
            openStudio={pick}
            onHost={next => onPick(next, true)}
            initialHost={host}
            initialId={selected}
          />
        ) : tab === "Accounts" ? (
          <Accounts key={b.id + b.revision + data.verified} b={b} data={data} run={run} />
        ) : tab === "Calendar" ? (
          <Calendar data={data} pick={pick} />
        ) : tab === "Results" ? (
          <div className="ig-two">
            <section>
              <h3>{b.name} · results</h3>
              <p>{b.goal}</p>
              <p>
                Compare saves, shares and tagged visits. Product events are separate unless you have verified
                attribution.
              </p>
              <a href={`/?products=distribution&product=${encodeURIComponent(b.id)}&view=measurement#products`}>
                Distribution results ↗
              </a>
            </section>
            <section>
              {!deliveries.length && (
                <>
                  <h4>No delivery receipts yet</h4>
                  <p>Scheduled posts and Reel links you record in Studio appear here.</p>
                  <button onClick={() => switchTab("Studio")}>Review videos</button>
                </>
              )}
              {deliveries.map((x) => (
                <div key={x.id}>
                  <Status p={x} />
                  <h4>{x.hook}</h4>
                  {x.state !== "Recorded" && (
                    <p>
                      {when(x.release?.when ?? x.when)} ·{" "}
                      {x.release?.receipt ?? x.remote ?? x.release?.status ?? "Awaiting receipt"}
                    </p>
                  )}
                  {x.url && (
                    <a target="_blank" rel="noreferrer" href={x.url}>
                      Open Instagram ↗
                    </a>
                  )}
                  <p>{x.note}</p>
                  {x.metrics?.map((m) => (
                    <p key={m.label}>
                      {m.label} · {m.value} · {m.date}
                    </p>
                  ))}
                  {x.checked && <p>Checked {when(x.checked)}</p>}
                  {x.approved && x.state !== "Recorded" && (
                    <button onClick={() => run("sync", { id: x.id, revision: x.revision })}>
                      Check status &amp; insights
                    </button>
                  )}
                  {(x.state === "Published" || x.state === "Recorded") && (
                    <form onSubmit={(e) => run("result", { ...values(e), id: x.id, revision: x.revision })}>
                      <label>
                        Outcome, evidence and next decision
                        <textarea name="result" required defaultValue={x.result} />
                      </label>
                      <button>Save outcome</button>
                    </form>
                  )}
                  <hr />
                </div>
              ))}
            </section>
          </div>
        ) : (
          <>
            <div className="ig-row">
              <div>
                <h4>
                  {b.name}
                  {b.paused ? " · Paused" : ""}
                </h4>
                <p>{b.audience}</p>
              </div>
              <div className="ig-buttons">
                <button
                  disabled={b.paused}
                  onClick={() => {
                    setBatch(false);
                    setEdit("new");
                  }}
                >
                  <Plus size={15} />
                  New post
                </button>
                {approved.length > 0 && (
                  <button
                    onClick={() => {
                      setEdit(null);
                      setBatch(!batch);
                    }}
                  >
                    Review batch ({approved.length})
                  </button>
                )}
              </div>
            </div>
            {batch ? (
              <div className="ig-batch">
                <h3>
                  Schedule {approved.length} posts for @{b.account?.profile}?
                </h3>
                <p>
                  Dubai time · AI disclosure enabled. This sends these videos to Postiz for automatic public
                  posting.
                </p>
                {approved.map((x) => (
                  <div key={x.id} className="ig-check">
                    <Player p={x} />
                    <div>
                      <strong>
                        {when(x.when)} · {x.hook}
                      </strong>
                      <p>{x.caption}</p>
                    </div>
                  </div>
                ))}
                <div className="ig-buttons">
                  <button onClick={() => setBatch(false)}>Back</button>
                  <button
                    className="ig-primary"
                    disabled={!mapped || b.paused || !!destination?.issue || !approved.length}
                    onClick={() =>
                      run("schedule", {
                        confirm: "schedule-approved",
                        items: approved.map((x) => ({ id: x.id, revision: x.revision })),
                      })
                    }
                  >
                    Schedule {approved.length} public posts
                  </button>
                </div>
              </div>
            ) : (
              <div className="ig-grid">
                <div className="ig-list">
                  {posts.map((x) => (
                    <button
                      key={x.id}
                      aria-pressed={!edit && x.id === p?.id}
                      onClick={() => {
                        setSelected(x.id);
                        setEdit(null);
                        setError("");
                      }}
                    >
                      <span>
                        <time>
                          {when(x.when)}
                          {Date.parse(x.when) <= Date.now() && !x.remote ? " · Past" : ""}
                        </time>
                        <Status p={x} />
                      </span>
                      <strong>{x.hook}</strong>
                    </button>
                  ))}
                </div>
                {edit ? (
                  <Editor
                    key={edit + b.id}
                    p={edit === "edit" ? p : undefined}
                    next={next}
                    b={b}
                    run={run}
                    done={() => setEdit(null)}
                  />
                ) : !p ? (
                  <section>
                    <h3>Prepare a week for {b.name}</h3>
                    <p>Use the brand brief to add a new post, or prepare starter plans for eligible apps.</p>
                    <button onClick={() => run("prepare")}>Prepare starter plans</button>
                  </section>
                ) : (
                  <div className="ig-detail">
                    <div>
                      <Player p={p} />
                      {p.media && (
                        <a
                          className="ig-download"
                          href={media(p)}
                          download={b.handle + "-" + dubai(p.when).slice(0, 10) + ".mp4"}
                        >
                          Download · {p.media.seconds}s ↗
                        </a>
                      )}
                    </div>
                    <div className="ig-story">
                      <div className="ig-row">
                        <Status p={p} />
                        <small>{when(p.when)} Dubai</small>
                      </div>
                      <h3>{p.hook}</h3>
                      <p className="ig-caption">{p.caption}</p>
                      <div className="ig-note">
                        {p.media?.kind ?? "No video attached"} ·{" "}
                        {mapped ? "@" + b.account?.profile : "Local only"}
                      </div>
                      <details>
                        <summary>Shot plan · {p.format}</summary>
                        <p>{p.shot}</p>
                        <p>Measure · {b.goal}</p>
                      </details>
                      {p.note && <p role="alert">{p.note}</p>}
                      {["Draft", "Approved", "Skipped", "Revise"].includes(p.state) ? (
                        <fieldset disabled={b.paused}>
                          <div className="ig-buttons">
                            {data.review?.some((x) => x.host === b.id) && p.state !== "Skipped" ? (
                              <button
                                className="ig-primary"
                                onClick={() => {
                                  setSelected(p.id);
                                  switchTab("Review");
                                }}
                              >
                                Review &amp; approve
                              </button>
                            ) : p.state === "Draft" ? (
                              data.review ? null : mapped ? (
                                <button
                                  className="ig-primary"
                                  disabled={!p.media || !!destination?.issue}
                                  onClick={() => run("approve")}
                                >
                                  <Check size={15} />
                                  Approve for batch
                                </button>
                              ) : (
                                <button onClick={() => switchTab("Accounts")}>
                                  <Link2 size={15} />
                                  Set up Postiz scheduling
                                </button>
                              )
                            ) : (
                              <button onClick={() => run("restore")}>
                                {p.state === "Approved" ? "Withdraw approval" : "Restore to drafts"}
                              </button>
                            )}
                            <button onClick={() => setEdit("edit")}>Edit</button>
                            {p.state !== "Revise" && <button onClick={() => run("revise")}>Revise</button>}
                            {p.state !== "Skipped" && <button onClick={() => run("skip")}>Skip</button>}
                          </div>
                          {p.state === "Draft" && p.media && (
                            <ReelHandoff key={p.id + ":" + p.revision} p={p} run={run} open={!mapped} />
                          )}
                          <details>
                            <summary>Make or replace video</summary>
                            <p>
                              Animate your opening and caption, or import a walkthrough or 3D clip. Landscape
                              footage is framed vertically. Replacing clears approval.
                            </p>
                            <div className="ig-buttons">
                              <button onClick={() => run("render")}>
                                <Film size={15} />
                                Silent
                              </button>
                              <button onClick={() => run("mesh")}>3D graphic</button>
                              <button onClick={() => run("narrate")}>
                                <Mic size={15} />
                                My voice
                              </button>
                            </div>
                            <label>
                              <Upload size={14} /> Landscape or 9:16 MP4 · 64 MB max
                              <input
                                aria-label="Import MP4"
                                type="file"
                                accept="video/mp4"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) void run("upload", {}, f);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                          </details>
                        </fieldset>
                      ) : (
                        <button onClick={() => switchTab("Results")}>
                          Check delivery <ArrowUpRight size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </fieldset>
      <div className="ig-row">
        <p>
          {data.maintenance
            ? "Daily preparation last ran " + when(data.maintenance) + " Dubai"
            : "Daily preparation has not run yet"}
          {data.maintenanceErrors ? " · " + data.maintenanceErrors + " preparation errors" : ""} · Publication
          requires explicit posting approval.
        </p>
        <details>
          <summary>{data.ungrouped.length} focused projects without a product link</summary>
          <p>{data.ungrouped.join(" · ")}</p>
        </details>
      </div>
    </section>
  );
}
