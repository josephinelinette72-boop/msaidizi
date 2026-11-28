import "server-only";
import { z } from "zod";
import { getProfile, getSettings } from "@/lib/store";
import { eatStamp } from "@/lib/time";
import { checkOutreachText, composeFinalText, type OutreachCheck } from "@/lib/outreach/guardrails";
import { slotKey, slotOf, takenSlots, timeForSlot } from "@/lib/outreach/slots";
import { listQueue, resolveSources, saveQueue, withLock } from "@/lib/outreach/store";
import { getMedia, listMedia, publicMediaUrl } from "@/lib/media/store";
import type { MediaItem } from "@/lib/media/types";
import { PLAN_SLOTS, type PlanSlot, type QueuePost } from "@/lib/outreach/types";

const MAX_ATTEMPTS = 3;
const CLAIM_MS = 60 * 60 * 1000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const editSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    body: z.string().trim().min(1).max(2000).optional(),
    sourceUrls: z.array(z.string()).min(1, "Cite at least one source.").optional(),
    plannedFor: z.string().regex(DAY).nullable().optional(),
    slot: z.enum(PLAN_SLOTS).nullable().optional(),
    mediaId: z.uuid().nullable().optional(),
    altText: z.string().trim().max(250).nullable().optional(),
  })
  .strict();

export type PostEdit = z.infer<typeof editSchema>;

export interface CheckedPost extends QueuePost {
  checks: OutreachCheck;
  finalText: string;
}

async function validateSources(urls: string[]) {
  const { ok, unknown } = await resolveSources(urls);
  if (unknown.length) throw new Error(`Source not on record: ${unknown[0]}. Only ingested news and imported research can be cited.`);
  if (!ok.length) throw new Error("Cite at least one source.");
  return ok;
}

/** Image checks on top of the text checks. Consent is confirmed at upload; this keeps it visible at review. */
export function mediaChecks(post: Pick<QueuePost, "mediaId" | "altText">, media: MediaItem | undefined): { blocking: string[]; warnings: string[] } {
  if (!post.mediaId) return { blocking: [], warnings: [] };
  if (!media) return { blocking: ["The attached image is no longer in the library. Remove it or pick another."], warnings: [] };
  const blocking: string[] = [];
  const warnings: string[] = [];
  if (media.consent?.identifiablePeople !== true) blocking.push("The attached image has no consent record. Upload it again and confirm consent.");
  if (media.consent?.childrenPresent) {
    if (!media.consent.guardianConsent) blocking.push("The attached photo shows children and has no guardian consent.");
    else warnings.push("The photo shows children. A guardian's consent was confirmed at upload. Do not name or describe any child.");
  }
  if (!post.altText?.trim()) warnings.push("Add alt text for the image (Suggest caption writes one).");
  return { blocking, warnings };
}

export async function checkPost(
  post: Pick<QueuePost, "body" | "sourceUrls"> & Partial<Pick<QueuePost, "mediaId" | "altText">>,
  media?: MediaItem[],
): Promise<{ checks: OutreachCheck; finalText: string }> {
  const profile = await getProfile();
  if (!profile.candidateName) {
    return { checks: { blocking: ["Import the candidate profile in Settings first."], warnings: [], ok: false }, finalText: post.body };
  }
  const finalText = composeFinalText({ body: post.body, sourceUrls: post.sourceUrls, candidateName: profile.candidateName });
  const checks = checkOutreachText(finalText, profile, post.body);
  if (!post.mediaId) return { checks, finalText };
  const item = (media ?? (await listMedia())).find((entry) => entry.id === post.mediaId);
  const extra = mediaChecks(post, item);
  // Text printed on a graphic goes out under the campaign's name too, so it gets the same checks.
  if (item?.graphic?.headline) {
    for (const line of checkOutreachText(item.graphic.headline, profile).blocking) extra.blocking.push(`Graphic text: ${line}`);
  }
  const blocking = [...checks.blocking, ...extra.blocking];
  return { checks: { ...checks, blocking, warnings: [...checks.warnings, ...extra.warnings], ok: blocking.length === 0 }, finalText };
}

export async function listChecked(): Promise<CheckedPost[]> {
  const [items, media] = await Promise.all([listQueue(), listMedia()]);
  return Promise.all(items.map(async (item) => ({ ...item, ...(await checkPost(item, media)) })));
}

