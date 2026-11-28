import { connection } from "next/server";
import { z } from "zod";
import { runAgent } from "@/lib/agent/run";
import { hasApiKey } from "@/lib/agent/client";
import { llmFailureResponse, unavailableResponse } from "@/lib/errors";
import { formatIssues } from "@/lib/schemas";
import { AGENT_MODES } from "@/lib/types";

export const maxDuration = 300;

const bodySchema = z.object({
  chatId: z.string().min(1),
  mode: z.enum(AGENT_MODES).default("auto"),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string() }))
    .max(40),
});

export async function POST(request: Request) {
  await connection();
  try {
    if (!hasApiKey()) return unavailableResponse("agent");
  } catch (error) {
    return llmFailureResponse("agent", error, 503);
  }
  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: formatIssues(parsed.error) }, { status: 400 });
  try {
    return Response.json(await runAgent(parsed.data));
  } catch (error) {
    return llmFailureResponse("agent", error);
  }
}
