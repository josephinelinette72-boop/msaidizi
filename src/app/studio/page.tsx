"use client";

import { useState, type FormEvent } from "react";
import { CopyButton } from "@/components/copy-button";
import { LANGUAGES, STUDIO_GOALS, WARD_OR_WIDE } from "@/lib/types";

interface Pack {
  facebookPost: string;
  firstComment: string;
  reelScript: string;
  whatsappMessages: { language: string; text: string }[];
  voiceNoteScript: string;
  imageCard: { headline: string; subtext: string; designNotes: string };
  bestTimesEAT: string[];
  distribution: string[];
  engagementMoves: string[];
  hashtags: string[];
  complianceFlags: string[];
  lessonsUsed: string[];
}

interface FieldCompliance {
  field: string;
  blocking: string[];
  warnings: string[];
}

export default function StudioPage() {
  const [topic, setTopic] = useState("");
  const [goal, setGoal] = useState<string>(STUDIO_GOALS[0]);
  const [ward, setWard] = useState<string>("Constituency-wide");
  const [languages, setLanguages] = useState<string[]>(["English", "Kiswahili"]);
  const [extra, setExtra] = useState("");
  const [pack, setPack] = useState<Pack | null>(null);
  const [checkBeforePosting, setCheckBeforePosting] = useState<string[]>([]);
  const [fieldCompliance, setFieldCompliance] = useState<FieldCompliance[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");

  function toggleLanguage(language: string) {
    setLanguages((current) => (current.includes(language) ? current.filter((item) => item !== language) : [...current, language]));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (languages.length === 0) {
      setError("Pick at least one WhatsApp language.");
      return;
    }
    setPending(true);
    setError("");
    setNotice("");
    const response = await fetch("/api/studio", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topic, goal, ward, languages, extra }),
    });
    const body = await response.json().catch(() => ({}));
    setPending(false);
    if (!response.ok) {
      setError(body.error ?? "The studio could not finish that pack");
      return;
    }
    setPack(body.pack);
    setCheckBeforePosting(body.checkBeforePosting ?? []);
    setFieldCompliance(body.fieldCompliance ?? []);
  }

  async function saveDraft(title: string, body: string, platform: string, language: string) {
    setNotice("");
    setError("");
    const flags = fieldCompliance.find((item) => item.field === title);
    const response = await fetch("/api/data/posts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: topic || title,
        body,
        platform,
        language,
        status: "draft",
        targetWard: ward,
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(payload.error ?? "Could not save the draft");
      return;
    }
    setNotice(flags?.blocking.length ? `Saved ${title} as a draft. Blocking flags still need a fix before approval.` : `Saved ${title} as a draft.`);
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold text-brand-900">Content Studio</h1>
      <form onSubmit={onSubmit} className="card grid gap-3 md:grid-cols-2">
        <label className="md:col-span-2">
          <span className="label">Topic</span>
          <input className="input" value={topic} onChange={(event) => setTopic(event.target.value)} required minLength={3} />
        </label>
        <label>
          <span className="label">Goal</span>
          <select className="input" value={goal} onChange={(event) => setGoal(event.target.value)}>
            {STUDIO_GOALS.map((item) => (
              <option key={item} value={item}>
                {item.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Target ward</span>
          <select className="input" value={ward} onChange={(event) => setWard(event.target.value)}>
            {WARD_OR_WIDE.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <fieldset className="md:col-span-2">
          <legend className="label">WhatsApp languages</legend>
          <div className="flex flex-wrap gap-3 text-sm">
            {LANGUAGES.map((language) => (
              <label key={language} className="flex items-center gap-2">
                <input type="checkbox" checked={languages.includes(language)} onChange={() => toggleLanguage(language)} />
                {language}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="md:col-span-2">
          <span className="label">Extra instructions</span>
          <textarea className="input min-h-20" value={extra} onChange={(event) => setExtra(event.target.value)} />
        </label>
        {error ? <p className="text-sm text-red-700 md:col-span-2">{error}</p> : null}
        <div>
          <button className="btn" type="submit" disabled={pending || topic.trim().length < 3}>
            {pending ? "Building the pack…" : "Build pack"}
          </button>
        </div>
      </form>
      {notice ? <p className="text-sm text-brand-800">{notice}</p> : null}
      {pack ? (
        <div className="space-y-3">
          <section className="rounded-xl border border-amber-300 bg-amber-50 p-4">
            <h2 className="font-semibold text-amber-950">Check before posting</h2>
            {checkBeforePosting.length === 0 ? (
              <p className="mt-2 text-sm text-amber-950">No flags from the compliance check.</p>
            ) : (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-950">
                {checkBeforePosting.map((flag) => (
                  <li key={flag}>{flag}</li>
                ))}
              </ul>
            )}
          </section>
          <Piece title="Facebook post" text={pack.facebookPost} onSave={() => saveDraft("Facebook post", pack.facebookPost, "facebook", "English")} blocked={blocked(fieldCompliance, "Facebook post")} />
          <Piece title="First comment" text={pack.firstComment} onSave={() => saveDraft("First comment", pack.firstComment, "facebook", "English")} blocked={blocked(fieldCompliance, "First comment")} />
          <Piece title="Reel script" text={pack.reelScript} onSave={() => saveDraft("Reel script", pack.reelScript, "facebook", "English")} blocked={blocked(fieldCompliance, "Reel script")} />
          {pack.whatsappMessages.map((message) => (
            <Piece
              key={message.language}
              title={`WhatsApp (${message.language})`}
              text={message.text}
              onSave={() => saveDraft(`WhatsApp (${message.language})`, message.text, "whatsapp", message.language)}
              blocked={blocked(fieldCompliance, `WhatsApp (${message.language})`)}
            />
          ))}
          <Piece title="Voice note" text={pack.voiceNoteScript} onSave={() => saveDraft("Voice note", pack.voiceNoteScript, "whatsapp", languages[0] ?? "English")} blocked={blocked(fieldCompliance, "Voice note")} />
          <Piece
            title="Image card"
            text={`${pack.imageCard.headline}\n${pack.imageCard.subtext}\n${pack.imageCard.designNotes}`}
            onSave={() => saveDraft("Image card", `${pack.imageCard.headline}\n${pack.imageCard.subtext}`, "both", "English")}
            blocked={blocked(fieldCompliance, "Image card")}
          />
          <section className="card text-sm">
            <h2 className="font-semibold">When, where, and the first hour</h2>
            <p className="mt-2">{pack.bestTimesEAT.join(" · ")}</p>
            <ul className="mt-2 list-disc pl-5">
              {pack.distribution.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <ul className="mt-2 list-disc pl-5">
              {pack.engagementMoves.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="mt-2">{pack.hashtags.join(" ")}</p>
            {pack.lessonsUsed.length ? <p className="mt-2 text-stone-600">Lessons used: {pack.lessonsUsed.join("; ")}</p> : null}
          </section>
        </div>
      ) : null}
    </div>
  );
}

function blocked(fields: FieldCompliance[], name: string) {
  return (fields.find((item) => item.field === name)?.blocking.length ?? 0) > 0;
}

function Piece({ title, text, onSave, blocked: isBlocked }: { title: string; text: string; onSave: () => void; blocked: boolean }) {
  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <div className="flex gap-2">
          <CopyButton text={text} />
          <button type="button" className="btn" onClick={onSave}>
            Save draft
          </button>
        </div>
      </div>
      {isBlocked ? <p className="mt-2 text-sm text-red-700">Blocking flags: this stays a draft until they are fixed.</p> : null}
      <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{text}</p>
    </section>
  );
}
