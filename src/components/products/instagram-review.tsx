"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowUpRight,
  CalendarCheck,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CirclePlay,
  Clock3,
  Download,
  Film,
  History,
  LockKeyhole,
  MessageSquare,
  Search,
  Send,
  X,
} from "lucide-react";
import { matchesPickerOption, PickerMark, SearchPicker } from "../ui/search-picker";
import type { Brand, ReviewProduct as Product, Release, Story, Studio } from "@/lib/instagram/store";
import ApproveWeek from "./instagram-week";
import "./instagram-review.css";

type Props = {
  data: Studio;
  busy: boolean;
  run: (op: string, args?: Record<string, unknown>) => Promise<boolean>;
  openStudio: (host: string, id: string) => void;
  onHost: (host: string) => void;
  initialHost?: string;
  initialId?: string;
};
type Decision = { mode: "now" } | { mode: "timed"; when: string };
type Reel = { product: Product; brand: Brand; story: Story; blocker: string };

const displayTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dubai",
  dateStyle: "medium",
  timeStyle: "short",
});
const dateLabel = (value: string) => displayTime.format(new Date(value)) + " Dubai";
const dubaiInput = (time: number) => new Date(time + 4 * 3_600_000).toISOString().slice(0, 16);
const releaseLabel: Record<Release["status"], string> = {
  ready: "Content approved",
  queued: "Queued",
  sending: "Sending",
  scheduled: "Scheduled",
  published: "Published",
  check: "Check receipt",
  blocked: "Blocked",
};
const filters = ["All", "To review", "Changes", "Approved", "Delivery", "Live", "Blocked"] as const;
type Filter = (typeof filters)[number];

function status(story: Story) {
  if (story.release) return releaseLabel[story.release.status];
  if (story.state === "Draft" && !story.media && story.format === "Editorial brief") return "Editorial brief";
  if (story.state === "Draft") return story.media ? "To review" : "Needs video";
  if (story.state === "Revise") return "Changes requested";
  if (story.state === "Recorded") return "Recorded";
  if (story.state === "Approved") return "Prior approval";
  if (story.state.startsWith("Check ")) return "Check receipt";
  return story.state;
}

function inFilter(reel: Reel, filter: Filter): boolean {
  const { story, blocker } = reel;
  const label = status(story);
  switch (filter) {
    case "All":
      return true;
    case "To review":
      return label === "To review" || label === "Editorial brief";
    case "Changes":
      return label === "Changes requested";
    case "Approved":
      return label === "Content approved" || label === "Prior approval";
    case "Delivery":
      return ["Queued", "Sending", "Scheduled"].includes(label);
    case "Live":
      return ["Published", "Recorded"].includes(label);
    case "Blocked":
      return (
        ["Blocked", "Check receipt", "Needs video", "Failed"].includes(label) ||
        (!!blocker && !inFilter(reel, "Live") && !inFilter(reel, "Delivery"))
      );
  }
}

function publishingBlock(product: Product, brand: Brand, issue?: string) {
  if (product.hold) return product.hold;
  if (issue) return issue;
  if (brand.paused) return "Publishing is paused for this app.";
  if (!product.handle) return "An owner-confirmed Instagram account is needed to publish.";
  if (product.handle !== brand.handle)
    return "The Instagram account has changed. Verify this profile before publishing.";
  if (product.delivery !== "api" && product.delivery !== "browser") {
    return product.ownerConfirmed
      ? "Owner confirmed · Meta publishing access pending."
      : "Instagram publishing access still needs verification.";
  }
  return "";
}

function option({ brand, story, product }: Reel) {
  return {
    id: story.id,
    label: brand.name,
    detail: status(story) + " · " + story.hook,
    image: brand.image,
    keywords: [
      story.series?.title,
      product.handle,
      product.host,
      product.destination,
      story.caption,
      story.media?.hash,
    ].join(" "),
  };
}

function Status({ story }: { story: Story }) {
  const label = status(story);
  return (
    <span className="igr-status" data-label={label}>
      {label}
    </span>
  );
}