async function mutate(id: string, fn: (post: QueuePost) => QueuePost | Promise<QueuePost>): Promise<QueuePost> {
  return withLock(async () => {
    const items = await listQueue();
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Post not found");
    items[index] = { ...(await fn(items[index])), updatedAt: new Date().toISOString() };
    await saveQueue(items);
    return items[index];
  });
}

export async function addPosts(posts: QueuePost[]) {
  await withLock(async () => saveQueue([...posts, ...(await listQueue())]));
}

/** Editing the text sends an approved post back to pending. Approval never carries over to new words. */
export async function editPost(id: string, patch: PostEdit): Promise<QueuePost> {
  const sourceUrls = patch.sourceUrls ? await validateSources(patch.sourceUrls) : undefined;
  if (patch.mediaId && !(await getMedia(patch.mediaId))) throw new Error("That image is no longer in the library.");
  return mutate(id, async (current) => {
    if (current.status === "sent") throw new Error("Already sent to Buffer. Edit it in Buffer instead.");
    const next: QueuePost = {
      ...current,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.body !== undefined ? { body: patch.body } : {}),
      ...(sourceUrls ? { sourceUrls } : {}),
      ...(patch.plannedFor !== undefined ? { plannedFor: patch.plannedFor ?? undefined } : {}),
      ...(patch.slot !== undefined ? { slot: patch.slot ?? undefined } : {}),
      ...(patch.mediaId !== undefined ? { mediaId: patch.mediaId ?? undefined } : {}),
      ...(patch.altText !== undefined ? { altText: patch.altText || undefined } : {}),
    };
    if (!next.mediaId) next.altText = undefined;
    if (next.origin === "plan" && next.plannedFor) {
      const taken = takenSlots(await listQueue(), current.id);
      if (taken.has(slotKey(next.plannedFor, slotOf(next)))) {
        throw new Error("That day already has a post in this slot. Each day has only a morning and an evening post.");
      }
    }
    const changed = ["title", "body", "plannedFor", "slot", "mediaId", "altText"].some((key) => next[key as keyof QueuePost] !== current[key as keyof QueuePost]) ||
      JSON.stringify(next.sourceUrls) !== JSON.stringify(current.sourceUrls);
    if (changed && current.status !== "pending") {
      return { ...next, status: "pending", approvedAt: undefined, claimedAt: undefined, pushAttempts: 0, lastError: undefined };
    }
    return next;
  });
}

/**
 * The only way a post becomes approved. Called from the signed-in console, never from the n8n token routes.
 * A person must confirm they checked the claims against the cited sources.
 */
export async function approvePost(id: string, confirmedChecked: boolean): Promise<QueuePost> {
  if (confirmedChecked !== true) throw new Error("Confirm that you checked every claim against its source.");
  return mutate(id, async (post) => {
    if (post.status !== "pending") throw new Error(`Only a pending post can be approved (this one is ${post.status}).`);
    await validateSources(post.sourceUrls);
    const { checks } = await checkPost(post);
    if (!checks.ok) throw new Error(checks.blocking.join(" "));
    return { ...post, status: "approved", approvedAt: new Date().toISOString(), claimedAt: undefined, pushAttempts: 0, lastError: undefined };
  });
}

export const rejectPost = (id: string) =>
  mutate(id, (post) => {
    if (post.status === "sent") throw new Error("Already sent to Buffer.");
    return { ...post, status: "rejected", approvedAt: undefined, claimedAt: undefined };
  });

export const reopenPost = (id: string) =>
  mutate(id, (post) => {
    if (post.status !== "approved" && post.status !== "rejected") throw new Error("Only an approved or rejected post can go back to pending.");
    return { ...post, status: "pending", approvedAt: undefined, claimedAt: undefined, pushAttempts: 0, lastError: undefined };
  });

export const markSentManually = (id: string) =>
  mutate(id, (post) => {
    if (post.status !== "approved") throw new Error("Only an approved post can be marked as posted.");
    return { ...post, status: "sent", sentManually: true, sentAt: new Date().toISOString(), claimedAt: undefined };
  });

export async function deletePost(id: string) {
  await withLock(async () => {
    const items = await listQueue();
    const post = items.find((item) => item.id === id);
    if (!post) throw new Error("Post not found");
    if (post.status === "sent") throw new Error("Sent posts stay on record.");
    await saveQueue(items.filter((item) => item.id !== id));
  });
}

