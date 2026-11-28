import { connection } from "next/server";
import { z } from "zod";
import { fail, readBody } from "@/lib/outreach/http";
import { approvePost, markSentManually, rejectPost, reopenPost } from "@/lib/outreach/queue";

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), confirmedChecked: z.boolean() }).strict(),
  z.object({ action: z.literal("reject") }).strict(),
  z.object({ action: z.literal("reopen") }).strict(),
  z.object({ action: z.literal("mark_sent") }).strict(),
]);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  const parsed = bodySchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    const body = parsed.data;
    const post =
      body.action === "approve"
        ? await approvePost(id, body.confirmedChecked)
        : body.action === "reject"
          ? await rejectPost(id)
          : body.action === "reopen"
            ? await reopenPost(id)
            : await markSentManually(id);
    return Response.json({ post });
  } catch (error) {
    return fail(error);
  }
}
