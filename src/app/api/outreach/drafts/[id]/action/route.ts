import { connection } from "next/server";
import { z } from "zod";
import { approveDraft, markSentManually, unapproveDraft } from "@/lib/outreach/drafts";
import { fail, readBody } from "@/lib/outreach/http";

const bodySchema = z
  .object({
    action: z.enum(["approve", "unapprove", "mark_sent_manually"]),
    confirmedChecked: z.boolean().optional(),
  })
  .strict();

// Approval happens here, behind the console password, by a person who ticked the checkbox.
// The n8n token cannot reach this route.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  const parsed = bodySchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    const item =
      parsed.data.action === "approve"
        ? await approveDraft(id, parsed.data.confirmedChecked === true)
        : parsed.data.action === "unapprove"
          ? await unapproveDraft(id)
          : await markSentManually(id);
    return Response.json({ item });
  } catch (error) {
    return fail(error);
  }
}
