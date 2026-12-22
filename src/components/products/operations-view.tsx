"use client";

import { ArrowUpRight, ChevronLeft, ChevronRight, Clipboard, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { LearnerFeedback } from "@/lib/portfolio-data-shared";
import type { ProductAccount, ProductOperations } from "@/lib/product-operations-shared";
import type { DistributionRead } from "@/lib/product-distribution-shared";

const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "Asia/Qatar" });
const detailDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Qatar" });
const time = (value: string | null, detail = false) => value ? (detail ? detailDate : date).format(new Date(value)) : "Unavailable";
const pageSize = 20;
const nameOf = (account: ProductAccount) => account.displayName ?? account.maskedEmail ?? "Unnamed account";
const onboardingText = (value: boolean) => value ? "Complete" : "Incomplete";

function AccountAvatar({ account, host }: { account: ProductAccount; host: string }) {
  const [unavailable, setUnavailable] = useState(false);
  const initials = account.displayName?.split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join("")
    || Array.from(account.maskedEmail ?? "U")[0];
  return <span className="op-avatar" aria-hidden="true">
    {account.avatar && !unavailable
      // eslint-disable-next-line @next/next/no-img-element -- private, size-bounded same-origin image endpoint
      ? <img src={`/api/products/operations?host=${encodeURIComponent(host)}&avatar=${encodeURIComponent(account.id)}`}
        alt="" loading="lazy" decoding="async" onError={() => setUnavailable(true)} />
      : initials.toLocaleUpperCase()}
  </span>;
}

