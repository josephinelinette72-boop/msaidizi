import { connection } from "next/server";
import { hasApiKey } from "@/lib/agent/client";
import { llmFailureResponse, unavailableResponse } from "@/lib/errors";
import { generateSharePack } from "@/lib/outreach/generate";

export const maxDuration = 120;

export async function POST() {
  await connection();
  try {
    if (!hasApiKey()) return unavailableResponse("sharepacks/generate");
    return Response.json(await generateSharePack(), { status: 201 });
  } catch (error) {
    return llmFailureResponse("sharepacks/generate", error);
  }
}
