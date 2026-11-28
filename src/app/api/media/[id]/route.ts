import { connection } from "next/server";
import { fail } from "@/lib/outreach/http";
import { deleteMedia } from "@/lib/media/store";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  try {
    await deleteMedia(id);
    return Response.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
