"use client";

/* eslint-disable @next/next/no-img-element -- library files are served by our own signed-in route, not next/image */
import { useState, type FormEvent } from "react";
import { sendJson } from "@/components/use-json";
import {
  GRAPHIC_SIZES,
  GRAPHIC_TEMPLATES,
  MAX_UPLOAD_MB,
  TEMPLATE_LABEL,
  templateNeedsPhoto,
  UPLOAD_TYPES,
  type GraphicSize,
  type GraphicTemplate,
  type MediaItem,
} from "@/lib/media/types";
import type { QueuePost } from "@/lib/outreach/types";

export type Run = <T>(fn: () => Promise<T>, ok?: string) => Promise<T | null>;

export const fileUrl = (item: MediaItem, variant: "thumb" | "full" = "thumb") => `/api/media/${item.id}/file${variant === "thumb" ? "?variant=thumb" : ""}`;
export const downloadUrl = (item: MediaItem) => `/api/media/${item.id}/file?download=1`;

export function MediaThumb({ item, className = "" }: { item: MediaItem; className?: string }) {
  return (
    <span className={`relative block overflow-hidden rounded-lg bg-stone-100 ${className}`}>
      <img src={fileUrl(item)} alt={item.altText || (item.kind === "graphic" ? item.graphic?.headline : "") || "Library image"} className="h-full w-full object-cover" loading="lazy" />
      <span className="absolute left-1.5 top-1.5 flex gap-1">
        {item.kind === "graphic" ? <span className="rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700">Graphic</span> : null}
        {item.consent?.childrenPresent ? <span className="rounded bg-amber-100/95 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">Children</span> : null}
      </span>
    </span>
  );
}

/** Upload with the consent questions. The server re-checks every answer and strips EXIF/GPS. */
export function UploadForm({ onUploaded }: { onUploaded: (item: MediaItem) => void }) {
  const [consent, setConsent] = useState(false);
  const [children, setChildren] = useState<"" | "yes" | "no">("");
  const [guardian, setGuardian] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hasFile, setHasFile] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    data.set("consentPeople", consent ? "yes" : "no");
    data.set("children", children);
    data.set("guardianConsent", guardian ? "yes" : "no");
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/media", { method: "POST", body: data });
      const body = (await response.json().catch(() => ({}))) as { item?: MediaItem; error?: string };
      if (!response.ok || !body.item) throw new Error(body.error ?? "Upload failed");
      form.reset();
      setConsent(false);
      setChildren("");
      setGuardian(false);
      setHasFile(false);
      onUploaded(body.item);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  const ready = hasFile && consent && children !== "" && (children === "no" || guardian);
  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-dashed border-stone-300 bg-stone-50/60 p-4">
      <input
        type="file"
        name="file"
        accept={UPLOAD_TYPES.join(",")}
        className="block w-full text-sm text-stone-700 file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-stone-800 file:ring-1 file:ring-stone-200"
        onChange={(e) => {
          const file = e.target.files?.[0];
          setHasFile(Boolean(file));
          setError(file && file.size > MAX_UPLOAD_MB * 1024 * 1024 ? `The photo is larger than ${MAX_UPLOAD_MB} MB.` : "");
        }}
      />
      <p className="text-xs text-stone-500">JPG, PNG or WebP, up to {MAX_UPLOAD_MB} MB. Location and camera data are removed when you upload.</p>
      <label className="flex items-start gap-2 text-sm text-stone-800">
        <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>Everyone who can be recognised in this photo agreed to appear in the campaign&apos;s posts (or no one can be recognised).</span>
      </label>
      <fieldset className="space-y-1.5 text-sm text-stone-800">
        <legend className="font-medium">Does the photo show children (under 18)?</legend>
        <div className="flex gap-4">
          {(["no", "yes"] as const).map((value) => (
            <label key={value} className="flex items-center gap-1.5">
              <input type="radio" name="children-choice" checked={children === value} onChange={() => setChildren(value)} />
              {value === "yes" ? "Yes" : "No"}
            </label>
          ))}
        </div>
      </fieldset>
      {children === "yes" ? (
        <div className="space-y-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200">
          <p>
            <strong>Children need extra care.</strong> Post a photo of a child only with a parent&apos;s or guardian&apos;s permission. Never name a child, and avoid close-ups
            of children&apos;s faces or photos of children receiving treatment. When in doubt, pick another photo.
          </p>
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} />
            <span>A parent or guardian of each child in the photo agreed to it being posted.</span>
          </label>
        </div>
      ) : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <button type="submit" className="btn" disabled={!ready || busy}>
        {busy ? "Uploading…" : "Upload photo"}
      </button>
    </form>
  );
}

