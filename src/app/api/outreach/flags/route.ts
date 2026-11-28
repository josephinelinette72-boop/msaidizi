import { connection } from "next/server";
import { z } from "zod";
import { hasApiKey } from "@/lib/agent/client";
import { describeError, missingKeyMessage } from "@/lib/errors";
import { flagComments } from "@/lib/outreach/generate";
import { fail, readBody } from "@/lib/outreach/http";
import { listFlags, saveFlags, withLock } from "@/lib/outreach/store";
import { FLAG_STATUSES } from "@/lib/outreach/types";

export const maxDuration = 120;

export async function GET() {
  await connection();
  return Response.json({ items: await listFlags() });
}

const analyseSchema = z.object({ comments: z.array(z.string().max(2000)).min(1).max(50) }).strict();

export async function POST(request: Request) {
  await connection();
  const parsed = analyseSchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    if (!hasApiKey()) return Response.json({ error: missingKeyMessage() }, { status: 503 });
    const result = await flagComments(parsed.data.comments);
    return Response.json({ items: result.records }, { status: 201 });
  } catch (error) {
    return fail(new Error(describeError(error)), 502);
  }
}

const patchSchema = z.object({ id: z.string(), status: z.enum(FLAG_STATUSES) }).strict();

export async function PATCH(request: Request) {
  await connection();
  const parsed = patchSchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    const item = await withLock(async () => {
      const items = await listFlags();
      const index = items.findIndex((entry) => entry.id === parsed.data.id);
      if (index < 0) throw new Error("Not found");
      items[index] = { ...items[index], status: parsed.data.status };
      await saveFlags(items);
      return items[index];
    });
    return Response.json({ item });
  } catch (error) {
    return fail(error, 404);
  }
}

export async function DELETE(request: Request) {
  await connection();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  try {
    await withLock(async () => {
      const items = await listFlags();
      if (!items.some((entry) => entry.id === id)) throw new Error("Not found");
      await saveFlags(items.filter((entry) => entry.id !== id));
    });
    return Response.json({ ok: true });
  } catch (error) {
    return fail(error, 404);
  }
}
