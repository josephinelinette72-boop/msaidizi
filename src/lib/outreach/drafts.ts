import "server-only";
import { randomUUID } from "crypto";
import { z } from "zod";
import { getProfile } from "@/lib/store";
import { isoDate } from "@/lib/schemas";
import { checkOutreachText, composeFinalText, type OutreachCheck } from "@/lib/outreach/guardrails";
import { listDrafts, resolveSources, saveDrafts, withLock } from "@/lib/outreach/store";
import type { OutreachDraft } from "@/lib/outreach/types";

export const draftInputSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    body: z.string().trim().min(1).max(2000),
    sourceUrls: z.array(z.string()).min(1, "Cite at least one source from the News brief or the research."),
    scheduledFor: isoDate.optional(),
  })
  .strict();

export type DraftInput = z.infer<typeof draftInputSchema>;

const MAX_ATTEMPTS = 3;
const CLAIM_MS = 60 * 60 * 1000;

async function validateSources(urls: string[]) {
  const { ok, unknown } = await resolveSources(urls);
  if (unknown.length) {
    throw new Error(`Source not recognised: ${unknown[0]}. Add it first as a news item (News brief page) so it is on record.`);
  }
  if (!ok.length) throw new Error("Cite at least one source.");
  return ok;
}

export async function checkDraft(draft: Pick<OutreachDraft, "body" | "sourceUrls">): Promise<OutreachCheck & { finalText: string }> {
  const profile = await getProfile();
  if (!profile.candidateName) {
    return { blocking: ["Import the candidate profile first (it supplies the name for the disclosure line)."], warnings: [], ok: false, finalText: draft.body };
  }
  const finalText = composeFinalText({ body: draft.body, sourceUrls: draft.sourceUrls, candidateName: profile.candidateName });
  const checks = await checkOutreachText(finalText);
  return { ...checks, finalText };
}

export async function createDraft(input: DraftInput, origin: "human" | "ai" = "human"): Promise<OutreachDraft> {
  const sourceUrls = await validateSources(input.sourceUrls);
  const now = new Date().toISOString();
  const draft: OutreachDraft = {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    title: input.title,
    body: input.body,
    sourceUrls,
    status: "draft",
    origin,
    scheduledFor: input.scheduledFor,
    pushAttempts: 0,
  };
  await withLock(async () => saveDrafts([draft, ...(await listDrafts())]));
  return draft;
}

/** Editing anything that changes the text sends an approved draft back to draft. Approval never carries over. */
export async function updateDraft(id: string, patch: Partial<DraftInput>): Promise<OutreachDraft> {
  const sourceUrls = patch.sourceUrls ? await validateSources(patch.sourceUrls) : undefined;
  return withLock(async () => {
    const items = await listDrafts();
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Draft not found");
    const current = items[index];
    if (current.status === "sent_to_buffer") throw new Error("This draft was already sent to Buffer. Write a new draft instead.");
    const next: OutreachDraft = {
      ...current,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.body !== undefined ? { body: patch.body } : {}),
      ...(sourceUrls ? { sourceUrls } : {}),
      ...("scheduledFor" in patch ? { scheduledFor: patch.scheduledFor } : {}),
      updatedAt: new Date().toISOString(),
    };
    const changed = next.body !== current.body || next.title !== current.title || next.scheduledFor !== current.scheduledFor || JSON.stringify(next.sourceUrls) !== JSON.stringify(current.sourceUrls);
    if (changed && current.status === "approved") {
      next.status = "draft";
      next.approvedAt = undefined;
      next.claimedAt = undefined;
      next.pushAttempts = 0;
      next.lastError = undefined;
    }
    items[index] = next;
    await saveDrafts(items);
    return next;
  });
}

export async function deleteDraft(id: string) {
  await withLock(async () => {
    const items = await listDrafts();
    if (!items.some((item) => item.id === id)) throw new Error("Draft not found");
    await saveDrafts(items.filter((item) => item.id !== id));
  });
}

/**
 * The only way a draft becomes approved. Called from the signed-in console, never from the n8n token routes.
 * A person must confirm they checked the claims against the cited sources.
 */