/** Settings: the library grid with upload, download and delete. */
export function MediaLibrary({ items, run }: { items: MediaItem[]; run: Run }) {
  const [uploading, setUploading] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-stone-600">
          {items.length ? `${items.filter((i) => i.kind === "photo").length} photos, ${items.filter((i) => i.kind === "graphic").length} graphics` : "No photos yet."}
        </p>
        <button type="button" className="btn-ghost" onClick={() => setUploading((v) => !v)}>
          {uploading ? "Close" : "Upload photo"}
        </button>
      </div>
      {uploading ? <UploadForm onUploaded={() => void run(async () => setUploading(false), "Photo added to the library.")} /> : null}
      {items.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => (
            <li key={item.id} className="space-y-1.5">
              <MediaThumb item={item} className="aspect-square" />
              <div className="flex items-center gap-2 text-xs">
                <a href={downloadUrl(item)} className="font-medium text-brand-700 hover:underline">
                  Download
                </a>
                <button type="button" className="text-stone-500 hover:text-red-700" onClick={() => run(() => sendJson(`/api/media/${item.id}`, "DELETE"), "Removed from the library.")}>
                  Delete
                </button>
                <span className="ml-auto text-stone-400">
                  {item.width}×{item.height}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

interface CaptionResult {
  suggestion: { photoDescription: string; altText: string; body: string; sourceUrls: string[]; leftOut: string[]; unsupportedNumbers: string[] };
  checks: { blocking: string[]; warnings: string[]; ok: boolean };
}

/** The image block on a post card: attach, make a graphic, suggest a caption, download. */
export function PostImage({
  post,
  media,
  visionReady,
  publicMedia,
  run,
}: {
  post: QueuePost;
  media: MediaItem[];
  visionReady: boolean;
  publicMedia: boolean;
  run: Run;
}) {
  const [panel, setPanel] = useState<null | "pick" | "upload" | "graphic">(null);
  const [caption, setCaption] = useState<CaptionResult | null>(null);
  const [captioning, setCaptioning] = useState(false);
  const [captionError, setCaptionError] = useState("");
  const attached = post.mediaId ? media.find((item) => item.id === post.mediaId) : undefined;
  const editable = post.status !== "sent";

  const attach = (item: MediaItem | null, ok: string) =>
    run(() => sendJson(`/api/posts/${post.id}`, "PATCH", { mediaId: item?.id ?? null, ...(item ? { altText: item.altText ?? null } : {}) }), ok).then((result) => {
      if (result) setPanel(null);
      return result;
    });

  async function suggest() {
    setCaptioning(true);
    setCaptionError("");
    try {
      setCaption(await sendJson<CaptionResult>(`/api/posts/${post.id}/caption`, "POST", {}));
    } catch (err) {
      setCaptionError(err instanceof Error ? err.message : "Could not suggest a caption");
    } finally {
      setCaptioning(false);
    }
  }

  async function useCaption() {
    if (!caption) return;
    const { body, altText, sourceUrls } = caption.suggestion;
    const result = await run(() => sendJson(`/api/posts/${post.id}`, "PATCH", { body, altText, sourceUrls }), "Caption applied. Review the post again before approving.");
    if (result) setCaption(null);
  }

  if (!attached && !editable) return null;
  return (
    <div className="space-y-2">
      {attached ? (
        <div className="flex flex-wrap items-start gap-3">
          <a href={fileUrl(attached, "full")} target="_blank" rel="noreferrer" className="block w-28 shrink-0">
            <MediaThumb item={attached} className="aspect-square" />
          </a>
          <div className="min-w-0 flex-1 space-y-1.5 text-xs">
            <p className="text-stone-600">
              <span className="font-semibold text-stone-500">Alt text </span>
              {post.altText || <span className="text-stone-400">none yet</span>}
            </p>
            {post.status === "sent" && post.imageDelivery === "manual" ? (
              <p className="rounded-md bg-amber-50 px-2 py-1 text-amber-900">Saved in Buffer without the image. Download it and attach it in Buffer before publishing.</p>
            ) : !publicMedia ? (
              <p className="text-stone-500">Buffer cannot fetch images from this computer, so this post goes to Buffer as a draft. Download the image and attach it there.</p>
            ) : null}
            <div className="flex flex-wrap gap-2 pt-0.5">
              <a href={downloadUrl(attached)} className="btn-ghost px-2.5 py-1 text-xs">
                Download image
              </a>
              {editable ? (
                <>
                  <button type="button" className="btn-ghost px-2.5 py-1 text-xs" disabled={!visionReady || captioning} onClick={suggest}>
                    {captioning ? "Looking at the photo…" : "Suggest caption"}
                  </button>
                  <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setPanel(panel === "pick" ? null : "pick")}>
                    Change
                  </button>
                  <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setPanel(panel === "graphic" ? null : "graphic")}>
                    Make graphic
                  </button>
                  <button type="button" className="btn-ghost px-2.5 py-1 text-xs text-stone-500" onClick={() => attach(null, "Image removed.")}>
                    Remove
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setPanel(panel === "pick" ? null : "pick")}>
            Add image
          </button>
          <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setPanel(panel === "graphic" ? null : "graphic")}>
            Make graphic
          </button>
        </div>
      )}

      {captionError ? <p className="text-xs text-red-700">{captionError}</p> : null}
      {caption ? <CaptionPanel result={caption} onUse={useCaption} onDiscard={() => setCaption(null)} /> : null}

      {panel === "pick" ? (
        <div className="space-y-2 rounded-xl bg-stone-50 p-3">
          {media.length ? (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {media.map((item) => (
                <li key={item.id}>
                  <button type="button" className={`block w-full rounded-lg ring-2 ${item.id === post.mediaId ? "ring-brand-500" : "ring-transparent hover:ring-stone-300"}`} onClick={() => attach(item, "Image attached.")}>
                    <MediaThumb item={item} className="aspect-square" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-stone-500">The library is empty. Upload a photo from an event.</p>
          )}
          <button type="button" className="text-xs font-semibold text-brand-700 hover:underline" onClick={() => setPanel("upload")}>
            Upload a new photo
          </button>
        </div>
      ) : null}
      {panel === "upload" ? <UploadForm onUploaded={(item) => void attach(item, "Photo uploaded and attached.")} /> : null}
      {panel === "graphic" ? (
        <GraphicMaker
          post={post}
          photos={media.filter((item) => item.kind === "photo")}
          defaultPhotoId={attached?.kind === "photo" ? attached.id : attached?.graphic?.photoId}
          onMade={(item) => attach(item, "Graphic made and attached.")}
        />
      ) : null}
    </div>
  );
}

function CaptionPanel({ result, onUse, onDiscard }: { result: CaptionResult; onUse: () => void; onDiscard: () => void }) {
  const { suggestion, checks } = result;
  return (
    <div className="space-y-2 rounded-xl bg-sky-50/70 p-3 text-xs ring-1 ring-sky-100">
      <p className="text-stone-600">
        <span className="font-semibold text-stone-700">In the photo: </span>
        {suggestion.photoDescription}
      </p>
      <p className="whitespace-pre-wrap rounded-lg bg-white p-2.5 text-sm leading-relaxed text-stone-800">{suggestion.body}</p>
      <p className="text-stone-600">
        <span className="font-semibold text-stone-700">Alt text: </span>
        {suggestion.altText}
      </p>
      {suggestion.leftOut.length ? <p className="text-stone-500">Left out (no source backs it): {suggestion.leftOut.join("; ")}</p> : null}
      {suggestion.unsupportedNumbers.length ? (
        <p className="rounded-md bg-red-50 px-2 py-1 text-red-800">Numbers not in the sources: {suggestion.unsupportedNumbers.join(", ")}. Remove them unless a source backs them.</p>
      ) : null}
      {[...checks.blocking, ...checks.warnings].length ? (
        <ul className="space-y-0.5 text-amber-900">
          {[...checks.blocking, ...checks.warnings].map((line) => (
            <li key={line}>• {line}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <button type="button" className="btn px-3 py-1 text-xs" onClick={onUse}>
          Use this caption
        </button>
        <button type="button" className="btn-ghost px-3 py-1 text-xs" onClick={onDiscard}>
          Discard
        </button>
      </div>
    </div>
  );
}

function GraphicMaker({ post, photos, defaultPhotoId, onMade }: { post: QueuePost; photos: MediaItem[]; defaultPhotoId?: string; onMade: (item: MediaItem) => unknown }) {
  const [template, setTemplate] = useState<GraphicTemplate>(photos.length ? "photo-overlay" : "solid");
  const [size, setSize] = useState<GraphicSize>("square");
  const [headline, setHeadline] = useState(post.title.slice(0, 110));
  const [photoId, setPhotoId] = useState(defaultPhotoId ?? photos[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needsPhoto = templateNeedsPhoto(template);

  async function make() {
    setBusy(true);
    setError("");
    try {
      const { item } = await sendJson<{ item: MediaItem }>("/api/media/graphic", "POST", { template, size, headline, ...(needsPhoto ? { photoId } : {}) });
      await onMade(item);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not make the graphic");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2.5 rounded-xl bg-stone-50 p-3 text-sm">
      <div className="flex flex-wrap gap-2">
        <select className="input w-auto" value={template} onChange={(e) => setTemplate(e.target.value as GraphicTemplate)}>
          {GRAPHIC_TEMPLATES.map((value) => (
            <option key={value} value={value} disabled={templateNeedsPhoto(value) && !photos.length}>
              {TEMPLATE_LABEL[value]}
            </option>
          ))}
        </select>
        <select className="input w-auto" value={size} onChange={(e) => setSize(e.target.value as GraphicSize)}>
          {(Object.keys(GRAPHIC_SIZES) as GraphicSize[]).map((value) => (
            <option key={value} value={value}>
              {GRAPHIC_SIZES[value].label}
            </option>
          ))}
        </select>
      </div>
      <input className="input" value={headline} maxLength={110} onChange={(e) => setHeadline(e.target.value)} placeholder="Headline on the graphic" />
      {needsPhoto ? (
        photos.length ? (
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {photos.map((item) => (
              <li key={item.id}>
                <button type="button" className={`block w-full rounded-lg ring-2 ${item.id === photoId ? "ring-brand-500" : "ring-transparent hover:ring-stone-300"}`} onClick={() => setPhotoId(item.id)}>
                  <MediaThumb item={item} className="aspect-square" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-stone-500">Upload a photo first, or use the solid colour template.</p>
        )
      ) : null}
      <p className="text-xs text-stone-500">The graphic shows the candidate&apos;s name, the alias, your headline and the campaign line. Colours are set in Settings.</p>
      {error ? <p className="text-xs text-red-700">{error}</p> : null}
      <button type="button" className="btn" disabled={busy || !headline.trim() || (needsPhoto && !photoId)} onClick={make}>
        {busy ? "Making the graphic…" : "Make and attach"}
      </button>
    </div>
  );
}
