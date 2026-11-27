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
    <form onSubmit={onSubmit} className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold text-brand-900">Campaign profile</h1>
      <label className="block">
        <span className="label">Candidate name</span>
        <input className="input" value={profile.candidateName} onChange={(event) => setProfile({ ...profile, candidateName: event.target.value })} required />
      </label>
      <label className="block">
        <span className="label">Party</span>
        <input className="input" value={profile.party} onChange={(event) => setProfile({ ...profile, party: event.target.value })} required />
      </label>
      <label className="block">
        <span className="label">Slogan</span>
        <input className="input" value={profile.slogan} onChange={(event) => setProfile({ ...profile, slogan: event.target.value })} required />
      </label>
      <label className="block">
        <span className="label">Tone</span>
        <textarea className="input min-h-20" value={profile.tone} onChange={(event) => setProfile({ ...profile, tone: event.target.value })} required />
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
  );
}
