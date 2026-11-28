"use client";

import { useState, type FormEvent } from "react";
import { CopyButton } from "@/components/copy-button";
import { LlmBadge } from "@/components/llm-badge";
import { sendJson, useJson } from "@/components/use-json";
import type { CommentFlag, FlagCategory } from "@/lib/outreach/types";

const CATEGORY_CLASS: Record<FlagCategory, string> = {
  question: "bg-sky-100 text-sky-950",
  rumour: "bg-red-100 text-red-950",
  complaint: "bg-amber-100 text-amber-950",
  praise: "bg-brand-100 text-brand-900",
  abuse: "bg-stone-200 text-stone-900",
  other: "bg-stone-100 text-stone-800",
};

function split(text: string): string[] {
  const blocks = text.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean);
  if (blocks.length > 1) return blocks;
  return text.split("\n").map((line) => line.trim()).filter(Boolean);
}

export default function CommentsPage() {
  const { data, error, loading, reload } = useJson<{ items: CommentFlag[] }>("/api/outreach/flags");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [show, setShow] = useState<"flagged" | "all" | "handled">("flagged");

  async function analyse(event: FormEvent) {
    event.preventDefault();
    const comments = split(text);
    if (!comments.length) return;
    setBusy(true);
    setMessage("");
    try {
      await sendJson("/api/outreach/flags", "POST", { comments });
      setText("");
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function mark(id: string, status: "open" | "handled") {
    await sendJson("/api/outreach/flags", "PATCH", { id, status });
    await reload();
  }

  const items = (data?.items ?? []).filter((item) => (show === "all" ? true : show === "handled" ? item.status === "handled" : item.flagged && item.status === "open"));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-brand-900">Comments &amp; rumours</h1>
        <p className="mt-1 text-sm text-stone-600">
          Copy comments from the Page into the box below. The AI sorts them into questions, rumours and complaints and suggests a calm reply. A person sends every reply. Nothing is read from Facebook automatically and nothing is posted from here.
        </p>
        <LlmBadge />
      </header>
      <form onSubmit={analyse} className="card space-y-3">
        <label className="block">
          <span className="label">Comments (one per paragraph or line). Leave out names and phone numbers.</span>
          <textarea className="input min-h-36" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste comments here" />
        </label>
        <p className="text-xs text-stone-600">Links, emails, @mentions and phone numbers are stripped before anything is stored or sent to the AI. Up to 50 at a time.</p>
        {message ? <p className="text-sm text-red-700">{message}</p> : null}
        <button className="btn" type="submit" disabled={busy || !text.trim()}>
          {busy ? "Reading…" : "Flag comments"}
        </button>
      </form>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <nav className="flex gap-2">
        {(["flagged", "handled", "all"] as const).map((key) => (
          <button key={key} type="button" className={show === key ? "btn" : "btn-ghost"} onClick={() => setShow(key)}>
            {key === "flagged" ? "Needs attention" : key === "handled" ? "Handled" : "All"}
          </button>
        ))}
      </nav>
      {loading ? <p className="text-sm">Loading…</p> : null}
      {items.length === 0 && !loading ? <p className="text-sm text-stone-600">Nothing here yet.</p> : null}
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.id} className="card space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${CATEGORY_CLASS[item.category]}`}>{item.category}</span>
              <span className="text-xs text-stone-500">{item.status}</span>
            </div>
            <blockquote className="border-l-4 border-brand-100 pl-3 text-sm">{item.text}</blockquote>
            <p className="text-sm text-stone-700">{item.rationale}</p>
            {item.suggestedReply ? (
              <div className="rounded-md bg-brand-50 p-3 text-sm">
                <p className="label">Suggested reply (a person sends it)</p>
                <p className="whitespace-pre-wrap">{item.suggestedReply}</p>
                {item.replyChecks?.warnings.map((line) => (
                  <p key={line} className="mt-1 text-xs text-amber-900">Check: {line}</p>
                ))}
                <div className="mt-2">
                  <CopyButton text={item.suggestedReply} />
                </div>
              </div>
            ) : item.replyChecks?.blocking.length ? (
              <p className="rounded bg-red-50 px-2 py-1 text-xs text-red-800">A suggested reply was withheld: {item.replyChecks.blocking.join(" ")}</p>
            ) : (
              <p className="text-xs text-stone-500">No reply advised.</p>
            )}
            <div className="flex gap-2">
              <button className="btn-ghost" type="button" onClick={() => mark(item.id, item.status === "open" ? "handled" : "open")}>
                {item.status === "open" ? "Mark handled" : "Reopen"}
              </button>
              <button className="btn-ghost" type="button" onClick={async () => { await sendJson(`/api/outreach/flags?id=${item.id}`, "DELETE"); await reload(); }}>
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
