"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { PostImage } from "@/components/media";
import type { MediaItem } from "@/lib/media/types";
import { formatDay, formatWhen, hostOf } from "@/components/format";
import { sendJson, useJson } from "@/components/use-json";
import { PLAN_SLOTS, SLOT_LABEL, slotKey, slotOf, type PlanSlot } from "@/lib/outreach/slots";
import type { NewsBrief, NewsItem, PostStatus, QueuePost } from "@/lib/outreach/types";

interface Checked extends QueuePost {
  checks: { blocking: string[]; warnings: string[]; ok: boolean };
  finalText: string;
}

interface HomeData {
  candidateName: string;
  alias: string | null;
  factCount: number;
  assistantReady: boolean;
  visionReady: boolean;
  media: MediaItem[];
  publicMedia: boolean;
  posting: { mode: "draft" | "schedule"; channelSet: boolean; morningTime: string; eveningTime: string };
  brief: NewsBrief | null;
  news: NewsItem[];
  days: string[];
  posts: Checked[];
}

const TABS: { status: PostStatus; label: string }[] = [
  { status: "pending", label: "To review" },
  { status: "approved", label: "Approved" },
  { status: "sent", label: "In Buffer" },
  { status: "rejected", label: "Rejected" },
];

const STATUS_STYLE: Record<PostStatus, string> = {
  pending: "bg-amber-50 text-amber-800 ring-amber-200",
  approved: "bg-sky-50 text-sky-800 ring-sky-200",
  sent: "bg-brand-50 text-brand-700 ring-brand-100",
  rejected: "bg-stone-100 text-stone-500 ring-stone-200",
};
const STATUS_LABEL: Record<PostStatus, string> = { pending: "To review", approved: "Approved", sent: "In Buffer", rejected: "Rejected" };

