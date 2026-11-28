"use client";

import { useState, type FormEvent } from "react";
import { CopyButton } from "@/components/copy-button";
import { LlmBadge } from "@/components/llm-badge";
import { sendJson, useJson } from "@/components/use-json";
import type { DraftStatus, OutreachDraft } from "@/lib/outreach/types";

interface DraftView extends OutreachDraft {
  checks: { blocking: string[]; warnings: string[]; finalText: string } | null;
}
interface Source {
  url: string;
  title: string;
  kind: "news" | "research";
}
interface NewsLite {
  id: string;
  url: string;
  title: string;
}

const STATUS_LABEL: Record<DraftStatus, string> = { draft: "Draft", approved: "Approved", sent_to_buffer: "Sent to Buffer" };
const STATUS_CLASS: Record<DraftStatus, string> = {
  draft: "bg-amber-100 text-amber-950",
  approved: "bg-sky-100 text-sky-950",
  sent_to_buffer: "bg-brand-100 text-brand-900",
};

export default function DraftsPage() {
  const drafts = useJson<{ items: DraftView[]; sources: Source[] }>("/api/outreach/drafts");
  const news = useJson<{ items: NewsLite[] }>("/api/outreach/news");
  const [tab, setTab] = useState<DraftStatus | "all">("draft");
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [angle, setAngle] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState({ title: "", body: "", sourceUrls: [] as string[], scheduledFor: "" });

  const sources = drafts.data?.sources ?? [];
  const items = (drafts.data?.items ?? []).filter((item) => tab === "all" || item.status === tab);

  async function run<T>(label: string, fn: () => Promise<T>) {
    setBusy(label);
    setMessage("");
    try {
      await fn();
      await drafts.reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy("");
    }
  }

  function toggle(list: string[], value: string) {
    return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  }

  async function generate() {
    await run("generate", async () => {
      await sendJson("/api/outreach/drafts/generate", "POST", { sourceIds: pickedIds, angle: angle || undefined });
      setPickedIds([]);
      setAngle("");
      setTab("draft");
    });
  }

  async function addManual(event: FormEvent) {
    event.preventDefault();
    await run("manual", async () => {
      await sendJson("/api/outreach/drafts", "POST", {
        title: manual.title,
        body: manual.body,
        sourceUrls: manual.sourceUrls,
        scheduledFor: manual.scheduledFor ? `${manual.scheduledFor}:00+03:00` : undefined,
      });
      setManual({ title: "", body: "", sourceUrls: [], scheduledFor: "" });
      setTab("draft");
    });
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-brand-900">Post drafts</h1>
        <p className="mt-1 text-sm text-stone-600">
          Facebook Page posts, English only. Every draft must cite a source, and nothing goes to Buffer until a person approves it here. Draft → Approved → Sent to Buffer.
        </p>
        <LlmBadge />
      </header>
      {message ? <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{message}</p> : null}

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">Write a draft from real sources (AI)</h2>
        {(news.data?.items.length ?? 0) === 0 && sources.length === 0 ? (
          <p className="text-sm text-stone-600">No sources yet. Run the news workflow, add an article on the News brief page, or import the candidate research.</p>
        ) : (
          <>
            <p className="text-xs text-stone-600">Pick up to 6 sources the post should be based on.</p>
            <ul className="max-h-56 space-y-1 overflow-auto rounded-md border border-brand-100 p-2 text-sm">
              {(news.data?.items ?? []).slice(0, 80).map((item) => (
                <li key={item.id}>
                  <label className="flex gap-2">
                    <input type="checkbox" checked={pickedIds.includes(item.id)} onChange={() => setPickedIds(toggle(pickedIds, item.id))} disabled={!pickedIds.includes(item.id) && pickedIds.length >= 6} />
                    <span>{item.title}</span>
                  </label>
                </li>
              ))}
            </ul>
            <label className="block">
              <span className="label">Angle (optional)</span>
              <input className="input" value={angle} onChange={(e) => setAngle(e.target.value)} placeholder="e.g. focus on the service issue, not the people" />
            </label>
            <button className="btn" type="button" disabled={!pickedIds.length || busy === "generate"} onClick={generate}>
              {busy === "generate" ? "Writing…" : "Write draft"}
            </button>
            <p className="text-xs text-stone-600">The AI may only use facts in the sources you pick and the imported research. You still check every claim.</p>
          </>
        )}
      </section>

      <form onSubmit={addManual} className="card space-y-3">
        <h2 className="text-lg font-semibold">Write a draft yourself</h2>
        <label className="block">
          <span className="label">Title (internal)</span>
          <input className="input" value={manual.title} onChange={(e) => setManual({ ...manual, title: e.target.value })} required />
        </label>
        <label className="block">
          <span className="label">Post text</span>
          <textarea className="input min-h-28" value={manual.body} onChange={(e) => setManual({ ...manual, body: e.target.value })} required />
        </label>
        <div>
          <span className="label">Sources (required)</span>
          {sources.length === 0 ? (
            <p className="text-sm text-stone-600">No citable sources yet.</p>
          ) : (
            <ul className="max-h-40 space-y-1 overflow-auto rounded-md border border-brand-100 p-2 text-sm">
              {sources.map((source) => (
                <li key={source.url}>
                  <label className="flex gap-2">
                    <input type="checkbox" checked={manual.sourceUrls.includes(source.url)} onChange={() => setManual({ ...manual, sourceUrls: toggle(manual.sourceUrls, source.url) })} />
                    <span>
                      {source.title} <span className="text-xs text-stone-500">({source.kind})</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
        <label className="block">
          <span className="label">Schedule for (EAT, optional)</span>
          <input className="input max-w-xs" type="datetime-local" value={manual.scheduledFor} onChange={(e) => setManual({ ...manual, scheduledFor: e.target.value })} />
        </label>
        <button className="btn" type="submit" disabled={busy === "manual" || manual.sourceUrls.length === 0}>
          Save draft
        </button>
      </form>

      <nav className="flex flex-wrap gap-2">
        {(["draft", "approved", "sent_to_buffer", "all"] as const).map((key) => {
          const count = (drafts.data?.items ?? []).filter((item) => key === "all" || item.status === key).length;
          return (
            <button key={key} type="button" className={tab === key ? "btn" : "btn-ghost"} onClick={() => setTab(key)}>
              {key === "all" ? "All" : STATUS_LABEL[key]} ({count})
            </button>
          );
        })}
      </nav>
      {drafts.loading ? <p className="text-sm">Loading…</p> : null}
      {items.length === 0 && !drafts.loading ? <p className="text-sm text-stone-600">Nothing here yet.</p> : null}
      <ul className="space-y-3">
        {items.map((draft) => (
          <DraftCard key={draft.id} draft={draft} sources={sources} run={run} busy={busy} />
        ))}
      </ul>
    </div>
  );
}

function DraftCard({ draft, sources, run, busy }: { draft: DraftView; sources: Source[]; run: <T>(label: string, fn: () => Promise<T>) => Promise<void>; busy: string }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(draft.title);
  const [body, setBody] = useState(draft.body);
  const [urls, setUrls] = useState(draft.sourceUrls);
  const [checked, setChecked] = useState(false);
  const blocked = (draft.checks?.blocking.length ?? 0) > 0;
  const act = (action: string) => run(action + draft.id, () => sendJson(`/api/outreach/drafts/${draft.id}/action`, "POST", { action, confirmedChecked: checked }));

  return (
    <li className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{draft.title}</h3>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_CLASS[draft.status]}`}>
          {STATUS_LABEL[draft.status]}
          {draft.origin === "ai" ? " · AI-written" : ""}
        </span>
      </div>
      {editing ? (
        <div className="space-y-2">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea className="input min-h-28" value={body} onChange={(e) => setBody(e.target.value)} />
          <ul className="max-h-32 space-y-1 overflow-auto text-sm">
            {sources.map((source) => (
              <li key={source.url}>
                <label className="flex gap-2">
                  <input type="checkbox" checked={urls.includes(source.url)} onChange={() => setUrls(urls.includes(source.url) ? urls.filter((u) => u !== source.url) : [...urls, source.url])} />
                  <span>{source.title}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button className="btn" type="button" disabled={urls.length === 0} onClick={() => run("save" + draft.id, async () => { await sendJson(`/api/outreach/drafts/${draft.id}`, "PATCH", { title, body, sourceUrls: urls }); setEditing(false); })}>
              Save
            </button>
            <button className="btn-ghost" type="button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
          {draft.status === "approved" ? <p className="text-xs text-amber-800">Saving changes sends this back to Draft. It needs approving again.</p> : null}
        </div>
      ) : (
        <p className="whitespace-pre-wrap text-sm">{draft.body}</p>
      )}
      <ul className="text-xs text-stone-600">
        {draft.sourceUrls.map((url) => (
          <li key={url}>
            Source: <a className="underline" href={url} target="_blank" rel="noreferrer noopener">{sources.find((s) => s.url === url)?.title ?? url}</a>
          </li>
        ))}
        {draft.scheduledFor ? <li>Scheduled for {draft.scheduledFor}</li> : null}
      </ul>
      {draft.checks ? (
        <div className="space-y-1 text-sm">
          {draft.checks.blocking.map((line) => (
            <p key={line} className="rounded bg-red-50 px-2 py-1 text-red-800">Blocked: {line}</p>
          ))}
          {draft.checks.warnings.map((line) => (
            <p key={line} className="rounded bg-amber-50 px-2 py-1 text-amber-900">Check: {line}</p>
          ))}
          <details>
            <summary className="cursor-pointer text-xs text-stone-600">Exact text that will go to Buffer (sources and campaign disclosure added)</summary>
            <p className="mt-1 whitespace-pre-wrap rounded bg-brand-50 p-2 text-xs">{draft.checks.finalText}</p>
          </details>
        </div>
      ) : null}
      {draft.lastError ? <p className="rounded bg-red-50 px-2 py-1 text-xs text-red-800">Last Buffer error: {draft.lastError}</p> : null}
      {draft.status === "sent_to_buffer" ? (
        <p className="text-xs text-stone-600">
          {draft.sentManually ? "Marked as sent by hand" : `Saved in Buffer as ${draft.bufferMode === "schedule" ? "scheduled" : "a draft"}${draft.bufferPostId ? ` (${draft.bufferPostId})` : ""}`}
          {draft.sentAt ? ` · ${new Date(draft.sentAt).toLocaleString("en-GB", { timeZone: "Africa/Nairobi" })} EAT` : ""}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {draft.status === "draft" ? (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
              I checked every claim against the cited sources
            </label>
            <button className="btn" type="button" disabled={!checked || blocked || busy !== ""} onClick={() => act("approve")}>Approve</button>
          </>
        ) : null}
        {draft.status === "approved" ? (
          <>
            <button className="btn-ghost" type="button" onClick={() => act("unapprove")}>Pull back to draft</button>
            <button className="btn-ghost" type="button" onClick={() => act("mark_sent_manually")}>I posted it by hand</button>
          </>
        ) : null}
        {draft.checks ? <CopyButton text={draft.checks.finalText} /> : null}
        {draft.status !== "sent_to_buffer" ? <button className="btn-ghost" type="button" onClick={() => setEditing(true)}>Edit</button> : null}
        <button className="btn-ghost" type="button" onClick={() => { if (window.confirm("Delete this draft?")) void run("del" + draft.id, () => sendJson(`/api/outreach/drafts/${draft.id}`, "DELETE")); }}>Delete</button>
      </div>
      {draft.status === "approved" ? (
        <p className="text-xs text-stone-600">
          n8n picks approved drafts up within about 10 minutes and saves them in Buffer as drafts. If you are not using n8n or Buffer, copy the text and post it from the Page yourself, then press “I posted it by hand”.
        </p>
      ) : null}
    </li>
  );
}
