"use client";

import { useEffect, useState, type FormEvent } from "react";
import { formatWhen, hostOf } from "@/components/format";
import { sendJson, useJson } from "@/components/use-json";
import { MediaLibrary } from "@/components/media";
import type { MediaItem } from "@/lib/media/types";
import type { ConsoleSettings, ProfileContentRules, SourcedFact, WithheldFact } from "@/lib/types";

interface SettingsData {
  settings: ConsoleSettings;
  profile: {
    candidateName: string;
    alias: string | null;
    facebookPage: string | null;
    importedAt: string | null;
    facts: SourcedFact[];
    sources: { id: string; url: string }[];
    withheld: WithheldFact[];
    notes: string[];
    contentRules: ProfileContentRules | null;
  };
  bufferLookup: boolean;
}

interface Channel {
  id: string;
  name: string;
  service: string;
  organization: string;
}

async function readJsonFile(file: FormDataEntryValue | null, label: string): Promise<unknown> {
  if (!(file instanceof File) || file.size === 0) return undefined;
  try {
    return JSON.parse(await file.text());
  } catch {
    throw new Error(`${label} is not valid JSON.`);
  }
}

export default function SettingsPage() {
  const { data, error, reload } = useJson<SettingsData>("/api/settings");
  const library = useJson<{ items: MediaItem[]; publicMedia: boolean }>("/api/media");
  const [form, setForm] = useState<ConsoleSettings | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [loadingChannels, setLoadingChannels] = useState(false);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (data && !form) setForm(data.settings);
  }, [data, form]);

  if (!data || !form) return <p className="text-sm text-stone-500">{error || "Loading…"}</p>;
  const { profile } = data;

  async function save() {
    try {
      await sendJson("/api/settings", "PUT", form);
      setMessage({ kind: "ok", text: "Settings saved." });
      await reload();
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof Error ? err.message : "Could not save" });
    }
  }

  async function loadChannels() {
    setLoadingChannels(true);
    try {
      const body = await sendJson<{ channels: Channel[] }>("/api/settings/buffer-channels", "GET");
      setChannels(body.channels);
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof Error ? err.message : "Could not load channels" });
    } finally {
      setLoadingChannels(false);
    }
  }

  async function importResearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const md = formData.get("markdown");
    if (!(md instanceof File) || md.size === 0) {
      setMessage({ kind: "error", text: "Choose the research .md file." });
      return;
    }
    setImporting(true);
    try {
      const sources = (await readJsonFile(formData.get("sources"), "sources.json")) ?? [];
      const decisions = await readJsonFile(formData.get("decisions"), "user-decisions.json");
      const body = await sendJson<{ counts: Record<string, number> }>("/api/profile/import", "POST", { markdown: await md.text(), sources, decisions });
      setMessage({ kind: "ok", text: `Imported ${body.counts.facts} facts from ${body.counts.sources} sources. ${body.counts.withheld} withheld by the content rules.` });
      await reload();
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof Error ? err.message : "Import failed" });
    } finally {
      setImporting(false);
    }
  }

  const rules = profile.contentRules;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight text-stone-900">Settings</h1>

      {message ? (
        <div className={`rounded-xl px-4 py-3 text-sm ring-1 ${message.kind === "ok" ? "bg-brand-50 text-brand-900 ring-brand-100" : "bg-red-50 text-red-800 ring-red-200"}`}>{message.text}</div>
      ) : null}

      <section className="card space-y-4">
        <div>
          <h2 className="text-base font-semibold text-stone-900">Publishing</h2>
          <p className="mt-1 text-sm text-stone-500">Approved posts go to the official Facebook Page through Buffer. Nothing is posted without your approval.</p>
        </div>
        <label className="block">
          <span className="label">Buffer channel id (Facebook Page)</span>
          <div className="flex gap-2">
            <input className="input font-mono" value={form.bufferChannelId} placeholder="e.g. 65f0c1…" onChange={(e) => setForm({ ...form, bufferChannelId: e.target.value })} />
            {data.bufferLookup ? (
              <button type="button" className="btn-ghost shrink-0" onClick={loadChannels} disabled={loadingChannels}>
                {loadingChannels ? "Loading…" : "Find in Buffer"}
              </button>
            ) : null}
          </div>
        </label>
        {channels ? (
          channels.length ? (
            <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 text-sm">
              {channels.map((channel) => (
                <li key={channel.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span>
                    {channel.name} <span className="text-stone-400">· {channel.service}</span>
                  </span>
                  <button type="button" className="text-xs font-semibold text-brand-700 hover:underline" onClick={() => setForm({ ...form, bufferChannelId: channel.id })}>
                    Use this
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">No channels are connected in Buffer yet. Connect the official Facebook Page in Buffer, then try again.</p>
          )
        ) : null}
        <fieldset>
          <span className="label">Posting mode</span>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["draft", "Buffer drafts", "Each approved post lands in Buffer as a draft for a final look there."],
                ["schedule", "Schedule on the planned day", "Week-plan posts are scheduled at the morning and evening times. Others still go in as drafts."],
              ] as const
            ).map(([value, title, hint]) => (
              <label key={value} className={`cursor-pointer rounded-lg border p-3 text-sm ${form.postingMode === value ? "border-brand-500 bg-brand-50/60" : "border-stone-200"}`}>
                <input type="radio" className="sr-only" name="mode" checked={form.postingMode === value} onChange={() => setForm({ ...form, postingMode: value })} />
                <span className="font-semibold text-stone-900">{title}</span>
                <span className="mt-0.5 block text-xs text-stone-500">{hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="label">Morning post time (EAT)</span>
            <input className="input" type="time" value={form.morningTime} onChange={(e) => setForm({ ...form, morningTime: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">Evening post time (EAT)</span>
            <input className="input" type="time" value={form.eveningTime} onChange={(e) => setForm({ ...form, eveningTime: e.target.value })} />
          </label>
        </div>
        <p className="text-xs text-stone-500">The weekly plan has two posts a day, morning and evening. In schedule mode, each is booked in Buffer for its slot&apos;s time.</p>
        <button type="button" className="btn" onClick={save}>
          Save publishing settings
        </button>
      </section>

      <section className="card space-y-4">
        <div>
          <h2 className="text-base font-semibold text-stone-900">Photos and graphics</h2>
          <p className="mt-1 text-sm text-stone-500">
            Event photos for posts. Upload only photos the people in them agreed to. Location and camera data are removed on upload. Files stay on this computer in data/media.
          </p>
        </div>
        <MediaLibrary
          items={library.data?.items ?? []}
          run={async (fn, ok) => {
            try {
              const result = await fn();
              if (ok) setMessage({ kind: "ok", text: ok });
              await library.reload();
              return result;
            } catch (err) {
              setMessage({ kind: "error", text: err instanceof Error ? err.message : "Something went wrong" });
              return null;
            }
          }}
        />
        {library.data && !library.data.publicMedia ? (
          <p className="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
            Buffer can only attach images from a public https link. Until the console runs on a public address (set PUBLIC_MEDIA_BASE_URL), posts with an image go to Buffer as drafts and
            you attach the image there using its Download button.
          </p>
        ) : null}
        <div className="border-t border-stone-100 pt-4">
          <span className="label">Graphic colours</span>
          <div className="flex flex-wrap items-end gap-4">
            {(
              [
                ["brandBackground", "Background"],
                ["brandAccent", "Accent"],
                ["brandText", "Text"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-stone-700">
                <input type="color" className="h-9 w-12 cursor-pointer rounded border border-stone-200 bg-white p-0.5" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value.toUpperCase() })} />
                {label}
                <span className="font-mono text-xs text-stone-400">{form[key]}</span>
              </label>
            ))}
            <div className="rounded-lg px-4 py-3" style={{ backgroundColor: form.brandBackground }}>
              <div className="mb-1.5 h-1 w-8 rounded" style={{ backgroundColor: form.brandAccent }} />
              <div className="text-sm font-semibold" style={{ color: form.brandText }}>
                {profile.candidateName || "Candidate name"}
              </div>
              {profile.alias ? (
                <div className="text-xs" style={{ color: form.brandAccent }}>
                  “{profile.alias}”
                </div>
              ) : null}
            </div>
          </div>
          <p className="mt-2 text-xs text-stone-500">Graphics carry only the candidate&apos;s name, the alias, the headline and the campaign line. No logos.</p>
          <button type="button" className="btn mt-3" onClick={save}>
            Save colours
          </button>
        </div>
      </section>

      <section className="card space-y-4">
        <div>
          <h2 className="text-base font-semibold text-stone-900">Candidate profile</h2>
          <p className="mt-1 text-sm text-stone-500">
            {profile.candidateName
              ? `${profile.candidateName}${profile.alias ? ` (${profile.alias})` : ""} · ${profile.facts.length} sourced facts · imported ${formatWhen(profile.importedAt ?? undefined)}`
              : "Not imported yet. Upload the research files to start."}
          </p>
        </div>
        <form onSubmit={importResearch} className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="label">Research (.md)</span>
            <input className="block w-full text-xs" type="file" name="markdown" accept=".md,text/markdown,text/plain" />
          </label>
          <label className="block">
            <span className="label">sources.json</span>
            <input className="block w-full text-xs" type="file" name="sources" accept=".json,application/json" />
          </label>
          <label className="block">
            <span className="label">user-decisions.json</span>
            <input className="block w-full text-xs" type="file" name="decisions" accept=".json,application/json" />
          </label>
          <div className="sm:col-span-3">
            <button type="submit" className="btn" disabled={importing}>
              {importing ? "Importing…" : profile.candidateName ? "Re-import" : "Import"}
            </button>
          </div>
        </form>

        {rules ? (
          <div className="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
            <span className="font-semibold text-stone-700">Content rules: </span>
            {[
              rules.mentionParty ? null : "no party mentions",
              rules.mentionGraceRelationship ? null : "no family-relationship mentions",
              rules.quoteKavinMakavi ? null : "no staff spokesperson quotes",
              rules.useWeeklyCitizenClaims ? "Weekly Citizen claims allowed with a cited link" : "no Weekly Citizen claims",
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
        ) : null}

        {profile.facts.length ? (
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-stone-800">Facts posts may use ({profile.facts.length})</summary>
            <ul className="mt-2 divide-y divide-stone-100 text-sm">
              {profile.facts.map((fact, i) => (
                <li key={i} className="py-2">
                  <p className="text-stone-800">{fact.text}</p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {fact.confidence ? `${fact.confidence} confidence · ` : ""}
                    {fact.sourceUrls.map((url) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer" className="mr-2 text-brand-700 hover:underline">
                        {hostOf(url)}
                      </a>
                    ))}
                  </p>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {profile.withheld.length ? (
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-stone-800">Withheld by the content rules ({profile.withheld.length})</summary>
            <ul className="mt-2 space-y-1.5 text-xs text-stone-600">
              {profile.withheld.map((item, i) => (
                <li key={i}>
                  {item.text} <span className="text-stone-400">({item.reason})</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {profile.notes.length ? (
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-stone-800">Unsourced notes, never used in posts ({profile.notes.length})</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-stone-600">
              {profile.notes.map((note, i) => (
                <li key={i}>{note}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>
    </div>
  );
}
