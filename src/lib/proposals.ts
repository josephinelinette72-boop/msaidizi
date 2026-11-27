import "server-only";
import { ZodError } from "zod";
import { checkCompliance } from "@/lib/compliance";
import { omitId } from "@/lib/omit-id";
import { INPUT_SCHEMAS, formatIssues } from "@/lib/schemas";
import {
  appendAudit,
  create,
  get,
  getProposal,
  removeProposal,
  update,
} from "@/lib/store";
import { eatStamp } from "@/lib/time";
import type { ComplianceResult, PendingProposal } from "@/lib/types";

export class ConfirmError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function editedPayload(payload: Record<string, unknown>, edits?: Record<string, unknown>) {
  const next: Record<string, unknown> = { ...payload, ...(edits ?? {}) };
  if (typeof next.scheduledFor === "string" && next.scheduledFor.trim() === "") delete next.scheduledFor;
  if ("id" in payload && payload.id) next.id = payload.id;
  return next;
}

export async function confirmProposal(proposalId: string, edits?: Record<string, unknown>) {
  const proposal = await getProposal(proposalId);
  if (!proposal) {
    throw new ConfirmError("That proposal expired or was already handled. Ask Msaidizi to draft it again.", 404);
  }
  const payload = editedPayload(proposal.payload, edits);
  let recordId = "";
  let compliance: ComplianceResult = proposal.compliance ?? { blocking: [], warnings: [] };

  if (proposal.kind === "post") {
    const parsed = INPUT_SCHEMAS.posts.parse(payload);
    if (parsed.status === "posted") {
      throw new ConfirmError("A person posts it. Record the numbers on the calendar after it is up.", 400);
    }
    compliance = await checkCompliance({
      text: `${parsed.title}\n${parsed.body}`,
      language: parsed.language,
      platform: parsed.platform,
      ward: parsed.targetWard,
    });
    if ((parsed.status === "approved" || parsed.status === "scheduled") && compliance.blocking.length) {
      throw new ConfirmError(compliance.blocking.join("; "), 400);
    }
    const saved = await create("posts", omitId(parsed));
    recordId = saved.id;
  } else if (proposal.kind === "case") {
    if (payload.consent !== true) {
      delete payload.contactName;
      delete payload.contactPhone;
      payload.consent = false;
    }
    const parsed = INPUT_SCHEMAS.cases.parse(payload);
    const saved = await create("cases", omitId(parsed));
    recordId = saved.id;
  } else if (proposal.kind === "case_update") {
    const id = String(proposal.payload.id ?? "");
    const existing = await get("cases", id);
    if (!existing) throw new ConfirmError("That case no longer exists.", 404);
    const appendNote = typeof payload.appendNote === "string" ? payload.appendNote.trim() : "";
    let notes = existing.notes;
    if (appendNote) {
      const line = `${eatStamp(new Date()).label}: ${appendNote}`;
      notes = notes ? `${notes}\n${line}` : line;
    }
    const merged = {
      ...existing,
      ...(typeof payload.status === "string" ? { status: payload.status } : {}),
      ...(payload.assignedTo !== undefined ? { assignedTo: payload.assignedTo } : {}),
      ...(notes !== undefined ? { notes } : {}),
      id,
    };
    const parsed = INPUT_SCHEMAS.cases.parse(merged);
    const saved = await update("cases", id, parsed);
    recordId = saved.id;
  } else if (proposal.kind === "event") {
    const parsed = INPUT_SCHEMAS.events.parse(payload);
    const saved = await create("events", omitId(parsed));
    recordId = saved.id;
  } else if (proposal.kind === "lesson") {
    const parsed = INPUT_SCHEMAS.lessons.parse(payload);
    const saved = await create("lessons", omitId(parsed));
    recordId = saved.id;
  } else {
    throw new ConfirmError("Unknown proposal.", 400);
  }

  await appendAudit({
    at: new Date().toISOString(),
    kind: proposal.kind,
    recordId,
    proposalId,
  });
  await removeProposal(proposalId);
  return { recordId, kind: proposal.kind, compliance };
}

export async function discardProposal(proposalId: string) {
  const proposal = await getProposal(proposalId);
  if (!proposal) throw new ConfirmError("That proposal is already gone.", 404);
  await removeProposal(proposalId);
  return { ok: true };
}

export function proposalError(error: unknown): { message: string; status: number } | null {
  if (error instanceof ConfirmError) return { message: error.message, status: error.status };
  if (error instanceof ZodError) return { message: formatIssues(error), status: 400 };
  return null;
}

export function emptyCompliance(): ComplianceResult {
  return { blocking: [], warnings: [] };
}

export type { PendingProposal };
