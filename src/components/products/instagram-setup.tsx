"use client";
import { useState, useRef, useEffect } from "react";
import {
  Copy,
  ArrowUpRight,
  Pause,
  Play,
  Check,
  Download,
  Search,
  RefreshCw,
  ChevronRight,
  ChevronLeft,
  Camera,
  CircleCheck,
  CirclePause,
  UserPlus,
  CircleHelp,
  Layers,
  Film,
  X,
} from "lucide-react";
import type { Studio } from "@/lib/instagram/store";
import { accountRows, metaObservation } from "@/lib/instagram/portfolio";
import "./instagram-setup.css";

const filters = [
  ["all", "All apps", Layers],
  ["missing", "No profile on file", UserPlus],
  ["verify", "Verify access", CircleHelp],
  ["ready", "Composer or API", CircleCheck],
  ["held", "On hold", CirclePause],
] as const;
type Filter = (typeof filters)[number][0];
type Row = ReturnType<typeof accountRows>[number];
function Avatar({ item }: { item: Row }) {
  const path = item.brand.image;
  return <span className="ia-avatar">{path ? <img src={path} alt="" /> : item.brand.name.slice(0, 2)}</span>;
}
function CopyLine({ label, value }: { label: string; value: string }) {
  const [note, set] = useState("");
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => set(""), 2200);
    return () => clearTimeout(timer);
  }, [note]);
  return (
    <div className="ia-copy">
      <div>
        <small>{label}</small>
        <div>{value}</div>
      </div>
      <button
        aria-label={"Copy " + label}
        title={"Copy " + label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            set("Copied");
          } catch {
            set("Select text");
          }
        }}
      >
        {note ? <span role="status">{note}</span> : <Copy size={15} />}
      </button>
    </div>
  );
}
type Props = {
  data: Studio;
  run: (action: string, args?: Record<string, unknown>) => Promise<boolean>;
  host: string;
  select: (id: string) => void;
  openStudio: (id: string, story: string) => void;
};
function Profile({
  item,
  data,
  run,
  openStudio,
  afterSave,
}: { item: Row; afterSave: () => void } & Pick<Props, "data" | "run" | "openStudio">) {
  const { brand: b, row, entry, handle, status, hold, clips } = item;
  const q = data.setup!;
  const [index, setIndex] = useState(0);
  const [username, setUsername] = useState("");
  const [confirmed, confirm] = useState(false);
  const clip = clips[index] ?? clips[0];
  // A picture the owner keeps, not the site's icon: only that one is ready to upload.
  const avatar = b.image?.startsWith("/api/products/instagram/marks/") ? b.image : undefined;
  const business = data.profiles?.businessId;
  const meta = `https://business.facebook.com/latest/settings/instagram_account${business ? `?business_id=${business}` : ""}`;
  const base = { host: b.id, profileRevision: b.revision, day: q.day, setupRevision: q.revision };
  const locked = !!hold || q.paused || !b.focused;
  const action = hold
    ? "Sharing on hold"
    : status === "ready"
      ? row?.delivery === "api"
        ? "API mapped"
        : "Meta composer mapped"
      : handle
        ? "Verify the Meta destination"
        : q.paused
          ? "Setup paused"
          : !b.focused
            ? "Outside Focus"
            : "Check the username on Instagram";
  const note = metaObservation(data.profiles, b.id, handle);
  const target = row?.destination || b.link;
  return (
    <section className="ia-detail" aria-label={b.name + " Instagram profile"}>
      <div className="ia-profile">
        <div className="ia-identity">
          <Avatar item={item} />
          <div>
            <h3>{b.name}</h3>
            <p>{handle ? "@" + handle : "@" + b.handle + " · suggested"}</p>
          </div>
          {avatar && (
            <a
              download={b.name + ".png"}
              href={avatar}
              className="ia-action"
              aria-label="Download profile image"
            >
              <Download size={15} />
              <span>Profile image</span>
            </a>
          )}
        </div>
        <div className="ia-stage" data-status={status}>
          <div>
            <strong>{action}</strong>
            <p>
              {hold ||
                (status === "ready"
                  ? "Review each Reel before sharing."
                  : handle
                    ? "Recorded locally. Check that Human Quest can select this profile in Meta."
                    : locked
                      ? "You can still review local material."
                      : "Check for an existing account first. Instagram confirms availability during signup.")}
            </p>
            {note && !hold?.includes(note) && <p>20 Dec 2026 · {note}</p>}
          </div>
          {handle ? (
            <a className="ia-action" href={meta} target="_blank" rel="noreferrer">
              View in Meta <ArrowUpRight size={15} />
            </a>
          ) : (
            !locked && (
              <a
                className="ia-action"
                href="https://www.instagram.com/accounts/emailsignup/"
                target="_blank"
                rel="noreferrer"
              >
                Open Instagram <ArrowUpRight size={15} />
              </a>
            )
          )}
        </div>
        {!handle && !locked && (
          <details className="ia-record">
            <summary>Already have an account? Save its username</summary>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (confirmed && (await run("setup-existing", { ...base, created: true, handle: username })))
                  afterSave();
              }}
            >
              <label>
                Instagram username
                <input
                  value={username}
                  placeholder={"@" + b.handle}
                  maxLength={31}
                  required
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    confirm(false);
                  }}
                />
              </label>
              <label className="ia-check">
                <input type="checkbox" checked={confirmed} onChange={(e) => confirm(e.target.checked)} />I
                control this profile for {b.name}.
              </label>
              <button className="ig-primary" disabled={!confirmed || !username.trim()}>
                Save locally
              </button>
              <p>This only records the name. It grants no access.</p>
            </form>
          </details>
        )}
        {entry && !row?.handle && (
          <details>
            <summary>Correct saved username</summary>
            <button
              onClick={async () => {
                if (await run("setup-correct", base)) {
                  setUsername("");
                  confirm(false);
                  afterSave();
                }
              }}
            >
              Remove local record for @{entry.handle}
            </button>
          </details>
        )}
        <div className="ia-kit">
          <CopyLine label={handle ? "Username" : "Suggested username"} value={handle || b.handle} />
          {b.bio && <CopyLine label="Bio" value={b.bio} />}
          {target && <CopyLine label="Website" value={target} />}
        </div>
      </div>
      <div className="ia-library">
        <div className="ia-heading">
          <strong>
            <Film size={16} /> {clips.length} {clips.length === 1 ? "Reel" : "Reels"}
          </strong>
          {clip && (
            <button onClick={() => openStudio(b.id, clip.id)}>
              Open in Studio <ChevronRight size={15} />
            </button>
          )}
        </div>
        {clip ? (
          <div className="ia-video">
            <video
              aria-label={b.name + " Reel preview"}
              key={clip.id}
              controls
              playsInline
              preload="metadata"
              src={"/api/products/instagram?video=" + clip.id + "&v=" + clip.media?.hash + "#t=0.35"}
            />
            <div>
              <div className="ia-counter">
                <button aria-label="Previous Reel" disabled={!index} onClick={() => setIndex(index - 1)}>
                  <ChevronLeft size={15} />
                </button>
                <span aria-live="polite">
                  {index + 1} / {clips.length}
                </span>
                <button
                  aria-label="Next Reel"
                  disabled={index + 1 >= clips.length}
                  onClick={() => setIndex(index + 1)}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
              <small>
                {clip.state} · {Math.round(clip.media!.seconds)}s
              </small>
              <h4>{clip.hook}</h4>
              <details>
                <summary>Read caption</summary>
                <p>{clip.caption}</p>
              </details>
            </div>
          </div>
        ) : (
          <p>No local video yet.</p>
        )}
      </div>
    </section>
  );
}
export default function InstagramSetup({ data, run, host, select, openStudio }: Props) {
  const q = data.setup;
  const [filter, setFilter] = useState<Filter>("all"),
    [search, setSearch] = useState(""),
    [more, setMore] = useState(false),
    [message, say] = useState("");
  const directory = useRef<HTMLDivElement>(null);
  const rows = accountRows(data);
  const apps = rows.filter((x) => more || x.brand.focused);
  const matches = apps.filter(
    (x) =>
      (filter === "all" || x.status === filter) &&
      [x.brand.name, x.brand.id, x.brand.link, x.brand.handle, x.handle]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase().replace(/^@/, "")),
  );
  const item = matches.find((x) => x.brand.id === host) ?? matches[0];
  useEffect(() => {
    const el = directory.current?.querySelector<HTMLElement>('[aria-current="true"]');
    if (el && directory.current)
      directory.current.scrollTop = el.offsetTop - directory.current.clientHeight / 3;
  }, [item?.brand.id, filter, search]);
  if (!q) return <p>Refresh Instagram to load account status.</p>;
  function choose(x: Row) {
    say("");
    select(x.brand.id);
  }
  function reset() {
    setSearch("");
    setFilter("all");
    say("");
  }
  return (
    <div className="ia">
      <div className="ia-heading">
        <div className="ia-title">
          <span>
            <Camera size={22} />
          </span>
          <div>
            <h3>Instagram accounts</h3>
            <p>
              {more ? "Full library" : "Focused apps"} · {apps.reduce((n, x) => n + x.clips.length, 0)} local
              videos · {apps.filter((x) => x.row?.delivery === "api").length} API destinations
            </p>
          </div>
        </div>
        <div className="ig-buttons">
          <button
            onClick={() => {
              reset();
              setMore(!more);
            }}
            aria-pressed={more}
          >
            {more ? "Focus only" : "Include other apps"}
          </button>
          <button
            onClick={() => run("setup-pause", { day: q.day, setupRevision: q.revision, paused: !q.paused })}
          >
            {q.paused ? <Play size={15} /> : <Pause size={15} />} {q.paused ? "Resume" : "Pause"} setup
          </button>
          <button aria-label="Refresh Instagram" onClick={() => run("read")}>
            <RefreshCw size={15} />
          </button>
        </div>
      </div>
      <div className="ia-filters" role="group" aria-label="Filter accounts">
        {filters.map(([id, label, Icon]) => (
          <button
            key={id}
            data-status={id}
            aria-pressed={filter === id}
            onClick={() => {
              reset();
              setFilter(id);
            }}
          >
            <Icon size={17} />
            <b>{apps.filter((x) => id === "all" || x.status === id).length}</b>
            <span>{label}</span>
          </button>
        ))}
      </div>
      {message && <p role="status">{message}</p>}
      <div className="ia-grid">
        <div className="ia-directory">
          <div className="ia-search">
            <Search size={16} />
            <input
              type="search"
              aria-label="Search Instagram apps"
              placeholder="Search apps or @handles"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setSearch("");
                if (e.key === "ArrowDown" || e.key === "Enter") {
                  e.preventDefault();
                  directory.current?.querySelector("button")?.focus();
                }
              }}
            />
          </div>
          <div
            ref={directory}
            className="ia-rows"
            role="group"
            aria-label="Apps"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                directory.current?.parentElement?.querySelector("input")?.focus();
                return;
              }
              if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
              e.preventDefault();
              const buttons = [...e.currentTarget.querySelectorAll("button")];
              const i = buttons.indexOf(e.target as HTMLButtonElement);
              buttons[
                e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? buttons.length - 1
                    : i + (e.key === "ArrowDown" ? 1 : -1)
              ]?.focus();
            }}
          >
            {matches.map((x) => (
              <button key={x.brand.id} aria-current={x === item} onClick={() => choose(x)}>
                <Avatar item={x} />
                <span>
                  <strong>{x.brand.name}</strong>
                  <small>
                    {x.handle
                      ? "@" + x.handle
                      : x.brand.link.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] || x.brand.id}
                  </small>
                </span>
                <span
                  className="ia-dot"
                  data-status={x.status}
                  role="img"
                  aria-label={filters.find((f) => f[0] === x.status)?.[1]}
                  title={filters.find((f) => f[0] === x.status)?.[1]}
                />
              </button>
            ))}
          </div>
          {!item && (
            <div className="ia-empty">
              <p>No matching apps.</p>
              <button onClick={reset}>Clear filters</button>
            </div>
          )}
        </div>
        {item && (
          <Profile
            key={item.brand.id}
            data={data}
            item={item}
            run={run}
            openStudio={openStudio}
            afterSave={() => {
              reset();
              select(item.brand.id);
              say(item.brand.name + " · Local record updated.");
            }}
          />
        )}
      </div>
    </div>
  );
}
