import { connection } from "next/server";
import { claimOutbox } from "@/lib/outreach/drafts";
import { fail } from "@/lib/outreach/http";
import { n8nAuth } from "@/lib/outreach/n8n-auth";

// Only approved drafts ever appear here. Each is re-checked against the guardrails at fetch time.
export async function GET(request: Request) {
  await connection();
  const denied = n8nAuth(request);
  if (denied) return denied;
  try {
    return Response.json({ posts: await claimOutbox() });
  } catch (error) {
    return fail(error, 500);
  }
}
