import { connection } from "next/server";
import { z } from "zod";
import { llmFailureResponse } from "@/lib/errors";
import { draftFromNews } from "@/lib/outreach/generate";
import { fail, readBody } from "@/lib/outreach/http";

const bodySchema = z.object({ angle: z.string().max(400).optional() }).strict();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  const parsed = bodySchema.safeParse((await readBody(request)) ?? {});
  if (!parsed.success) return fail(parsed.error);
  try {
    return Response.json({ post: await draftFromNews({ newsItemId: id, angle: parsed.data.angle }) });
  } catch (error) {
    return llmFailureResponse("draft from news", error);
  }
}