function AccountProfile({ account, host, admin, feedbackAdmin, onClose }: {
  account: ProductAccount; host: string; admin: string; feedbackAdmin?: string; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => {
    const panel = dialog.current;
    const trigger = document.activeElement;
    panel?.showModal();
    return () => {
      panel?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return <dialog ref={dialog} className="op-profile" aria-labelledby={title} onCancel={event => {
    event.preventDefault();
    onClose();
  }}>
    <header>
      <AccountAvatar account={account} host={host} />
      <div><h3 id={title}>{nameOf(account)}</h3>{account.displayName && account.maskedEmail && <p>{account.maskedEmail}</p>}</div>
      <button type="button" autoFocus aria-label="Close user profile" onClick={onClose}><X size={20} /></button>
    </header>
    <dl className="op-facts">
      <div><dt>Joined</dt><dd>{time(account.joined, true)}</dd></div>
      <div><dt>Last sign-in</dt><dd>{time(account.lastSignIn, true)}</dd></div>
      {account.onboarding !== null && <div><dt>Onboarding</dt><dd>{onboardingText(account.onboarding)}</dd></div>}
      {account.learning && <>
        <div><dt>Lessons completed</dt><dd>{account.learning.lessons ?? "Unavailable"}</dd></div>
        <div><dt>Quizzes taken</dt><dd>{account.learning.quizzes ?? "Unavailable"}</dd></div>
      </>}
      <div><dt>Account ID</dt><dd className="op-account-id">{account.id}</dd></div>
    </dl>
    {account.recentSignals && <section className="op-profile-section">
      <h4>Recent product milestones</h4>
      {account.recentSignals.length > 0 ? <ul>{account.recentSignals.map(({ label, at }, index) =>
        <li key={`${at}-${index}`}><span>{label}</span><time dateTime={at}>{time(at, true)}</time></li>)}</ul>
        : <p>No mapped signup, learning or feedback milestones in the last 28 days.</p>}
    </section>}
    {account.feedback && <section className="op-profile-section">
      <h4>Product feedback</h4>
      {account.feedback.reports > 0
        ? <p>{account.feedback.reports} submitted · {account.feedback.open} open · Latest {time(account.feedback.latest)}</p>
        : <p>No account-linked reports in the product feedback inbox.</p>}
      <p>Check the original report or conversation for the scope of any follow-up the user requested.</p>
      {feedbackAdmin && <a href={feedbackAdmin} target="_blank" rel="noreferrer">Open product feedback inbox <ArrowUpRight size={14} /></a>}
    </section>}
    <footer>
      <a href={`${admin}/${encodeURIComponent(account.id)}`} target="_blank" rel="noreferrer">Open full product admin record <ArrowUpRight size={14} /></a>
    </footer>
  </dialog>;
}

type AccountFilter = "all" | "active" | "feedback";

export function ProductUsers({ host, admin, feedbackAdmin, data, loading, error, retry }: {
  host: string; admin?: string; feedbackAdmin?: string; data?: ProductOperations; loading: boolean; error?: string; retry: () => void;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<AccountFilter>(() => {
    const requested = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("accountFilter");
    return feedbackAdmin && requested === "feedback" ? "feedback" : "all";
  });
  const [selected, setSelected] = useState<string | null>(null);
  const accounts = data?.users?.items ?? [];
  const profile = accounts.find(account => account.id === selected);
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const activeSince = data?.from ?? "";
  const active = (account: ProductAccount) => Boolean(account.lastSignIn && account.lastSignIn >= activeSince && account.lastSignIn <= (data?.checkedAt ?? ""));
  const hasFeedback = (account: ProductAccount) => (account.feedback?.reports ?? 0) > 0;
  const filters = [
    { value: "all", label: "All accounts", count: accounts.length },
    { value: "active", label: "Signed in · 28 days", count: accounts.filter(active).length },
    ...(feedbackAdmin && !data?.errors.feedback ? [{ value: "feedback", label: "Reported feedback", count: accounts.filter(hasFeedback).length } as const] : []),
  ] as const;
  const effectiveFilter = filter === "feedback" && data?.errors.feedback ? "all" : filter;
  const filtered = accounts.filter(account => {
    if (effectiveFilter === "active" && !active(account)) return false;
    if (effectiveFilter === "feedback" && !hasFeedback(account)) return false;
    const searchable = `${account.displayName ?? ""} ${account.maskedEmail ?? ""} ${account.id}`.toLowerCase();
    return terms.every(term => searchable.includes(term));
  });
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / pageSize) - 1));
  const first = currentPage * pageSize;
  const visible = filtered.slice(first, first + pageSize);

  return <section className="pr-distribution-panel op-panel" aria-label="Product users">
    <header className="op-header"><div><h4>Users</h4><p>Open an account to see its profile, activity and available feedback context.</p></div>
      {admin && <a href={admin} target="_blank" rel="noreferrer">Open product admin <ArrowUpRight size={14} /></a>}</header>
    {!admin ? <p>This product’s account source is awaiting a connection.</p>
      : loading ? <p role="status">Reading account records…</p>
      : error || data?.errors.users ? <p role="alert">{error ?? data?.errors.users} <button type="button" className="pr-more" onClick={retry}>Retry</button></p>
      : data?.users && <>
        <div className="op-user-tools">
          <div className="op-filters" role="group" aria-label="Account filters">
            {filters.map(({ value, label, count }) => <button key={value} type="button" aria-pressed={effectiveFilter === value} onClick={() => {
              setFilter(value); setPage(0);
            }}>{label} <small>{count}</small></button>)}
          </div>
          <label className="op-search"><Search size={16} /><input type="search" value={query}
            onChange={event => { setQuery(event.target.value); setPage(0); }} aria-label="Search accounts" placeholder="Search name, masked email or ID" /></label>
        </div>
        <p>{accounts.length.toLocaleString()} account records {data.users.limited ? "in the most recent batch" : "with a recorded join date"} · Read {time(data.checkedAt)}</p>
        {data.errors.events && <p>Recent milestones are unavailable. Sign-in times are from the account source.</p>}
        {data.errors.feedback && <p>Linked product feedback is unavailable. <button type="button" className="pr-more" onClick={retry}>Retry</button></p>}
        <div className="op-table-wrap"><table className="op-table op-users-table">
          <thead><tr><th>Account</th><th>Joined</th><th>Last sign-in</th><th>Product context</th></tr></thead>
          <tbody>{visible.map(account => <tr key={account.id}>
            <td><button className="op-account-row" type="button" onClick={() => setSelected(account.id)}>
              <AccountAvatar account={account} host={host} />
              <span><strong>{nameOf(account)}</strong><small>{account.displayName && account.maskedEmail || `Account · ${account.id.slice(-8)}`}</small></span>
              <ChevronRight size={15} />
            </button></td>
            <td>{time(account.joined)}</td><td>{time(account.lastSignIn)}</td>
            <td>{hasFeedback(account) && account.feedback ? <>{account.feedback.reports} feedback {account.feedback.reports === 1 ? "report" : "reports"}<small>{account.feedback.open} open</small></>
              : account.learning?.lessons !== null && account.learning ? `${account.learning.lessons} lessons completed`
              : account.onboarding !== null ? `Onboarding · ${onboardingText(account.onboarding)}`
              : account.recentSignals?.[0]?.label ?? "Unavailable"}</td>
          </tr>)}</tbody>
        </table></div>
        {!visible.length && <p>No account records match your search.</p>}
        {filtered.length > pageSize && <div className="op-pages">
          <p aria-live="polite">{first + 1}–{first + visible.length} of {filtered.length.toLocaleString()}</p>
          <button type="button" className="pr-more" onClick={() => setPage(currentPage - 1)} disabled={!currentPage}><ChevronLeft size={15} /> Previous</button>
          <button type="button" className="pr-more" onClick={() => setPage(currentPage + 1)} disabled={first + visible.length >= filtered.length}>Next <ChevronRight size={15} /></button>
        </div>}
        {profile && <AccountProfile key={profile.id} account={profile} host={host} admin={admin} feedbackAdmin={feedbackAdmin} onClose={() => setSelected(null)} />}
      </>}
  </section>;
}

export function LearnerFeedbackView({ feedback }: { feedback: LearnerFeedback }) {
  const [copyStatus, setCopyStatus] = useState("");
  return <section className="rw rw-overview" aria-label={feedback.title}>
    <header className="rw-heading"><div>
      <h4>{feedback.title}</h4>
      <p>{feedback.intro}</p>
    </div></header>
    <div className="iq-sources">
      <article className="rw-source-detail"><h4>{feedback.review}</h4>
        <p>{feedback.reviewNote}</p>
        <a href={feedback.reviewUrl}>{feedback.reviewLabel} <ArrowUpRight size={13} /></a>
      </article>
      <article className="rw-preview">
        <strong>Email to an opted-in learner · draft</strong><div className="rw-preview-copy">{feedback.email}</div>
        <div><button type="button" onClick={() => void navigator.clipboard.writeText(feedback.email).then(() => setCopyStatus("Copied."))
          .catch(() => setCopyStatus("Select and copy the draft text."))}><Clipboard size={14} />Copy draft</button></div>
        <small aria-live="polite">{copyStatus}</small>
      </article>
    </div>
  </section>;
}

export function ProductEvents({ admin, data, summary, loading, error, retry }: {
  admin?: string; data?: ProductOperations; summary?: DistributionRead; loading: boolean; error?: string; retry: () => void;
}) {
  const events = data?.events;
  return <section className="pr-distribution-panel op-panel" aria-label="Product events">
    <header className="op-header"><div><h4>App events</h4><p>Events recorded by the app over the last 28 days.</p></div>
      {admin && <a href={admin} target="_blank" rel="noreferrer">Source admin <ArrowUpRight size={14} /></a>}</header>
    {loading ? <p role="status">Reading app events…</p>
      : error || data?.errors.events ? <p role="alert">{error ?? data?.errors.events} <button type="button" className="pr-more" onClick={retry}>Retry</button></p>
      : events ? <>
        <p>{events.total.toLocaleString()} admin events {events.limited ? "in the most recent batch" : ""} · {time(data.from)}–{time(data.checkedAt)} · Firestore admin event stream</p>
        <div className="op-table-wrap"><table className="op-table">
          <thead><tr><th>Event</th><th>Occurrences</th><th>Accounts</th><th>Last seen</th></tr></thead>
          <tbody>{events.items.map(event => <tr key={event.key}>
            <td><strong>{event.label}</strong><small>{event.description}</small></td><td>{event.count}</td><td>{event.accounts}</td><td>{event.latest ? time(event.latest) : "None recorded"}</td>
          </tr>)}
            {events.other > 0 && <tr><td>Other admin events<small>Event definitions still to be mapped.</small></td><td>{events.other}</td><td>—</td><td>—</td></tr>}
          </tbody>
        </table></div>
      </> : summary?.metrics ? <p>{summary.metrics.started} accounts recorded a start · {summary.metrics.completed} recorded a completion · {summary.metrics.repeat} completed on more than one day. Source account detail and event definitions are not connected here.</p>
      : <p>{summary?.message ?? "This product’s event source is not connected in Hangar."}</p>}
  </section>;
}
