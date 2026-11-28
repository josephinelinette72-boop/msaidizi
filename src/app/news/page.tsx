"use client";

import { useState, type FormEvent } from "react";
import { LlmBadge } from "@/components/llm-badge";
import { sendJson, useJson } from "@/components/use-json";
import { eatStamp } from "@/lib/time";
import type { NewsBrief, NewsItem } from "@/lib/outreach/types";

export default function NewsPage() {
  const { data, error, loading, reload } = useJson<{ items: NewsItem[]; briefs: NewsBrief[] }>("/api/outreach/news");
  const [form, setForm] = useState({ url: "", title: "", source: "", summary: "" });
  const [formError, setFormError] = useState("");
  const [filter, setFilter] = useState("");

  async function add(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    try {
      await sendJson("/api/outreach/news", "POST", { ...form, summary: form.summary || undefined });
      setForm({ url: "", title: "", source: "", summary: "" });
      await reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not add");
    }
  }

  const items = (data?.items ?? []).filter((item) => !filter || `${item.title} ${item.source} ${item.summary ?? ""}`.toLowerCase().includes(filter.toLowerCase()));
  const latest = data?.briefs[0];
  const when = (iso?: string) => (iso ? eatStamp(new Date(iso)).label : "date unknown");

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-brand-900">News brief</h1>
        <p className="mt-1 text-sm text-stone-600">
          Real articles only. The daily n8n workflow reads Google News RSS and Kenyan outlets and posts them here with a short summary. Every item links to its source.
        </p>
        <LlmBadge />
      </header>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {loading ? <p className="text-sm">Loading…</p> : null}

      <section className="card">
        <h2 className="text-lg font-semibold">Latest brief</h2>
        {latest ? (
          <>
            <p className="mt-1 text-xs text-stone-600">
              {latest.date} · {latest.itemIds.length} new items · received {when(latest.createdAt)}
            </p>
            <p className="mt-3 whitespace-pre-wrap text-sm">{latest.text}</p>
          </>
        ) : (
          <p className="mt-3 text-sm text-stone-600">
            No brief yet. Start n8n and run the “Daily news brief” workflow (see docs/outreach-setup.md). Nothing is shown until real articles arrive.
          </p>
        )}
      </section>

      <form onSubmit={add} className="card grid gap-3 md:grid-cols-2">
        <h2 className="text-lg font-semibold md:col-span-2">Add an article you found</h2>
        <label className="md:col-span-2">
          <span className="label">Article link</span>
          <input className="input" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" required />
        </label>
        <label>
          <span className="label">Headline</span>
          <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
        </label>
        <label>
          <span className="label">Publisher</span>
          <input className="input" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} />
        </label>
        <label className="md:col-span-2">
          <span className="label">What it says (optional, your own words)</span>
          <textarea className="input min-h-16" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
        </label>
        {formError ? <p className="text-sm text-red-700 md:col-span-2">{formError}</p> : null}
        <div className="md:col-span-2">
          <button className="btn" type="submit">Add as a source</button>
        </div>
      </form>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Items ({data?.items.length ?? 0})</h2>
          <input className="input max-w-xs" placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        {items.length === 0 && !loading ? <p className="text-sm text-stone-600">No news items yet.</p> : null}
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id} className="card">
              <a href={item.url} target="_blank" rel="noreferrer noopener" className="font-medium text-brand-800 underline">
                {item.title}
              </a>
              <p className="mt-1 text-xs text-stone-600">
                {item.source} · {when(item.publishedAt)} · {item.origin === "manual" ? "added by hand" : "n8n"}
                {item.relevance ? ` · ${item.relevance}` : ""}
                {item.issueTags.length ? ` · ${item.issueTags.join(", ")}` : ""}
              </p>
              {item.summary ? <p className="mt-2 text-sm">{item.summary}</p> : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
