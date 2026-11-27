import { connection } from "next/server";
import { z } from "zod";
import { describeError } from "@/lib/errors";
import { confirmProposal, proposalError } from "@/lib/proposals";
import { formatIssues } from "@/lib/schemas";

const bodySchema = z.object({
  proposalId: z.string().min(1),
  edits: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: Request) {
  await connection();
  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: formatIssues(parsed.error) }, { status: 400 });
  try {
    return Response.json(await confirmProposal(parsed.data.proposalId, parsed.data.edits));
  } catch (error) {
    const known = proposalError(error);
    if (known) return Response.json({ error: known.message }, { status: known.status });
    return Response.json({ error: describeError(error) }, { status: 400 });
  }
}
