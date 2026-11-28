import { connection } from "next/server";
import { hasApiKey } from "@/lib/agent/client";
import { describeError, missingKeyMessage } from "@/lib/errors";
import { generateSharePack } from "@/lib/outreach/generate";
import { fail } from "@/lib/outreach/http";

export const maxDuration = 120;

export async function POST() {
  await connection();
  try {
    if (!hasApiKey()) return Response.json({ error: missingKeyMessage() }, { status: 503 });
    return Response.json(await generateSharePack(), { status: 201 });
  } catch (error) {
    return fail(new Error(describeError(error)), 502);
  }
}
