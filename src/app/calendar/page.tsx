"use client";

import { useState, type FormEvent } from "react";
import { useCollection } from "@/components/use-collection";
import { toEatIso } from "@/lib/time";
import {
  EVENT_KINDS,
  POST_PLATFORMS,
  POST_STATUSES,
  WARD_OR_WIDE,
  type CampaignEvent,
  type Post,
} from "@/lib/types";

export default function CalendarPage() {
  const [tab, setTab] = useState<"posts" | "events">("posts");
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-brand-900">Calendar and events</h1>
      <div className="flex gap-2">
        <button type="button" className={tab === "posts" ? "btn" : "btn-ghost"} onClick={() => setTab("posts")}>
          Posts
        </button>
        <button type="button" className={tab === "events" ? "btn" : "btn-ghost"} onClick={() => setTab("events")}>
          Events
        </button>
      </div>
      {tab === "posts" ? <PostsTab /> : <EventsTab />}
    </div>
  );
}

function PostsTab() {
  const { items, loading, error, create, update } = useCollection<Post>("posts");
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<string>("facebook");
  const [when, setWhen] = useState("");
  const [body, setBody] = useState("");
  const [formError, setFormError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    const scheduledFor = when ? toEatIso(when) : undefined;
    try {
      await create({
        title,
        body,
        platform,
        status: scheduledFor ? "scheduled" : "idea",
        scheduledFor,
      });
      setTitle("");
      setBody("");
      setWhen("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save");
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="card grid gap-3 md:grid-cols-2">
        <label>
          <span className="label">Title</span>
          <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} required />
        </label>
        <label>
          <span className="label">Platform</span>
          <select className="input" value={platform} onChange={(event) => setPlatform(event.target.value)}>
            {POST_PLATFORMS.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">When (EAT)</span>
          <input className="input" type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} />
        </label>
        <label className="md:col-span-2">
          <span className="label">Text</span>
          <textarea className="input min-h-24" value={body} onChange={(event) => setBody(event.target.value)} />
        </label>
        {formError ? <p className="text-sm text-red-700 md:col-span-2">{formError}</p> : null}
        <div>
          <button className="btn" type="submit">
            Add post
          </button>
        </div>
      </form>
      {loading ? <p className="text-sm">Loading posts…</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <ul className="space-y-3">
        {items.map((post) => (
          <li key={post.id} className="card space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{post.title}</h2>
              <select
                className="input w-auto"
                value={post.status}
                onChange={(event) => update(post.id, { status: event.target.value }).catch((err) => setFormError(err.message))}
              >
                {POST_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
            <p className="whitespace-pre-wrap text-sm text-stone-700">{post.body}</p>
            <p className="text-xs text-stone-500">
              {post.platform}
              {post.scheduledFor ? ` · ${post.scheduledFor}` : ""}
            </p>
            {post.status === "posted" ? (
              <Engagement
                post={post}
                onSave={(patch) => update(post.id, patch).catch((err) => setFormError(err.message))}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Engagement({ post, onSave }: { post: Post; onSave: (patch: Record<string, number>) => void }) {
  const [values, setValues] = useState({
    reach: post.reach ?? 0,
    reactions: post.reactions ?? 0,
    comments: post.comments ?? 0,
    shares: post.shares ?? 0,
  });
  function commit(field: keyof typeof values, raw: string) {
    const next = { ...values, [field]: Number(raw) || 0 };
    setValues(next);
    onSave(next);
  }
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      {(["reach", "reactions", "comments", "shares"] as const).map((field) => (
        <label key={field}>
          <span className="label">{field}</span>
          <input
            className="input"
            inputMode="numeric"
            value={values[field]}
            onChange={(event) => setValues({ ...values, [field]: Number(event.target.value) || 0 })}
            onBlur={(event) => commit(field, event.target.value)}
          />
        </label>
      ))}
    </div>
  );
}

function EventsTab() {
  const { items, loading, error, create } = useCollection<CampaignEvent>("events");
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<string>(EVENT_KINDS[0]);
  const [ward, setWard] = useState<string>(WARD_OR_WIDE[0]);
  const [venue, setVenue] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState("");
  const sorted = [...items].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    const iso = toEatIso(startsAt);
    if (!iso) {
      setFormError("Pick a start time.");
      return;
    }
    try {
      await create({ title, kind, ward, venue, startsAt: iso, notes: notes.trim() || undefined });
      setTitle("");
      setVenue("");
      setNotes("");
      setStartsAt("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save");
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="card grid gap-3 md:grid-cols-2">
        <label>
          <span className="label">Title</span>
          <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} required />
        </label>
        <label>
          <span className="label">Kind</span>
          <select className="input" value={kind} onChange={(event) => setKind(event.target.value)}>
            {EVENT_KINDS.map((item) => (
              <option key={item} value={item}>
                {item.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Ward</span>
          <select className="input" value={ward} onChange={(event) => setWard(event.target.value)}>
            {WARD_OR_WIDE.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Venue</span>
          <input className="input" value={venue} onChange={(event) => setVenue(event.target.value)} required />
        </label>
        <label>
          <span className="label">Starts (EAT)</span>
          <input className="input" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required />
        </label>
        <label>
          <span className="label">Notes</span>
          <input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </label>
        {formError ? <p className="text-sm text-red-700 md:col-span-2">{formError}</p> : null}
        <div>
          <button className="btn" type="submit">
            Add event
          </button>
        </div>
      </form>
      {loading ? <p className="text-sm">Loading events…</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <ul className="space-y-2">
        {sorted.map((event) => (
          <li key={event.id} className="card">
            <p className="font-semibold">{event.title}</p>
            <p className="text-sm text-stone-600">
              {event.startsAt} · {event.ward} · {event.venue}
            </p>
            {event.notes ? <p className="mt-1 text-sm">{event.notes}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
