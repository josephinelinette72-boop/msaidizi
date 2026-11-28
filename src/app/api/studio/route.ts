import { connection } from "next/server";
import { runStudio, studioRequestSchema } from "@/lib/agent/studio";
import { hasApiKey } from "@/lib/agent/client";
import { llmFailureResponse, unavailableResponse } from "@/lib/errors";
import { formatIssues } from "@/lib/schemas";

export const maxDuration = 300;

export async function POST(request: Request) {
  await connection();
  try {
    if (!hasApiKey()) return unavailableResponse("studio");
  } catch (error) {
    return llmFailureResponse("studio", error, 503);
  }
  const body = await request.json().catch(() => null);
  const parsed = studioRequestSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: formatIssues(parsed.error) }, { status: 400 });
  try {
    return Response.json(await runStudio(parsed.data));
  } catch (error) {
    return llmFailureResponse("studio", error);
  }
}
