import { connection } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/store";
import { checkOutreachText, composeShareText } from "@/lib/outreach/guardrails";
import { fail, readBody } from "@/lib/outreach/http";
import { listSharePacks, saveSharePacks, withLock } from "@/lib/outreach/store";

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), confirmedChecked: z.boolean() }),
  z.object({ action: z.literal("unapprove") }),
  z.object({ action: z.literal("edit_item"), itemId: z.string(), text: z.string().trim().min(1).max(1200) }),
  z.object({ action: z.literal("remove_item"), itemId: z.string() }),
]);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  const parsed = bodySchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  const body = parsed.data;
  try {
    const profile = await getProfile();
    const pack = await withLock(async () => {
      const packs = await listSharePacks();
      const index = packs.findIndex((item) => item.id === id);
      if (index < 0) throw new Error("Share pack not found");
      const current = packs[index];
      let next = { ...current };
      if (body.action === "approve") {
        if (!body.confirmedChecked) throw new Error("Confirm that you checked every line against its source.");
        if (!profile.candidateName) throw new Error("Import the candidate profile first.");
        for (const item of [...current.posts, ...current.talkingPoints]) {
          const checks = await checkOutreachText(composeShareText({ text: item.text, sourceUrls: item.sourceUrls, candidateName: profile.candidateName }));
          if (!checks.ok) throw new Error(checks.blocking.join(" "));
        }
        next = { ...current, status: "approved", approvedAt: new Date().toISOString() };
      } else if (body.action === "unapprove") {
        next = { ...current, status: "draft", approvedAt: undefined };
      } else {
        const edit = (list: typeof current.posts) =>
          body.action === "edit_item" ? list.map((item) => (item.id === body.itemId ? { ...item, text: body.text } : item)) : list.filter((item) => item.id !== body.itemId);
        next = { ...current, posts: edit(current.posts), talkingPoints: edit(current.talkingPoints), status: "draft", approvedAt: undefined };
      }
      packs[index] = next;
      await saveSharePacks(packs);
      return next;
    });
    return Response.json({ item: pack });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  try {
    await withLock(async () => {
      const packs = await listSharePacks();
      if (!packs.some((item) => item.id === id)) throw new Error("Share pack not found");
      await saveSharePacks(packs.filter((item) => item.id !== id));
    });
    return Response.json({ ok: true });
  } catch (error) {
    return fail(error, 404);
  }
}
