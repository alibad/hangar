"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarCheck, X } from "lucide-react";
import { SearchPicker } from "../ui/search-picker";
import type { Brand, ReviewProduct, Story, Week } from "@/lib/instagram/store";

export type WeekItem = { id: string; revision: number; hash: string; when: string };
const day = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dubai",
  weekday: "short",
  day: "numeric",
  month: "short",
});
const dubaiDate = (iso: string) => new Date(Date.parse(iso) + 4 * 3_600_000).toISOString().slice(0, 10);
const cut = (story: Story) =>
  "/api/products/instagram?" + new URLSearchParams({ video: story.id, v: story.media!.hash });

export default function ApproveWeek({
  brand,
  product,
  stories,
  week,
  nextCheck,
  busy,
  close,
  confirm,
}: {
  brand: Brand;
  product: ReviewProduct;
  stories: Story[];
  week: Week;
  nextCheck: string;
  busy: boolean;
  close: () => void;
  confirm: (items: WeekItem[]) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pickerOpen = useRef(false);
  const heading = useId();
  const [time, setTime] = useState("19:00");
  const [rows, setRows] = useState(() =>
    week.days.slice(0, week.ready.length).map((when, i) => ({ date: dubaiDate(when), id: week.ready[i] })),
  );
  const [error, setError] = useState("");
  const ready = week.ready.flatMap((id) => stories.find((s) => s.id === id && s.media) ?? []);
  const posts = rows.flatMap((row) => {
    const story = ready.find((s) => s.id === row.id);
    return story ? [{ ...row, story, when: row.date + "T" + time + ":00+04:00" }] : [];
  });
  useEffect(() => {
    const panel = dialog.current;
    const trigger = document.activeElement;
    panel?.showModal();
    return () => {
      panel?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  async function approve() {
    const first = Math.min(...posts.map((p) => Date.parse(p.when)));
    const soonest =
      product.delivery === "browser" ? Date.parse(nextCheck) + 3_600_000 : Date.now() + 660_000;
    if (!/^\d\d:\d\d$/.test(time) || first < soonest) {
      setError(
        product.delivery === "browser"
          ? "Choose a later time. The first post has to come at least an hour after the next check."
          : "Choose a time at least ten minutes from now.",
      );
      return;
    }
    await confirm(
      posts.map(({ story, when }) => ({
        id: story.id,
        revision: story.revision,
        hash: story.media!.hash,
        when: new Date(when).toISOString(),
      })),
    );
  }

  return (
    <dialog
      className="igr-dialog igr-week"
      ref={dialog}
      aria-labelledby={heading}
      onKeyDownCapture={(event) => {
        if (event.key === "Escape") pickerOpen.current = !!event.currentTarget.querySelector(".sp-popup");
      }}
      onCancel={(event) => {
        event.preventDefault();
        // Escape in an open Reel picker closes the picker, not the week.
        if (!busy && !pickerOpen.current) close();
        pickerOpen.current = false;
      }}
    >
      <div className="igr-stack">
        <div className="igr-spread">
          <h3 id={heading}>Approve a week of posts?</h3>
          <button type="button" disabled={busy} onClick={close} aria-label="Close weekly approval">
            <X size={16} />
          </button>
        </div>
        <div className="igr-spread">
          <strong>
            {brand.name} · @{product.handle}
          </strong>
          <label className="igr-week-time">
            Every day at (Dubai)
            <input
              type="time"
              required
              value={time}
              onChange={(event) => {
                setTime(event.target.value);
                setError("");
              }}
            />
          </label>
        </div>
        <ol className="igr-week-list">
          {posts.map(({ date, story }) => (
            <li key={date}>
              <video
                key={story.media!.hash}
                src={cut(story) + "#t=0.45"}
                controls
                playsInline
                preload="metadata"
                aria-label={story.hook}
              />
              <div className="igr-stack">
                <div className="igr-spread">
                  <strong>
                    {day.format(new Date(date + "T12:00:00+04:00"))} · {time}
                  </strong>
                  <button
                    type="button"
                    disabled={busy || posts.length === 1}
                    onClick={() => setRows(rows.filter((row) => row.date !== date))}
                    aria-label={"Leave out " + day.format(new Date(date + "T12:00:00+04:00"))}
                  >
                    <X size={14} />
                  </button>
                </div>
                <SearchPicker
                  label="Reel"
                  value={story.id}
                  disabled={busy}
                  portalContainer={dialog}
                  onChange={(id) =>
                    // Picking a Reel that is already in the week swaps the two days.
                    setRows(
                      rows.map((row) =>
                        row.date === date ? { ...row, id } : row.id === id ? { ...row, id: story.id } : row,
                      ),
                    )
                  }
                  options={ready.map((s) => ({
                    id: s.id,
                    label: s.hook,
                    image: brand.image,
                    detail:
                      (posts.find((x) => x.story.id === s.id && x.date !== date) ? "In this week · " : "") +
                      (s.series ? s.series.title + " " + s.series.episode : s.format) +
                      " · " +
                      s.media!.seconds.toFixed(0) +
                      "s",
                    keywords: s.caption,
                  }))}
                />
                <details>
                  <summary>Caption</summary>
                  <p className="igr-caption">{story.caption}</p>
                </details>
              </div>
            </li>
          ))}
        </ol>
        <p>
          This authorizes Hangar to publish these exact Reels and captions on @{product.handle}.
          {product.delivery === "browser"
            ? " Codex schedules them in Meta at its next check, " +
              day.format(new Date(nextCheck)) +
              " at 08:00. You can cancel here until then, and in Meta after that."
            : " You can cancel each one here until it goes out."}
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="ig-buttons">
          <button type="button" disabled={busy} onClick={close}>
            Go back
          </button>
          <button type="button" className="ig-primary" disabled={busy || !posts.length} onClick={() => void approve()}>
            <CalendarCheck size={15} /> Approve {posts.length} {posts.length === 1 ? "post" : "posts"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
