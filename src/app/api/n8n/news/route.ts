import { connection } from "next/server";
import { z } from "zod";
import { fail, readBody } from "@/lib/outreach/http";
import { n8nAuth } from "@/lib/outreach/n8n-auth";
import { ingestNews } from "@/lib/outreach/store";
import { isHttpUrl, stripHtml } from "@/lib/outreach/urls";
import { RELEVANCE } from "@/lib/outreach/types";

const itemSchema = z
  .object({
    url: z.string().refine(isHttpUrl, "url must be http(s)"),
    title: z.string().min(1).max(400).transform(stripHtml),
    source: z.string().max(120).default("").transform(stripHtml),
    publishedAt: z
      .string()
      .optional()
      .transform((value) => (value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : undefined)),
    summary: z.string().max(1500).optional().transform((value) => (value ? stripHtml(value) : undefined)),
    relevance: z.enum(RELEVANCE).optional().catch(undefined),
    issueTags: z.array(z.string().max(40)).max(6).default([]).catch([]),
    query: z.string().max(200).optional(),
  })
  .strip();

const bodySchema = z.object({
  runId: z.string().max(80).optional(),
  items: z.array(itemSchema).max(300),
  brief: z.object({ text: z.string().max(6000), date: z.string().max(20) }).optional().catch(undefined),
});

export async function POST(request: Request) {
  await connection();
  const denied = n8nAuth(request);
  if (denied) return denied;
  const parsed = bodySchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    const result = await ingestNews({ items: parsed.data.items, brief: parsed.data.brief, origin: "n8n", runId: parsed.data.runId });
    return Response.json({ added: result.added, duplicates: result.duplicates, briefId: result.briefId ?? null });
  } catch (error) {
    return fail(error, 500);
  }
}