function ConfirmPublication({
  reel,
  decision,
  nextCheck,
  busy,
  close,
  confirm,
}: {
  reel: Reel;
  decision: Decision;
  nextCheck: string;
  busy: boolean;
  close: () => void;
  confirm: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [opened] = useState(() => new Date().toISOString());
  const { story, product, brand } = reel;
  useEffect(() => {
    const panel = dialog.current;
    const trigger = document.activeElement;
    panel?.showModal();
    return () => {
      panel?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return (
    <dialog
      className="igr-dialog"
      ref={dialog}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="igr-stack">
        <div className="igr-spread">
          <h3 id={heading}>Approve public posting?</h3>
          <button type="button" disabled={busy} onClick={close} aria-label="Close confirmation">
            <X size={16} />
          </button>
        </div>
        <div>
          <strong>
            {brand.name} · @{product.handle}
          </strong>
          <p>
            {decision.mode === "timed"
              ? dateLabel(decision.when)
              : product.delivery === "browser"
                ? "At the next check · " + dateLabel(nextCheck)
                : "Within five minutes · requested " + dateLabel(opened)}
          </p>
        </div>
        <section className="igr-confirm-cut">
          <strong>{story.hook}</strong>
          <small>
            Cut {story.media?.hash.slice(0, 12)} · {story.media?.seconds.toFixed(1)} seconds
          </small>
          <p className="igr-caption">{story.caption}</p>
        </section>
        <p>
          This authorizes Hangar to publish this exact Reel and caption on Instagram.
          {product.delivery === "browser" &&
            " Codex opens Meta once a day at 08:00 Dubai, while the Mac is awake."}
        </p>
        <div className="ig-buttons">
          <button type="button" disabled={busy} onClick={close}>
            Go back
          </button>
          <button type="button" className="ig-primary" disabled={busy} onClick={() => void confirm()}>
            <Send size={15} />{" "}
            {decision.mode === "timed"
              ? "Approve scheduled post"
              : product.delivery === "browser"
                ? "Approve for the next check"
                : "Approve posting now"}
          </button>
        </div>
      </div>
    </dialog>
  );
}

function Decisions({
  reel,
  nextCheck,
  busy,
  submit,
  feedback,
  setFeedback,
}: {
  reel: Reel;
  nextCheck: string;
  busy: boolean;
  submit: Props["run"];
  feedback: string;
  setFeedback: (text: string) => void;
}) {
  const { story, product, blocker } = reel;
  const [decision, setDecision] = useState<Decision>();
  const [timed, setTimed] = useState(false);
  const [time, setTime] = useState("");
  const [timeError, setTimeError] = useState("");
  const [editing, setEditing] = useState(!!feedback);
  const { release } = story;
  const published = inFilter(reel, "Live");
  const ready = release?.status === "ready";
  const draft = story.state === "Draft" && !release;
  const canCancel =
    !reel.brand.paused &&
    story.state === "Approved" &&
    !!release &&
    ["ready", "queued", "blocked"].includes(release.status);
  const reviewable =
    !reel.brand.paused &&
    !story.approved &&
    !story.remote &&
    !story.url &&
    !!story.caption.trim() &&
    (draft || ready);
  const canPost = reviewable && !!story.media && !blocker;
  const canComment =
    !reel.brand.paused && !story.approved && (canCancel || draft || story.state === "Revise" || published);
  const releaseUrl = release?.url || story.url;
  const approval = { handle: product.handle, hash: story.media?.hash };

  function validTime(when: string) {
    const viaChrome = product.delivery === "browser";
    if (Date.parse(when) > (viaChrome ? Date.parse(nextCheck) + 3_600_000 : Date.now() + 120_000)) return true;
    setTimeError(
      viaChrome
        ? "Codex hands posts to Meta at its next check, " +
            dateLabel(nextCheck) +
            ". Choose a time at least an hour after that."
        : "Choose a Dubai time more than two minutes from now.",
    );
    return false;
  }

  return (
    <div className="igr-stack">
      {release && (
        <div className="igr-notice" role="status">
          {ready ? <LockKeyhole size={16} /> : <Clock3 size={16} />}
          <div>
            <strong>
              {releaseLabel[release.status]}
              {release.handle && !ready && " · @" + release.handle}
            </strong>
            {ready && <p>Private approval only. Publishing requires a separate decision.</p>}
            {release.when && <p>Requested for {dateLabel(release.when)}</p>}
            {release.status === "queued" && <p>Awaiting submission to Instagram.</p>}
            {release.status === "check" && <p>Verify the delivery receipt before any retry.</p>}
            {release.detail && <p>{release.detail}</p>}
          </div>
        </div>
      )}
      {published && releaseUrl && (
        <a href={releaseUrl} target="_blank" rel="noreferrer">
          View Reel <ArrowUpRight size={14} />
        </a>
      )}
      {blocker && !published && !inFilter(reel, "Delivery") && (
        <div className="igr-notice igr-warning">
          <CircleAlert size={16} />
          <div>
            <strong>Publishing on hold</strong>
            <p>{blocker}</p>
          </div>
        </div>
      )}
      {reviewable && story.media && (
        <div className="igr-stack igr-actions">
          {draft && (
            <div>
              <button
                type="button"
                className={canPost ? "" : "ig-primary"}
                onClick={() => void submit("review-approve", { ...approval, mode: "content" })}
              >
                <Check size={16} /> Approve content only
              </button>
              <p>Keep this cut and caption private.</p>
            </div>
          )}
          {canPost && (
            <>
              <div className="ig-buttons">
                <button type="button" className="ig-primary" onClick={() => setDecision({ mode: "now" })}>
                  <Send size={15} /> {product.delivery === "browser" ? "Post at next check…" : "Post now…"}
                </button>
                <button type="button" aria-expanded={timed} onClick={() => setTimed(!timed)}>
                  <CalendarClock size={16} /> Schedule…
                </button>
              </div>
              {timed && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const when = time + ":00+04:00";
                    if (validTime(when)) setDecision({ mode: "timed", when });
                  }}
                >
                  <label>
                    Dubai date and time (UTC+4)
                    <input
                      type="datetime-local"
                      required
                      step={60}
                      value={time}
                      min={dubaiInput(Date.now() + 180_000)}
                      onChange={(event) => {
                        setTime(event.target.value);
                        setTimeError("");
                      }}
                    />
                  </label>
                  {timeError && <p role="alert">{timeError}</p>}
                  <button>Review scheduled post</button>
                </form>
              )}
              {product.delivery === "browser" && (
                <p>
                  Codex opens Meta once a day. Next check · {dateLabel(nextCheck)}. Scheduled posts then go out
                  from Meta on time.
                </p>
              )}
            </>
          )}
        </div>
      )}
      {canCancel && (
        <button type="button" onClick={() => void submit("review-cancel")}>
          <X size={15} /> {ready ? "Withdraw content approval" : "Cancel posting approval"}
        </button>
      )}
      {canComment && (
        <div className="igr-stack igr-feedback">
          <div className="ig-buttons">
            <button type="button" aria-expanded={editing} onClick={() => setEditing(!editing)}>
              <MessageSquare size={15} /> {published ? "Add follow-up" : "Request changes"}
            </button>
            {story.state === "Revise" && (
              <button type="button" onClick={() => void submit("review-resolve")}>
                Resolve request
              </button>
            )}
          </div>
          {editing && (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                if (feedback.trim() && (await submit("review-feedback", { text: feedback.trim() }))) {
                  setFeedback("");
                  setEditing(false);
                }
              }}
            >
              <label>
                {published ? "Private follow-up" : "What should change?"}
                <textarea
                  rows={3}
                  required
                  maxLength={1000}
                  value={feedback}
                  placeholder={
                    published ? "Notes for the next cut" : "Mention the scene, wording or timestamp"
                  }
                  onChange={(event) => setFeedback(event.target.value)}
                />
              </label>
              {canCancel && <p>Requesting changes withdraws the current approval.</p>}
              <div className="ig-buttons">
                <button className="ig-primary" disabled={!feedback.trim()}>
                  {published ? "Save note" : "Save change request"}
                </button>
                <small>{feedback.length} / 1,000</small>
              </div>
            </form>
          )}
        </div>
      )}
      {!!story.feedback?.length && (
        <details className="igr-history" open={story.state === "Revise"}>
          <summary>
            <History size={15} /> Feedback ({story.feedback.length})
          </summary>
          {[...story.feedback].reverse().map((note, index) => (
            <div key={note.at + index}>
              <small>
                {dateLabel(note.at)} · Revision {note.revision}
              </small>
              <p className="igr-caption">{note.text}</p>
            </div>
          ))}
        </details>
      )}
      {canPost && decision && (
        <ConfirmPublication
          reel={reel}
          decision={decision}
          nextCheck={nextCheck}
          busy={busy}
          close={() => setDecision(undefined)}
          confirm={async () => {
            setDecision(undefined);
            if (decision.mode === "timed" && !validTime(decision.when)) return;
            await submit("review-approve", { ...approval, ...decision });
          }}
        />
      )}
    </div>
  );
}

