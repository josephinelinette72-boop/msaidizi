import { connection } from "next/server";
import { llmFailureResponse } from "@/lib/errors";
import { proposeWeek } from "@/lib/outreach/generate";

export async function POST() {
  await connection();
  try {
    const result = await proposeWeek();
    return Response.json({ added: result.added.length, skipped: result.skipped });
  } catch (error) {
    return llmFailureResponse("week plan", error);
  }
}
