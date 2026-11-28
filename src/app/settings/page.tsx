"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { CampaignProfile } from "@/lib/types";

const EMPTY: CampaignProfile = {
  candidateName: "",
  party: "",
  slogan: "",
  pledges: [],
  tone: "",
  verifiedFacts: [],
};

export default function SettingsPage() {
  const [profile, setProfile] = useState<CampaignProfile>(EMPTY);
  const [pledges, setPledges] = useState("");
  const [facts, setFacts] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [loading, setLoading] = useState(true);
  const [importMsg, setImportMsg] = useState("");

  useEffect(() => {
    let alive = true;
    fetch("/api/profile", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json()) as { profile?: CampaignProfile; error?: string };
        if (!response.ok) throw new Error(body.error ?? "Could not load the profile");
        if (!alive || !body.profile) return;
        setProfile(body.profile);
        setPledges(body.profile.pledges.join("\n"));
        setFacts(body.profile.verifiedFacts.join("\n"));
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : "Could not load the profile");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function importResearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setImportMsg("");
    const form = new FormData(event.currentTarget);
    const md = form.get("markdown");
    const json = form.get("sources");
    if (!(md instanceof File) || md.size === 0) {
      setImportMsg("Choose the research .md file.");
      return;
    }
    let sources: unknown = [];
    if (json instanceof File && json.size > 0) {
      try {
        sources = JSON.parse(await json.text());
      } catch {
        setImportMsg("sources.json is not valid JSON.");
        return;
      }
    }
    let decisions: unknown;
    const dec = form.get("decisions");
    if (dec instanceof File && dec.size > 0) {
      try {
        decisions = JSON.parse(await dec.text());
      } catch {
        setImportMsg("user-decisions.json is not valid JSON.");
        return;
      }
    }
    const response = await fetch("/api/profile/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ markdown: await md.text(), sources, decisions }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string; profile?: CampaignProfile; counts?: Record<string, number> };
    if (!response.ok || !body.profile) {
      setImportMsg(body.error ?? "Import failed");
      return;
    }
    setProfile(body.profile);
    setPledges(body.profile.pledges.join("\n"));
    setFacts(body.profile.verifiedFacts.join("\n"));
    setImportMsg(`Imported ${body.counts?.facts ?? 0} facts, ${body.counts?.pledges ?? 0} pledges and ${body.counts?.sources ?? 0} sources. ${body.counts?.withheld ?? 0} claims were withheld by the content rules and ${body.counts?.unsourced ?? 0} notes had no usable source.`);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSaved("");
    const next = {
      ...profile,
      pledges: pledges.split("\n").map((line) => line.trim()).filter(Boolean),
      verifiedFacts: facts.split("\n").map((line) => line.trim()).filter(Boolean),
    };
    const response = await fetch("/api/profile", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string; profile?: CampaignProfile };
    if (!response.ok || !body.profile) {
      setError(body.error ?? "Could not save");
      return;
    }
    setProfile(body.profile);
    setSaved("Profile saved.");
  }

  if (loading) return <p className="text-sm">Loading the profile…</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
    <form onSubmit={importResearch} className="card space-y-3">
      <h2 className="text-lg font-semibold">Import candidate research</h2>
      <p className="text-sm text-stone-600">
        Load the research notes (.md) and sources.json. Only lines with a real source become verified facts. Nothing is invented, and drafts can only use sourced facts.
        {profile.importedAt ? ` Last imported ${new Date(profile.importedAt).toLocaleString("en-GB", { timeZone: "Africa/Nairobi" })} EAT.` : " Nothing imported yet."}
      </p>
      <input className="input" type="file" name="markdown" accept=".md,.markdown,text/markdown,text/plain" />
      <input className="input" type="file" name="sources" accept=".json,application/json" />
      <label className="block text-xs text-stone-600">
        Content decisions (user-decisions.json, optional)
        <input className="input mt-1" type="file" name="decisions" accept=".json,application/json" />
      </label>
      {importMsg ? <p className="text-sm text-brand-800">{importMsg}</p> : null}
      <button className="btn" type="submit">Import</button>
      {(profile.withheld?.length ?? 0) > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer">{profile.withheld?.length} claims withheld by your content rules (never shown to the AI)</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-700">
            {profile.withheld?.map((item) => (
              <li key={item.text}>
                {item.text} <span className="text-xs text-stone-500">({item.reason})</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {(profile.unsourcedNotes?.length ?? 0) > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer">{profile.unsourcedNotes?.length} unsourced notes (not usable until sourced)</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-700">
            {profile.unsourcedNotes?.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </form>
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="text-2xl font-semibold text-brand-900">Campaign profile</h1>
      <label className="block">
        <span className="label">Candidate name</span>
        <input className="input" value={profile.candidateName} onChange={(event) => setProfile({ ...profile, candidateName: event.target.value })} required />
      </label>
      <label className="block">
        <span className="label">Party</span>
        <input className="input" value={profile.party} onChange={(event) => setProfile({ ...profile, party: event.target.value })} />
      </label>
      <label className="block">
        <span className="label">Slogan</span>
        <input className="input" value={profile.slogan} onChange={(event) => setProfile({ ...profile, slogan: event.target.value })} />
      </label>
      <label className="block">
        <span className="label">Tone</span>
        <textarea className="input min-h-20" value={profile.tone} onChange={(event) => setProfile({ ...profile, tone: event.target.value })} />
      </label>
      <label className="block">
        <span className="label">Pledges, one per line</span>
        <textarea className="input min-h-28" value={pledges} onChange={(event) => setPledges(event.target.value)} />
      </label>
      <label className="block">
        <span className="label">Verified facts, one per line — only things you can prove</span>
        <textarea className="input min-h-28" value={facts} onChange={(event) => setFacts(event.target.value)} />
      </label>
      <label className="block">
        <span className="label">Facebook page</span>
        <input className="input" value={profile.facebookPage ?? ""} onChange={(event) => setProfile({ ...profile, facebookPage: event.target.value || undefined })} />
      </label>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {saved ? <p className="text-sm text-brand-800">{saved}</p> : null}
      <button className="btn" type="submit">
        Save profile
      </button>
    </form>
    </div>
  );
}