// Original episodes predate volume metadata.
const storyVolume = (s: Story) => (s.series ? s.series.volume ?? 1 : 0);

export default function InstagramReview({ data, busy, run, openStudio, onHost, initialHost, initialId }: Props) {
  const [seriesMode, setSeriesMode] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(location.search).has("series"),
  );
  const enrolled = new Set(data.review?.map((p) => p.host));
  const stories = data.stories.filter((s) => s.series && enrolled.has(s.host));
  const volumes = [...new Set(stories.map(storyVolume))].sort((a, b) => a - b);
  const [requestedVolume, setVolume] = useState(() =>
    typeof window !== "undefined" ? Number(new URLSearchParams(location.search).get("volume")) : 1,
  );
  const volume = volumes.includes(requestedVolume) ? requestedVolume : volumes[0] ?? 1;
  const [selected, select] = useState(() => {
    if (!seriesMode && initialId) return initialId;
    if (seriesMode) {
      const part = Number(new URLSearchParams(location.search).get("series")) || 1;
      const host = initialHost || data.review?.[0]?.host;
      return data.stories.find((x) => x.host === host && storyVolume(x) === volume && x.series?.episode === part)?.id;
    }
    return data.review?.find((p) => p.host === initialHost)?.storyId;
  });
  const [continuous, setContinuous] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const seriesCount = new Set(
    stories.filter((x) => storyVolume(x) === volume).map((x) => x.host),
  ).size;
  const [filter, setFilter] = useState<Filter>("All");
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [failedVideo, setFailedVideo] = useState("");
  const [planning, setPlanning] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const reels: Reel[] = [];
  const additional: Reel[] = [];
  const missing: string[] = [];
  for (const product of data.review ?? []) {
    const brand = data.brands.find((b) => b.id === product.host);
    const drafts = data.stories.filter((s) => s.host === product.host);
    const story = drafts.find((s) => s.id === product.storyId);
    if (!brand || !story) {
      missing.push(brand?.name ?? product.host);
      continue;
    }
    const blocker = publishingBlock(product, brand, data.destinations[product.host]?.issue);
    if (seriesMode) {
      for (const part of drafts
        .filter((d) => storyVolume(d) === volume)
        .sort((a, b) => a.series!.episode - b.series!.episode))
        reels.push({ product, brand, story: part, blocker });
      continue;
    }
    reels.push({ product, brand, story, blocker });
    // Keep decisions on alternate cuts visible after a refresh.
    for (const draft of drafts) {
      if (draft.id !== story.id && (draft.release || draft.feedback?.length || draft.id === selected)) {
        additional.push({ product, brand, story: draft, blocker });
      }
    }
  }
  const searched = [...reels, ...additional].filter((r) => matchesPickerOption(option(r), query));
  const shown = searched.filter((r) => inFilter(r, filter));
  const current = shown.find((r) => r.story.id === selected) ?? shown[0];
  const currentId = current?.story.id;
  const selectedHost = current?.brand.id;
  useEffect(() => {
    if (selectedHost && selectedHost !== initialHost) onHost(selectedHost);
  }, [selectedHost, initialHost, onHost]);
  const apps = seriesMode
    ? shown.filter((r, i) => shown.findIndex((x) => x.brand.id === r.brand.id) === i)
    : shown;
  const playlist = current ? reels.filter((r) => r.brand.id === current.brand.id && r.story.series) : [];
  const partIndex = playlist.findIndex((x) => x.story.id === currentId);
  const episode = current?.story.series?.episode;
  useEffect(() => {
    if (!seriesMode || !episode || !selectedHost) return;
    const url = new URL(location.href);
    url.searchParams.set("product", selectedHost);
    url.searchParams.set("series", String(episode));
    url.searchParams.set("volume", String(volume));
    if (url.href !== location.href) history.replaceState(history.state, "", url);
  }, [seriesMode, episode, selectedHost, volume]);

  function showSeries(enabled: boolean, nextVolume = volume) {
    const host = current?.brand.id ?? initialHost;
    const target = enabled
      ? stories.find((p) => p.host === host && storyVolume(p) === nextVolume && p.series?.episode === 1)?.id
      : data.review?.find((t) => t.host === host)?.storyId;
    setVolume(nextVolume);
    setSeriesMode(enabled);
    reset(target);
    const url = new URL(location.href);
    if (host) url.searchParams.set("product", host);
    if (enabled) {
      url.searchParams.set("series", "1");
      url.searchParams.set("volume", String(nextVolume));
    } else {
      url.searchParams.set("review", "1");
      url.searchParams.delete("series");
      url.searchParams.delete("volume");
    }
    history.replaceState(history.state, "", url);
  }

  useEffect(() => {
    const panel = list.current;
    const item = panel?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!panel || !item) return;
    const bounds = item.getBoundingClientRect();
    const range = panel.getBoundingClientRect();
    if (bounds.top < range.top) panel.scrollTop += bounds.top - range.top;
    else if (bounds.bottom > range.bottom) panel.scrollTop += bounds.bottom - range.bottom;
  }, [currentId, query, filter]);

  function pick(id: string) {
    setContinuous(false);
    select(id);
    setNotice("");
    setFailedVideo("");
  }

  function reset(id?: string) {
    setFilter("All");
    setQuery("");
    pick(id ?? currentId ?? "");
  }

  if (!data.review?.length) return <p className="ig-note">No Reels have been selected for review yet.</p>;

  const currentIndex = shown.indexOf(current);
  const alternate =
    current && data.stories.filter((s) => s.host === current.brand.id && (s.media || s.id === currentId));
  const brief =
    current &&
    data.stories.find(
      (s) =>
        s.host === current.brand.id &&
        s.format === "Editorial brief" &&
        s.id !== currentId &&
        (s.state === "Draft" || s.state === "Revise"),
    );
  const video = current?.story.media;
  const nextCheck = data.nextCheck ?? new Date().toISOString();
  const week = current && !current.blocker ? data.weeks?.[current.brand.id] : undefined;
  const upcoming = current
    ? data.stories.filter(
        (s) =>
          s.host === current.brand.id &&
          !!s.release &&
          ["queued", "sending", "scheduled"].includes(s.release.status),
      ).length
    : 0;
  const media =
    video && "/api/products/instagram?" + new URLSearchParams({ video: currentId, v: video.hash });
  const submit: Props["run"] = async (operation, args) => {
    setNotice("");
    const ok = await run(operation, {
      host: current.brand.id,
      profileRevision: current.brand.revision,
      id: current.story.id,
      revision: current.story.revision,
      ...args,
    });
    if (ok) {
      const label =
        operation === "review-approve"
          ? args?.mode === "content"
            ? "Content approved privately."
            : "Posting approval saved. Follow progress under Delivery."
          : operation === "review-week"
            ? (args?.items as unknown[]).length + " posts approved. Follow progress under Delivery."
          : operation === "review-feedback"
            ? "Feedback saved."
            : operation === "review-cancel"
              ? "Approval withdrawn."
              : "Change request resolved.";
      setNotice(current.brand.name + " · " + label);
    }
    return ok;
  };

  return (
    <section className="igr" aria-label="Reels for review" aria-busy={busy}>
      {seriesCount > 0 && (
        <div className="igr-spread">
          <div className="ig-buttons">
            <button aria-pressed={!seriesMode} onClick={() => showSeries(false)}>
              Featured Reels
            </button>
            <button aria-pressed={seriesMode} onClick={() => showSeries(true)}>
              <Film size={15} />
              Five-part series
            </button>
          </div>
          {seriesMode && volumes.length > 1 && (
            <div className="igr-filters" role="group" aria-label="Story collection">
              {volumes.map((v) => (
                <button key={v} type="button" aria-pressed={v === volume} onClick={() => showSeries(true, v)}>
                  Series {v}
                </button>
              ))}
            </div>
          )}
          {seriesMode && (
            <small>
              {seriesCount} stories · {reels.length} episodes · Original music
            </small>
          )}
        </div>
      )}
      <div className="igr-toolbar">
        <div className="igr-search">
          <Search size={16} />
          <input
            type="search"
            placeholder="Search Reels, apps or @handles"
            aria-label="Search Reels, apps or handles"
            value={query}
            onChange={(event) => {
              setContinuous(false);
              setQuery(event.target.value);
              setNotice("");
            }}
          />
        </div>
        <div className="igr-filters" role="group" aria-label="Filter Reels">
          {filters.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={item === filter}
              onClick={() => {
                setContinuous(false);
                setFilter(item);
                setNotice("");
              }}
            >
              {item} <span>{searched.filter((r) => inFilter(r, item)).length}</span>
            </button>
          ))}
        </div>
      </div>
      {!!missing.length && (
        <p className="ig-note" role="alert">
          Selected cuts unavailable · {missing.join(", ")}
        </p>
      )}
      {notice && (
        <p className="igr-notice" role="status">
          <Check size={16} />
          {notice}
        </p>
      )}
      {!current ? (
        <div className="igr-empty">
          <Film size={24} />
          <strong>No Reels match these filters.</strong>
          <button type="button" onClick={() => reset()}>
            Show all Reels
          </button>
        </div>
      ) : (
        <div className="igr-layout">
          <div className="igr-list" ref={list} aria-label="Review queue">
            {apps.map((reel) => (
              <button
                key={reel.story.id}
                type="button"
                aria-current={seriesMode ? reel.brand.id === current.brand.id : reel.story.id === currentId}
                onClick={() => pick(reel.story.id)}
              >
                <PickerMark option={option(reel)} />
                <span className="igr-list-copy">
                  <strong>{reel.brand.name}</strong>
                  <span>{seriesMode ? reel.story.series?.title : reel.story.hook}</span>
                  {seriesMode ? (
                    <small>{shown.filter((r) => r.brand.id === reel.brand.id).length} episodes</small>
                  ) : (
                    <Status story={reel.story} />
                  )}
                </span>
              </button>
            ))}
          </div>
          <article className="igr-pane">
            <header className="igr-spread">
              <div className="igr-brand">
                <PickerMark option={option(current)} />
                <h4>{current.brand.name}</h4>
              </div>
              <div className="igr-jump">
                <SearchPicker
                  label="Reel"
                  value={currentId}
                  options={shown.map(option)}
                  onChange={pick}
                  disabled={busy}
                />
              </div>
              <div className="igr-progress">
                <button
                  type="button"
                  aria-label="Previous Reel"
                  disabled={currentIndex === 0}
                  onClick={() => pick(shown[currentIndex - 1].story.id)}
                >
                  <ChevronLeft size={17} />
                </button>
                <small>
                  {currentIndex + 1} / {shown.length}
                </small>
                <button
                  type="button"
                  aria-label="Next Reel"
                  disabled={currentIndex === shown.length - 1}
                  onClick={() => pick(shown[currentIndex + 1].story.id)}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </header>
            {week && week.ready.length > 0 && week.days.length > 0 && (
              <div className="igr-spread igr-week-bar">
                <div>
                  <strong>{upcoming ? upcoming + " approved and waiting" : "Nothing approved to post yet"}</strong>
                  <p>{week.ready.length} finished Reels ready to choose from</p>
                </div>
                <button type="button" className="ig-primary" onClick={() => setPlanning(true)}>
                  <CalendarCheck size={16} /> Approve a week…
                </button>
              </div>
            )}
            {planning && week && (
              <ApproveWeek
                key={current.brand.id}
                brand={current.brand}
                product={current.product}
                stories={data.stories}
                week={week}
                nextCheck={nextCheck}
                busy={busy}
                close={() => setPlanning(false)}
                confirm={async (items) => {
                  setPlanning(false);
                  await submit("review-week", { handle: current.product.handle, items });
                }}
              />
            )}
            {seriesMode && current.story.series && (
              <section className="igr-series">
                <div className="igr-spread">
                  <h4>{current.story.series.title}</h4>
                  <button
                    disabled={busy || !current.story.media}
                    type="button"
                    aria-pressed={continuous}
                    onClick={() => {
                      if (continuous) {
                        setContinuous(false);
                        player.current?.pause();
                        return;
                      }
                      setContinuous(true);
                      player.current?.play().catch(() => setContinuous(false));
                    }}
                  >
                    <CirclePlay size={16} />
                    {continuous ? "Pause series" : "Play from here"}
                  </button>
                </div>
                <div className="igr-episodes" aria-label="Episodes">
                  {playlist.map(({ story: s }) => (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => reset(s.id)}
                      aria-pressed={currentId === s.id}
                      aria-label={"Episode " + s.series?.episode + " — " + s.hook}
                    >
                      <small>
                        {s.series?.episode} · {status(s)}
                      </small>
                      <span>{s.hook}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            <div className="igr-content">
              <div className="igr-stack igr-media">
                {media && video && failedVideo !== media ? (
                  <video
                    key={media}
                    ref={player}
                    autoPlay={continuous && seriesMode}
                    onEnded={() => {
                      if (!continuous || !seriesMode || busy || !playlist[partIndex + 1]?.story.media) {
                        setContinuous(false);
                        return;
                      }
                      setFilter("All");
                      setQuery("");
                      setNotice("");
                      select(playlist[partIndex + 1].story.id);
                    }}
                    controls
                    playsInline
                    preload="metadata"
                    src={media + (seriesMode ? "" : "#t=0.45")}
                    aria-label={current.story.hook}
                    onError={() => {
                      setContinuous(false);
                      setFailedVideo(media);
                    }}
                  />
                ) : (
                  <div className="igr-empty">
                    <CirclePlay size={26} />
                    {media ? "Couldn’t load this video." : "This cut needs a video."}
                    {media && (
                      <button type="button" onClick={() => setFailedVideo("")}>
                        Retry
                      </button>
                    )}
                  </div>
                )}
                {video && media && (
                  <div className="igr-spread">
                    <small title={video.hash}>
                      {video.seconds.toFixed(1)}s · {video.hash.slice(0, 10)}
                    </small>
                    <a href={media} download={current.brand.name + "-" + video.hash.slice(0, 10) + ".mp4"}>
                      <Download size={14} /> MP4
                    </a>
                  </div>
                )}
                {!seriesMode && brief && (
                  <button type="button" onClick={() => reset(brief.id)}>
                    Next brief <ChevronRight size={14} />
                  </button>
                )}
                {!seriesMode && alternate.length > 1 && (
                  <SearchPicker
                    label="Cuts for this app"
                    value={currentId}
                    disabled={busy}
                    onChange={reset}
                    options={alternate.map((s) => ({
                      id: s.id,
                      label: s.hook,
                      image: current.brand.image,
                      detail:
                        (s.id === current.product.storyId ? "Featured · " : "") +
                        status(s) +
                        (s.media ? " · " + s.media.seconds.toFixed(1) + "s" : ""),
                      keywords: s.media?.hash + " " + s.caption,
                    }))}
                  />
                )}
                <button type="button" onClick={() => openStudio(current.brand.id, currentId)}>
                  Open in Studio <ArrowUpRight size={14} />
                </button>
              </div>
              <div className="igr-stack igr-copy" onFocusCapture={() => setContinuous(false)}>
                <div className="igr-spread">
                  <Status story={current.story} />
                  {current.product.handle ? (
                    <a
                      href={"https://www.instagram.com/" + current.product.handle + "/"}
                      target="_blank"
                      rel="noreferrer"
                    >
                      @{current.product.handle} <ArrowUpRight size={14} />
                    </a>
                  ) : (
                    <small>Account needed</small>
                  )}
                </div>
                {seriesMode && current.story.series && (
                  <small>
                    Episode {current.story.series.episode} of {current.story.series.size} · Illustrated short
                  </small>
                )}
                <h3>{current.story.hook}</h3>
                <p className="igr-caption">{current.story.caption}</p>
                {current.story.format === "Editorial brief" && current.story.shot && (
                  <section className="ig-note">
                    <strong>Shot plan</strong>
                    <p>{current.story.shot}</p>
                  </section>
                )}
                {current.product.destination && (
                  <a href={current.product.destination} target="_blank" rel="noreferrer" className="igr-link">
                    {current.product.destination.replace(/^https?:\/\/(www\.)?/, "")}{" "}
                    <ArrowUpRight size={14} />
                  </a>
                )}
                <Decisions
                  key={[
                    currentId,
                    current.story.revision,
                    current.brand.revision,
                    video?.hash,
                    current.product.handle,
                    current.product.delivery,
                    current.product.composer,
                    current.blocker,
                  ].join(":")}
                  reel={current}
                  nextCheck={nextCheck}
                  busy={busy}
                  submit={submit}
                  feedback={notes[currentId] ?? ""}
                  setFeedback={(value) => setNotes((old) => ({ ...old, [currentId]: value }))}
                />
              </div>
            </div>
          </article>
        </div>
      )}
    </section>
  );
}
