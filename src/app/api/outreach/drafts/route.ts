import { connection } from "next/server";
import { checkDraft, createDraft, draftInputSchema } from "@/lib/outreach/drafts";
import { fail, readBody } from "@/lib/outreach/http";
import { knownSources, listDrafts } from "@/lib/outreach/store";

export async function GET() {
  await connection();
  const [drafts, known] = await Promise.all([listDrafts(), knownSources()]);
  const items = await Promise.all(
    drafts.map(async (draft) => {
      const checks = draft.status === "sent_to_buffer" ? null : await checkDraft(draft);
      return { ...draft, checks: checks ? { blocking: checks.blocking, warnings: checks.warnings, finalText: checks.finalText } : null };
    }),
  );
  return Response.json({
    items,
    sources: [...known.values()].map((source) => ({ url: source.url, title: source.title, kind: source.kind })),
  });
}

export async function POST(request: Request) {
  await connection();
  const parsed = draftInputSchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    return Response.json({ item: await createDraft(parsed.data, "human") }, { status: 201 });
  } catch (error) {
    return fail(error);
  }
}
