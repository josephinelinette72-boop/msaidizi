import { connection } from "next/server";
import { deleteDraft, draftInputSchema, updateDraft } from "@/lib/outreach/drafts";
import { fail, readBody } from "@/lib/outreach/http";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  const parsed = draftInputSchema.partial().safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    return Response.json({ item: await updateDraft(id, parsed.data) });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  try {
    await deleteDraft(id);
    return Response.json({ ok: true });
  } catch (error) {
    return fail(error, 404);
  }
}