export async function approveDraft(id: string, confirmedChecked: boolean): Promise<OutreachDraft> {
  if (confirmedChecked !== true) throw new Error("Confirm that you checked every claim against the cited sources.");
  return withLock(async () => {
    const items = await listDrafts();
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Draft not found");
    const draft = items[index];
    if (draft.status !== "draft") throw new Error(`Only a draft can be approved (this one is ${draft.status}).`);
    await validateSources(draft.sourceUrls);
    const checks = await checkDraft(draft);
    if (!checks.ok) throw new Error(checks.blocking.join(" "));
    items[index] = {
      ...draft,
      status: "approved",
      approvedAt: new Date().toISOString(),
      claimedAt: undefined,
      pushAttempts: 0,
      lastError: undefined,
    };
    await saveDrafts(items);
    return items[index];
  });
}

export async function unapproveDraft(id: string): Promise<OutreachDraft> {
  return withLock(async () => {
    const items = await listDrafts();
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Draft not found");
    if (items[index].status !== "approved") throw new Error("Only an approved draft can be pulled back.");
    items[index] = { ...items[index], status: "draft", approvedAt: undefined, claimedAt: undefined };
    await saveDrafts(items);
    return items[index];
  });
}

export async function markSentManually(id: string): Promise<OutreachDraft> {
  return withLock(async () => {
    const items = await listDrafts();
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Draft not found");
    if (items[index].status !== "approved") throw new Error("Only an approved draft can be marked as sent.");
    items[index] = { ...items[index], status: "sent_to_buffer", sentManually: true, sentAt: new Date().toISOString(), claimedAt: undefined };
    await saveDrafts(items);
    return items[index];
  });
}

export interface OutboxPost {
  id: string;
  title: string;
  text: string;
  scheduledFor?: string;
}

/**
 * What n8n may push to Buffer: approved drafts only, re-checked now, handed out once per hour,
 * at most three attempts. Anything that fails the guardrails is held back and the reason is saved.
 */
export async function claimOutbox(limit = 10): Promise<OutboxPost[]> {
  const now = Date.now();
  return withLock(async () => {
    const items = await listDrafts();
    const out: OutboxPost[] = [];
    let dirty = false;
    for (const [index, draft] of items.entries()) {
      if (out.length >= limit) break;
      if (draft.status !== "approved" || !draft.approvedAt) continue;
      if (draft.pushAttempts >= MAX_ATTEMPTS) continue;
      if (draft.claimedAt && now - Date.parse(draft.claimedAt) < CLAIM_MS) continue;
      const checks = await checkDraft(draft);
      const sources = await resolveSources(draft.sourceUrls);
      if (!checks.ok || sources.unknown.length || !sources.ok.length) {
        items[index] = { ...draft, lastError: `Held back: ${[...checks.blocking, ...(sources.unknown.length ? ["unknown source"] : [])].join(" ")}`, pushAttempts: MAX_ATTEMPTS };
        dirty = true;
        continue;
      }
      items[index] = { ...draft, claimedAt: new Date().toISOString() };
      dirty = true;
      out.push({ id: draft.id, title: draft.title, text: checks.finalText, scheduledFor: draft.scheduledFor });
    }
    if (dirty) await saveDrafts(items);
    return out;
  });
}

export async function recordPushResult(
  id: string,
  result: { ok: true; bufferPostId?: string; mode: "draft" | "schedule" } | { ok: false; error: string },
): Promise<OutreachDraft> {
  return withLock(async () => {
    const items = await listDrafts();
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Draft not found");
    const draft = items[index];
    if (draft.status !== "approved") throw new Error(`Draft is ${draft.status}, not approved.`);
    items[index] = result.ok
      ? { ...draft, status: "sent_to_buffer", bufferPostId: result.bufferPostId, bufferMode: result.mode, sentAt: new Date().toISOString(), claimedAt: undefined, lastError: undefined }
      : { ...draft, pushAttempts: draft.pushAttempts + 1, lastError: result.error.slice(0, 500), claimedAt: undefined };
    await saveDrafts(items);
    return items[index];
  });
}
