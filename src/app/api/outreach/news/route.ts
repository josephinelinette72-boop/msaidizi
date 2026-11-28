import { connection } from "next/server";
import { z } from "zod";
import { fail, readBody } from "@/lib/outreach/http";
import { ingestNews, listBriefs, listNews } from "@/lib/outreach/store";
import { isHttpUrl, stripHtml } from "@/lib/outreach/urls";

export async function GET() {
  await connection();
  const [items, briefs] = await Promise.all([listNews(), listBriefs()]);
  return Response.json({ items, briefs });
}

const manualSchema = z
  .object({
    url: z.string().refine(isHttpUrl, "Paste the full article link (https://…)"),
    title: z.string().trim().min(3).max(300).transform(stripHtml),
    source: z.string().trim().max(120).default(""),
    publishedAt: z.string().optional(),
    summary: z.string().trim().max(1500).optional(),
  })
  .strict();

// A person adds a real article they found. It becomes a citable source, flagged origin: "manual".
export async function POST(request: Request) {
  await connection();
  const parsed = manualSchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    const { publishedAt, summary, ...rest } = parsed.data;
    const result = await ingestNews({
      items: [{ ...rest, publishedAt: publishedAt && !Number.isNaN(Date.parse(publishedAt)) ? new Date(publishedAt).toISOString() : undefined, summary: summary || undefined }],
      origin: "manual",
    });
    if (!result.added) return Response.json({ error: "That article is already in the news list." }, { status: 409 });
    return Response.json({ item: result.items[0] }, { status: 201 });
  } catch (error) {
    return fail(error);
  }
}
