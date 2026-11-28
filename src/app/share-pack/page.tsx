"use client";

import { useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { LlmBadge } from "@/components/llm-badge";
import { sendJson, useJson } from "@/components/use-json";
import { VOLUNTEER_RULES_TEXT } from "@/lib/outreach/volunteer-rules";
import type { SharePack } from "@/lib/outreach/types";

type ItemView = { id: string; text: string; sourceUrls: string[]; shareText: string };
interface PackView extends Omit<SharePack, "posts" | "talkingPoints"> {
  posts: ItemView[];
  talkingPoints: ItemView[];
  checks: { id: string; blocking: string[]; warnings: string[] }[];
}

export default function SharePackPage() {
  const { data, error, loading, reload } = useJson<{ items: PackView[] }>("/api/outreach/sharepacks");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState<Record<string, boolean>>({});

  async function run(label: string, fn: () => Promise<unknown>) {
    setBusy(label);
    setMessage("");
    try {
      await fn();
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-brand-900">Volunteer share pack</h1>
        <p className="mt-1 text-sm text-stone-600">
          Ready-to-share posts and talking points for real supporters to share from their own accounts. This tool never likes, shares or comments for anyone. Each line cites a source and is labelled as campaign material.
        </p>
        <LlmBadge />
      </header>
      <section className="card">
        <h2 className="text-sm font-semibold">Rules every volunteer gets</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {VOLUNTEER_RULES_TEXT.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </section>
      <div>
        <button className="btn" type="button" disabled={busy === "gen"} onClick={() => run("gen", () => sendJson("/api/outreach/sharepacks/generate", "POST"))}>
          {busy === "gen" ? "Writing…" : "Write today's pack"}
        </button>
      </div>
      {message ? <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{message}</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {loading ? <p className="text-sm">Loading…</p> : null}
      {data && data.items.length === 0 ? <p className="text-sm text-stone-600">No share pack yet. It needs real material: imported research or ingested news.</p> : null}
      {data?.items.map((pack) => {
        const blocked = pack.checks.some((entry) => entry.blocking.length);
        const flagFor = (id: string) => pack.checks.find((entry) => entry.id === id);
        const all = [...pack.posts.map((post) => post.shareText), ...pack.talkingPoints.map((point) => `- ${point.text}`)].join("\n\n");
        return (
          <section key={pack.id} className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Pack for {pack.date}</h2>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${pack.status === "approved" ? "bg-brand-100 text-brand-900" : "bg-amber-100 text-amber-950"}`}>
                {pack.status === "approved" ? "Approved" : "Draft: needs approval"}
              </span>
            </div>
            <div>
              <h3 className="label">Posts</h3>
              <ul className="space-y-3">
                {pack.posts.map((post) => (
                  <ShareLine key={post.id} item={post} flag={flagFor(post.id)} editable={pack.status === "draft"} onEdit={(text) => run("e" + post.id, () => sendJson(`/api/outreach/sharepacks/${pack.id}`, "PATCH", { action: "edit_item", itemId: post.id, text }))} onRemove={() => run("r" + post.id, () => sendJson(`/api/outreach/sharepacks/${pack.id}`, "PATCH", { action: "remove_item", itemId: post.id }))} />
                ))}
              </ul>
            </div>
            <div>
              <h3 className="label">Talking points</h3>
              <ul className="space-y-3">
                {pack.talkingPoints.map((point) => (
                  <ShareLine key={point.id} item={point} flag={flagFor(point.id)} editable={pack.status === "draft"} onEdit={(text) => run("e" + point.id, () => sendJson(`/api/outreach/sharepacks/${pack.id}`, "PATCH", { action: "edit_item", itemId: point.id, text }))} onRemove={() => run("r" + point.id, () => sendJson(`/api/outreach/sharepacks/${pack.id}`, "PATCH", { action: "remove_item", itemId: point.id }))} />
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {pack.status === "draft" ? (
                <>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={confirm[pack.id] ?? false} onChange={(e) => setConfirm({ ...confirm, [pack.id]: e.target.checked })} />
                    I checked every line against its source
                  </label>
                  <button className="btn" type="button" disabled={!confirm[pack.id] || blocked} onClick={() => run("ap" + pack.id, () => sendJson(`/api/outreach/sharepacks/${pack.id}`, "PATCH", { action: "approve", confirmedChecked: true }))}>
                    Approve pack
                  </button>
                </>
              ) : (
                <>
                  <CopyButton text={all} />
                  <a className="btn-ghost" href={`/api/outreach/sharepacks/${pack.id}/export`}>Download .txt for volunteers</a>
                  <button className="btn-ghost" type="button" onClick={() => run("un" + pack.id, () => sendJson(`/api/outreach/sharepacks/${pack.id}`, "PATCH", { action: "unapprove" }))}>
                    Pull back
                  </button>
                </>
              )}
              <button className="btn-ghost" type="button" onClick={() => { if (window.confirm("Delete this pack?")) void run("d" + pack.id, () => sendJson(`/api/outreach/sharepacks/${pack.id}`, "DELETE")); }}>Delete</button>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function ShareLine({ item, flag, editable, onEdit, onRemove }: { item: ItemView; flag?: { blocking: string[]; warnings: string[] }; editable: boolean; onEdit: (text: string) => void; onRemove: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.text);
  return (
    <li className="rounded-md border border-brand-100 p-3">
      {editing ? (
        <div className="space-y-2">
          <textarea className="input min-h-20" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex gap-2">
            <button className="btn" type="button" onClick={() => { onEdit(text); setEditing(false); }}>Save</button>
            <button className="btn-ghost" type="button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <p className="whitespace-pre-wrap text-sm">{item.shareText}</p>
      )}
      {flag?.blocking.map((line) => (
        <p key={line} className="mt-2 rounded bg-red-50 px-2 py-1 text-xs text-red-800">Blocked: {line}</p>
      ))}
      {flag?.warnings.map((line) => (
        <p key={line} className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">Check: {line}</p>
      ))}
      <div className="mt-2 flex gap-2">
        <CopyButton text={item.shareText} />
        {editable ? (
          <>
            <button className="btn-ghost" type="button" onClick={() => setEditing(true)}>Edit</button>
            <button className="btn-ghost" type="button" onClick={onRemove}>Remove</button>
          </>
        ) : null}
      </div>
    </li>
  );
}
