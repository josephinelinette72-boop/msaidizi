import type { ConsoleSettings } from "@/lib/types";
import { PLAN_SLOTS, type PlanSlot, type QueuePost } from "@/lib/outreach/types";

export { PLAN_SLOTS, type PlanSlot };

export const SLOT_LABEL: Record<PlanSlot, string> = { morning: "Morning", evening: "Evening" };

/** Older plan posts (one a day, no slot) are treated as the evening slot. */
export function slotOf(post: Pick<QueuePost, "slot">): PlanSlot {
  return post.slot === "morning" ? "morning" : "evening";
}

export function slotKey(day: string, slot: PlanSlot) {
  return `${day}:${slot}`;
}

/** Occupied day+slot keys for plan posts that are still in the week (not rejected). */
export function takenSlots(posts: QueuePost[], exceptId?: string): Set<string> {
  const taken = new Set<string>();
  for (const post of posts) {
    if (post.origin !== "plan" || post.status === "rejected" || !post.plannedFor) continue;
    if (exceptId && post.id === exceptId) continue;
    taken.add(slotKey(post.plannedFor, slotOf(post)));
  }
  return taken;
}

export function timeForSlot(slot: PlanSlot, settings: Pick<ConsoleSettings, "morningTime" | "eveningTime">) {
  const raw = slot === "morning" ? settings.morningTime : settings.eveningTime;
  const fallback = slot === "morning" ? "08:00" : "18:00";
  return /^\d{2}:\d{2}$/.test(raw) ? raw : fallback;
}
