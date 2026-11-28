import { connection } from "next/server";
import { z } from "zod";
import { fail, readBody } from "@/lib/outreach/http";
import { ingestNews } from "@/lib/outreach/store";
import { isHttpUrl, stripHtml } from "@/lib/outreach/urls";

const bodySchema = z
  .object({
    url: z.string().trim().refine(isHttpUrl, "Enter the article's full web address (https://…)"),
    title: z.string().trim().min(3).max(400).transform(stripHtml),
    source: z.string().trim().max(120).default(""),
    summary: z.string().trim().max(1500).optional(),
  })
  .strict();

/** Add a real article by hand, for news the daily feed missed. */
export async function POST(request: Request) {
  await connection();
  const parsed = bodySchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  const result = await ingestNews({ items: [{ ...parsed.data, summary: parsed.data.summary || undefined }], origin: "manual" });
  if (!result.added) return fail(new Error("That article is already in the feed."), 409);
  return Response.json({ item: result.items[0] });
}