export function HomeScreen() {
  const { data, error, loading, reload } = useJson<HomeData>("/api/home");
  const [tab, setTab] = useState<PostStatus>("pending");
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [planning, setPlanning] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);

  const say = (kind: "ok" | "error", text: string) => setNotice({ kind, text });
  async function run<T>(fn: () => Promise<T>, ok?: string) {
    try {
      const result = await fn();
      if (ok) say("ok", ok);
      await reload();
      return result;
    } catch (err) {
      say("error", err instanceof Error ? err.message : "Something went wrong");
      return null;
    }
  }

  const bySlot = useMemo(() => {
    const map = new Map<string, Checked>();
    for (const post of data?.posts ?? []) {
      if (post.origin !== "plan" || !post.plannedFor || post.status === "rejected") continue;
      const key = slotKey(post.plannedFor, slotOf(post));
      if (!map.has(key)) map.set(key, post);
    }
    return map;
  }, [data]);

  if (loading && !data) return <p className="text-sm text-stone-500">Loading…</p>;
  if (!data) return <p className="text-sm text-red-700">{error || "Could not load."}</p>;

  const ready = Boolean(data.candidateName);
  const openSlots = data.days.flatMap((day) => PLAN_SLOTS.filter((slot) => !bySlot.has(slotKey(day, slot)))).length;
  const counts = Object.fromEntries(TABS.map((t) => [t.status, data.posts.filter((p) => p.status === t.status).length])) as Record<PostStatus, number>;
  const shown = data.posts
    .filter((post) => post.status === tab)
    .sort((a, b) => (a.plannedFor ?? "9999").localeCompare(b.plannedFor ?? "9999") || slotOf(a).localeCompare(slotOf(b)) || b.createdAt.localeCompare(a.createdAt));
  const draftedFrom = new Map(data.posts.filter((p) => p.newsItemId && p.status !== "rejected").map((p) => [p.newsItemId!, p]));

  async function planWeek() {
    setPlanning(true);
    const result = await run(() => sendJson<{ added: number }>("/api/plan", "POST"));
    setPlanning(false);
    if (result) {
      setTab("pending");
      say("ok", `${result.added} post${result.added === 1 ? "" : "s"} proposed for the week. Review them below.`);
    }
  }

  function openPost(post: Checked) {
    setTab(post.status);
    setFocus(post.id);
    window.setTimeout(() => document.getElementById(`post-${post.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-stone-900">{data.candidateName || "Campaign console"}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-500">
            <span>Official Facebook Page via Buffer</span>
            <span className="size-1 rounded-full bg-stone-300" />
            <span>{data.posting.mode === "schedule" ? `Scheduled twice a day, at ${data.posting.morningTime} and ${data.posting.eveningTime} EAT` : "Sent to Buffer as drafts"}</span>
            {!data.posting.channelSet ? (
              <Link href="/settings" className="font-medium text-amber-700 hover:underline">
                Buffer channel not set
              </Link>
            ) : null}
          </p>
        </div>
        <button type="button" className="btn" onClick={planWeek} disabled={!ready || planning || !openSlots}>
          {planning ? "Planning the week…" : openSlots === 14 ? "Plan the week" : openSlots ? `Fill ${openSlots} open slot${openSlots === 1 ? "" : "s"}` : "Week is planned"}
        </button>
      </div>

      {!ready ? (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50/60">
          <p className="text-sm text-amber-900">Import the candidate research first. Every post is written from those facts and the news feed.</p>
          <Link href="/settings" className="btn-ghost">
            Open Settings
          </Link>
        </div>
      ) : !data.assistantReady ? (
        <div className="card border-amber-200 bg-amber-50/60 text-sm text-amber-900">Assistant is unavailable right now, try again shortly.</div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm ring-1 ${notice.kind === "ok" ? "bg-brand-50 text-brand-900 ring-brand-100" : "bg-red-50 text-red-800 ring-red-200"}`}
        >
          <span>{notice.text}</span>
          <button type="button" className="text-xs font-semibold opacity-70 hover:opacity-100" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      <section aria-label="Week plan" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {data.days.map((day) => (
          <div key={day} className="flex flex-col gap-1.5">
            <span className="px-0.5 text-xs font-semibold uppercase tracking-wide text-stone-500">{formatDay(day)}</span>
            {PLAN_SLOTS.map((slot) => {
              const post = bySlot.get(slotKey(day, slot));
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => (post ? openPost(post) : undefined)}
                  className={`flex min-h-[5.5rem] flex-col rounded-xl border bg-white p-2.5 text-left transition ${post ? "border-stone-200 hover:border-brand-500 hover:shadow-sm" : "cursor-default border-dashed border-stone-200"}`}
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-stone-400">{SLOT_LABEL[slot]}</span>
                  {post ? (
                    <>
                      <span className="mt-1 line-clamp-2 text-sm font-medium leading-snug text-stone-800">{post.title}</span>
                      {post.mediaId ? <span className="mt-1 text-[11px] font-medium text-stone-400">With image</span> : null}
                      <span className={`mt-auto inline-flex w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${STATUS_STYLE[post.status]}`}>{STATUS_LABEL[post.status]}</span>
                    </>
                  ) : (
                    <span className="mt-1 text-sm text-stone-400">Open</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <NewsColumn data={data} ready={ready} draftedFrom={draftedFrom} run={run} onOpen={openPost} onDrafted={() => setTab("pending")} />

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-stone-900">Approval queue</h2>
            <div className="flex rounded-lg bg-stone-100 p-0.5 text-sm">
              {TABS.map((t) => (
                <button
                  key={t.status}
                  type="button"
                  onClick={() => setTab(t.status)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${tab === t.status ? "bg-white text-stone-900 shadow-sm" : "text-stone-500 hover:text-stone-800"}`}
                >
                  {t.label}
                  {counts[t.status] ? <span className="ml-1 text-xs text-stone-400">{counts[t.status]}</span> : null}
                </button>
              ))}
            </div>
          </div>
          {shown.length ? (
            shown.map((post) => <PostCard key={post.id} post={post} days={data.days} highlight={focus === post.id} run={run} data={data} />)
          ) : (
            <div className="card text-center text-sm text-stone-500">
              {tab === "pending" ? "Nothing to review. Plan the week or draft a post from the news." : "Nothing here yet."}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

type Run = <T>(fn: () => Promise<T>, ok?: string) => Promise<T | null>;

function NewsColumn({
  data,
  ready,
  draftedFrom,
  run,
  onOpen,
  onDrafted,
}: {
  data: HomeData;
  ready: boolean;
  draftedFrom: Map<string, Checked>;
  run: Run;
  onOpen: (post: Checked) => void;
  onDrafted: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ url: "", title: "", source: "", summary: "" });

  async function draft(item: NewsItem) {
    setBusy(item.id);
    const result = await run(() => sendJson(`/api/news/${item.id}/draft`, "POST", {}), "Draft added to the queue for review.");
    setBusy(null);
    if (result) onDrafted();
  }

  async function add() {
    const ok = await run(() => sendJson("/api/news", "POST", form), "Article added to the feed.");
    if (ok) {
      setForm({ url: "", title: "", source: "", summary: "" });
      setAdding(false);
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-stone-900">News</h2>
        <button type="button" className="text-sm font-medium text-brand-700 hover:underline" onClick={() => setAdding((v) => !v)}>
          {adding ? "Close" : "Add article"}
        </button>
      </div>

      {adding ? (
        <div className="card space-y-2">
          <input className="input" placeholder="https://… article link" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
          <input className="input" placeholder="Headline" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input className="input" placeholder="Publisher (optional)" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} />
          <textarea className="input min-h-20" placeholder="Short summary in your words (optional)" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
          <button type="button" className="btn" onClick={add} disabled={!form.url || !form.title}>
            Add to feed
          </button>
        </div>
      ) : null}

      {data.brief ? (
        <details className="card group">
          <summary className="cursor-pointer list-none text-sm font-semibold text-stone-800">
            Daily brief · {formatDay(data.brief.date, "long")}
            <span className="ml-2 text-xs font-normal text-stone-400 group-open:hidden">Show</span>
          </summary>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-stone-600">{data.brief.text}</p>
        </details>
      ) : null}

      {data.news.length ? (
        <ul className="card divide-y divide-stone-100 p-0">
          {data.news.map((item) => {
            const drafted = draftedFrom.get(item.id);
            return (
              <li key={item.id} className="space-y-1.5 px-4 py-3">
                <a href={item.url} target="_blank" rel="noreferrer" className="block text-sm font-medium leading-snug text-stone-900 hover:text-brand-700">
                  {item.title}
                </a>
                <p className="text-xs text-stone-500">
                  {item.source || hostOf(item.url)}
                  {item.publishedAt ? ` · ${formatWhen(item.publishedAt).replace(/, \d\d:\d\d EAT$/, "")}` : ""}
                  {item.issueTags.length ? ` · ${item.issueTags.slice(0, 3).join(", ")}` : ""}
                </p>
                {item.summary ? <p className="line-clamp-2 text-sm text-stone-600">{item.summary}</p> : null}
                <div className="pt-0.5">
                  {drafted ? (
                    <button type="button" className="text-xs font-semibold text-brand-700 hover:underline" onClick={() => onOpen(drafted)}>
                      Drafted · {STATUS_LABEL[drafted.status]}
                    </button>
                  ) : (
                    <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => draft(item)} disabled={!ready || busy !== null}>
                      {busy === item.id ? "Drafting…" : "Draft post"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card text-sm text-stone-500">No news yet. The daily feed fills this every morning at 06:30 EAT, or add an article by hand.</div>
      )}
    </section>
  );
}

function PostCard({ post, days, highlight, run, data }: { post: Checked; days: string[]; highlight: boolean; run: Run; data: HomeData }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [checked, setChecked] = useState(false);
  const [draft, setDraft] = useState({ title: post.title, body: post.body, plannedFor: post.plannedFor ?? "", slot: slotOf(post) });

  const act = (action: string, extra: Record<string, unknown> = {}, ok?: string) =>
    run(() => sendJson(`/api/posts/${post.id}/action`, "POST", { action, ...extra }), ok);

  async function save() {
    const result = await run(
      () => sendJson(`/api/posts/${post.id}`, "PATCH", { title: draft.title, body: draft.body, ...(post.origin === "plan" ? { plannedFor: draft.plannedFor || null, slot: draft.slot } : {}) }),
      "Saved.",
    );
    if (result) setEditing(false);
  }

  const dayChoices = post.plannedFor && !days.includes(post.plannedFor) ? [post.plannedFor, ...days] : days;
  const slotValue = (day: string, slot: PlanSlot) => `${day}:${slot}`;

  return (
    <article id={`post-${post.id}`} className={`card space-y-3 transition ${highlight ? "ring-2 ring-brand-500" : ""}`}>
      <header className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-stone-100 px-2 py-0.5 font-semibold text-stone-600">
          {post.origin === "plan" && post.plannedFor ? `Week plan · ${formatDay(post.plannedFor)}, ${slotOf(post)}` : "From news"}
        </span>
        <span className={`rounded-full px-2 py-0.5 font-semibold ring-1 ${STATUS_STYLE[post.status]}`}>{STATUS_LABEL[post.status]}</span>
        <span className="ml-auto text-stone-400">{formatWhen(post.updatedAt)}</span>
      </header>

      {editing ? (
        <div className="space-y-2">
          <input className="input font-medium" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <textarea className="input min-h-40 leading-relaxed" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
          {post.origin === "plan" ? (
            <select
              className="input w-auto"
              value={slotValue(draft.plannedFor, draft.slot)}
              onChange={(e) => {
                const [day, slot] = e.target.value.split(":") as [string, PlanSlot];
                setDraft({ ...draft, plannedFor: day, slot });
              }}
            >
              {dayChoices.flatMap((day) =>
                PLAN_SLOTS.map((slot) => (
                  <option key={slotValue(day, slot)} value={slotValue(day, slot)}>
                    {formatDay(day, "long")}, {SLOT_LABEL[slot].toLowerCase()}
                  </option>
                )),
              )}
            </select>
          ) : null}
          <p className="text-xs text-stone-500">Sources and the campaign line are added automatically. Saving sends the post back for review.</p>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={save}>
              Save
            </button>
            <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div>
          <h3 className="text-sm font-semibold text-stone-900">{post.title}</h3>
          <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-stone-700">{post.body}</p>
        </div>
      )}

      {!editing ? <PostImage post={post} media={data.media} visionReady={data.visionReady} publicMedia={data.publicMedia} run={run} /> : null}

      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <span className="font-semibold text-stone-500">Sources</span>
        {post.sourceUrls.map((url) => (
          <a key={url} href={url} target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">
            {hostOf(url)}
          </a>
        ))}
      </div>

      {post.checks.blocking.length ? (
        <ul className="space-y-1 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
          {post.checks.blocking.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {post.checks.warnings.length && post.status === "pending" ? (
        <ul className="space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {post.checks.warnings.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {post.lastError && post.status === "approved" ? <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">Buffer: {post.lastError}</p> : null}

      <details className="text-xs">
        <summary className="cursor-pointer font-medium text-stone-500 hover:text-stone-800">Final text as it goes to Buffer</summary>
        <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-stone-50 p-3 font-sans text-xs leading-relaxed text-stone-700">{post.finalText}</pre>
      </details>

      {!editing ? (
        <footer className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
          {post.status === "pending" ? (
            confirming ? (
              <>
                <label className="flex items-center gap-2 text-xs text-stone-700">
                  <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
                  I checked every claim against its source
                </label>
                <button type="button" className="btn" disabled={!checked} onClick={() => act("approve", { confirmedChecked: checked }, "Approved. It goes to Buffer on the next run.")}>
                  Confirm approval
                </button>
                <button type="button" className="btn-ghost" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn" disabled={!post.checks.ok} onClick={() => setConfirming(true)}>
                  Approve
                </button>
                <button type="button" className="btn-ghost" onClick={() => setEditing(true)}>
                  Edit
                </button>
                <button type="button" className="btn-ghost text-stone-500" onClick={() => act("reject")}>
                  Reject
                </button>
              </>
            )
          ) : null}
          {post.status === "approved" ? (
            <>
              <span className="text-xs text-stone-500">Waiting for the next Buffer run (every 10 minutes).</span>
              <span className="ml-auto flex gap-2">
                <CopyButton text={post.finalText} />
                <button type="button" className="btn-ghost" onClick={() => act("mark_sent", {}, "Marked as posted.")}>
                  Posted by hand
                </button>
                <button type="button" className="btn-ghost" onClick={() => act("reopen")}>
                  Back to review
                </button>
              </span>
            </>
          ) : null}
          {post.status === "sent" ? (
            <span className="text-xs text-stone-500">
              {post.sentManually ? "Posted by hand" : post.bufferMode === "schedule" ? "Scheduled in Buffer" : "Saved as a Buffer draft"} · {formatWhen(post.sentAt)}
            </span>
          ) : null}
          {post.status === "rejected" ? (
            <>
              <button type="button" className="btn-ghost" onClick={() => act("reopen")}>
                Restore
              </button>
              <button type="button" className="btn-ghost text-stone-500" onClick={() => run(() => sendJson(`/api/posts/${post.id}`, "DELETE"), "Deleted.")}>
                Delete
              </button>
            </>
          ) : null}
        </footer>
      ) : null}
    </article>
  );
}
