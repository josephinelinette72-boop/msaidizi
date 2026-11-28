import { connection } from "next/server";
import { z } from "zod";
import { hasApiKey } from "@/lib/agent/client";
import { llmFailureResponse, unavailableResponse } from "@/lib/errors";
import { generateDraft } from "@/lib/outreach/generate";
import { fail, readBody } from "@/lib/outreach/http";

export const maxDuration = 120;

const bodySchema = z.object({ sourceIds: z.array(z.string()).min(1).max(6), angle: z.string().max(400).optional() }).strict();

export async function POST(request: Request) {
  await connection();
  const parsed = bodySchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    if (!hasApiKey()) return unavailableResponse("drafts/generate");
    return Response.json(await generateDraft(parsed.data), { status: 201 });
  } catch (error) {
    return llmFailureResponse("drafts/generate", error);
  }
}