export interface OutboxPost {
  id: string;
  title: string;
  text: string;
  /** Buffer channel from Settings. null means n8n falls back to its own BUFFER_CHANNEL_ID. */
  channelId: string | null;
  mode: "draft" | "schedule";
  /** ISO time for scheduled posts. Only set in schedule mode, for a planned day still in the future. */
  dueAt: string | null;
  /** Public image link for Buffer's assets.image.url. null when the post has no image or no public URL is configured. */
  image: { url: string; altText: string } | null;
  /** Set when the post has an image that could not be linked: a person attaches it in Buffer before publishing. */
  imageNote: string | null;
}

export const MANUAL_IMAGE_NOTE =
  "This post has an image, but PUBLIC_MEDIA_BASE_URL is not set, so Buffer cannot fetch it. It goes in as a draft: download the image from the console and attach it in Buffer before publishing.";

function dueAtFor(plannedFor: string | undefined, slot: PlanSlot, settings: { morningTime: string; eveningTime: string }, now: number): string | null {
  if (!plannedFor) return null;
  const at = Date.parse(`${plannedFor}T${timeForSlot(slot, settings)}:00+03:00`);
  return Number.isNaN(at) || at <= now + 10 * 60 * 1000 ? null : new Date(at).toISOString();
}

/**
 * What n8n may push to Buffer: approved posts only, re-checked now, handed out once per hour,
 * at most three attempts. Anything that fails the guardrails is held back and the reason is saved.
 */
export async function claimOutbox(limit = 20): Promise<OutboxPost[]> {
  const now = Date.now();
  const settings = await getSettings();
  const media = await listMedia();
  return withLock(async () => {
    const items = await listQueue();
    const out: OutboxPost[] = [];
    const scheduledSlots = new Set<string>();
    let dirty = false;
    for (const [index, post] of items.entries()) {
      if (out.length >= limit) break;
      if (post.status !== "approved" || !post.approvedAt) continue;
      if (post.pushAttempts >= MAX_ATTEMPTS) continue;
      if (post.claimedAt && now - Date.parse(post.claimedAt) < CLAIM_MS) continue;
      const { checks, finalText } = await checkPost(post, media);
      const sources = await resolveSources(post.sourceUrls);
      if (!checks.ok || sources.unknown.length || !sources.ok.length) {
        items[index] = { ...post, lastError: `Held back: ${[...checks.blocking, ...(sources.unknown.length ? ["unknown source"] : [])].join(" ")}`, pushAttempts: MAX_ATTEMPTS };
        dirty = true;
        continue;
      }
      const slot = slotOf(post);
      const item = post.mediaId ? media.find((entry) => entry.id === post.mediaId) : undefined;
      const url = item ? publicMediaUrl(item) : null;
      // Without a public link Buffer cannot fetch the image. The post goes in as a draft so it never publishes without it.
      const canSchedule = settings.postingMode === "schedule" && !(item && !url);
      let dueAt = canSchedule ? dueAtFor(post.plannedFor, slot, settings, now) : null;
      // At most one scheduled post per day+slot (two a day). A colliding or untimed post goes in as a Buffer draft.
      if (dueAt && post.plannedFor) {
        const key = slotKey(post.plannedFor, slot);
        if (scheduledSlots.has(key)) dueAt = null;
        else scheduledSlots.add(key);
      }
      items[index] = { ...post, claimedAt: new Date().toISOString(), imageDelivery: item ? (url ? "attached" : "manual") : undefined };
      dirty = true;
      out.push({
        id: post.id,
        title: post.title,
        text: finalText,
        channelId: settings.bufferChannelId || null,
        // A post whose planned slot has passed (or has no day) goes in as a Buffer draft, never as an instant post.
        mode: dueAt ? "schedule" : "draft",
        dueAt,
        image: item && url ? { url, altText: post.altText?.trim() || "Photo from the campaign team" } : null,
        imageNote: item && !url ? MANUAL_IMAGE_NOTE : null,
      });
    }
    if (dirty) await saveQueue(items);
    return out;
  });
}

export async function recordPushResult(
  id: string,
  result: { ok: true; bufferPostId?: string; mode: "draft" | "schedule" } | { ok: false; error: string },
): Promise<QueuePost> {
  return mutate(id, (post) => {
    if (post.status !== "approved") throw new Error(`Post is ${post.status}, not approved.`);
    return result.ok
      ? { ...post, status: "sent", bufferPostId: result.bufferPostId, bufferMode: result.mode, sentAt: new Date().toISOString(), claimedAt: undefined, lastError: undefined }
      : { ...post, pushAttempts: post.pushAttempts + 1, lastError: result.error.slice(0, 500), claimedAt: undefined };
  });
}

export const todayEat = () => eatStamp(new Date()).date;
