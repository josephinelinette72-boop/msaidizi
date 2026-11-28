import { connection } from "next/server";
import { Suspense } from "react";
import Link from "next/link";
import { listDrafts, listFlags, listNews } from "@/lib/outreach/store";
import { getProfile, list } from "@/lib/store";
import { eatStamp } from "@/lib/time";
import { WARDS, engagementScore } from "@/lib/types";

export default function Page() {
  return (
    <Suspense fallback={<p className="text-sm text-stone-600">Loading the dashboard…</p>}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  await connection();
  const data = await loadDashboard();
  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wide text-brand-700">Kisumu Central</p>
        {data.profile.candidateName ? (
          <>
            <h1 className="mt-1 text-3xl font-semibold text-brand-900">{data.profile.candidateName}</h1>
            {data.profile.slogan ? <p className="mt-1 text-lg text-stone-700">{data.profile.slogan}</p> : null}
          </>
        ) : (
          <>
            <h1 className="mt-1 text-3xl font-semibold text-brand-900">Campaign console</h1>
            <p className="mt-1 text-sm text-stone-700">
              No candidate profile yet. <Link className="underline" href="/settings">Import the research</Link> to begin.
            </p>
          </>
        )}
      </header>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Open cases" value={data.open} />
        <Stat label="Resolved cases" value={data.resolved} />
        <Stat label="Groups and pages" value={data.channels} />
        <Stat label="Members reached" value={data.members} />
      </section>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Link href="/news"><Stat label="News items" value={data.news} /></Link>
        <Link href="/drafts"><Stat label="Drafts awaiting approval" value={data.awaitingApproval} /></Link>
        <Link href="/drafts"><Stat label="Approved, not yet in Buffer" value={data.approved} /></Link>
        <Link href="/comments"><Stat label="Comments needing attention" value={data.flags} /></Link>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="text-lg font-semibold">Open cases by ward</h2>
          <ul className="mt-4 space-y-3">
            {data.byWard.map((row) => (
              <li key={row.ward}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{row.ward}</span>
                  <span className="font-semibold">{row.count}</span>
                </div>
                <div className="h-2 rounded-full bg-brand-50">
                  <div
                    className="h-2 rounded-full bg-brand-600"
                    style={{ width: `${Math.round((row.count / data.max) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2 className="text-lg font-semibold">Coming up</h2>
          {data.coming.length === 0 ? (
            <p className="mt-3 text-sm text-stone-600">No upcoming events or scheduled posts.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {data.coming.map((item) => (
                <li key={item.key} className="rounded-md bg-brand-50 px-3 py-2">
                  <p className="font-medium">{item.title}</p>
                  <p className="text-stone-600">
                    {item.when} · {item.meta}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <section className="card">
        <h2 className="text-lg font-semibold">Best performing posts</h2>
        {data.best.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600">
            No posted results yet. Record reactions, comments and shares on the calendar after a post goes out.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-brand-100 text-sm">
            {data.best.map((post) => (
              <li key={post.id} className="flex items-center justify-between gap-3 py-2">
                <span>{post.title}</span>
                <span className="font-semibold text-brand-800">{post.score}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <article className="card">
      <p className="label">{label}</p>
      <p className="text-3xl font-semibold text-brand-900">{value}</p>
    </article>
  );
}

async function loadDashboard() {
  const now = Date.now();
  const [profile, cases, channels, posts, events, news, drafts, flags] = await Promise.all([
    getProfile(),
    list("cases"),
    list("channels"),
    list("posts"),
    list("events"),
    listNews(),
    listDrafts(),
    listFlags(),
  ]);
  const openCases = cases.filter((item) => item.status !== "resolved");
  const byWard = WARDS.map((ward) => ({
    ward,
    count: openCases.filter((item) => item.ward === ward).length,
  }));
  const coming = [
    ...events
      .filter((event) => Date.parse(event.startsAt) >= now)
      .map((event) => ({
        key: `event-${event.id}`,
        title: event.title,
        when: eatStamp(new Date(event.startsAt)).label,
        at: Date.parse(event.startsAt),
        meta: `${event.kind.replaceAll("_", " ")} · ${event.ward}`,
      })),
    ...posts
      .filter((post) => post.status === "scheduled" && post.scheduledFor)
      .map((post) => ({
        key: `post-${post.id}`,
        title: post.title,
        when: eatStamp(new Date(post.scheduledFor as string)).label,
        at: Date.parse(post.scheduledFor as string),
        meta: `Scheduled post · ${post.platform}`,
      })),
  ]
    .sort((a, b) => a.at - b.at)
    .slice(0, 6);
  const best = posts
    .filter((post) => post.status === "posted")
    .map((post) => ({ id: post.id, title: post.title, score: engagementScore(post) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  return {
    profile,
    news: news.length,
    awaitingApproval: drafts.filter((draft) => draft.status === "draft").length,
    approved: drafts.filter((draft) => draft.status === "approved").length,
    flags: flags.filter((flag) => flag.flagged && flag.status === "open").length,
    open: openCases.length,
    resolved: cases.filter((item) => item.status === "resolved").length,
    channels: channels.length,
    members: channels.reduce((sum, channel) => sum + (channel.members ?? 0), 0),
    byWard,
    max: Math.max(1, ...byWard.map((row) => row.count)),
    coming,
    best,
  };
}
