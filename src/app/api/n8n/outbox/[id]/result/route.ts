import { connection } from "next/server";
import { z } from "zod";
import { recordPushResult } from "@/lib/outreach/drafts";
import { fail, readBody } from "@/lib/outreach/http";
import { n8nAuth } from "@/lib/outreach/n8n-auth";

const bodySchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), bufferPostId: z.string().max(120).optional(), mode: z.enum(["draft", "schedule"]).default("draft") }),
  z.object({ ok: z.literal(false), error: z.string().max(1000) }),
]);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const denied = n8nAuth(request);
  if (denied) return denied;
  const { id } = await context.params;
  const parsed = bodySchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    const draft = await recordPushResult(id, parsed.data);
    return Response.json({ id: draft.id, status: draft.status });
  } catch (error) {
    return fail(error, 404);
  }
}
