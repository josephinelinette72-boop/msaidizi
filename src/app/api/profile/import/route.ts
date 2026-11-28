import { connection } from "next/server";
import { z } from "zod";
import { fail, readBody } from "@/lib/outreach/http";
import { importResearch } from "@/lib/outreach/import-server";

const bodySchema = z.object({ markdown: z.string().min(10).max(400_000), sources: z.unknown().optional(), decisions: z.unknown().optional() }).strict();

export async function POST(request: Request) {
  await connection();
  const parsed = bodySchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    return Response.json(await importResearch({ markdown: parsed.data.markdown, sources: parsed.data.sources ?? [], decisions: parsed.data.decisions }));
  } catch (error) {
    return fail(error);
  }
}
