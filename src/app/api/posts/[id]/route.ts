import { connection } from "next/server";
import { fail, readBody } from "@/lib/outreach/http";
import { deletePost, editPost, editSchema } from "@/lib/outreach/queue";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  await connection();
  const { id } = await context.params;
  const parsed = editSchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    return Response.json({ post: await editPost(id, parsed.data) });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  await connection();
  const { id } = await context.params;
  try {
    await deletePost(id);
    return Response.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
