import { connection } from "next/server";
import { ZodError } from "zod";
import { formatIssues, profileSchema } from "@/lib/schemas";
import { getProfile, saveProfile } from "@/lib/store";

export async function GET() {
  await connection();
  return Response.json({ profile: await getProfile() });
}

export async function PUT(request: Request) {
  await connection();
  const body = await request.json().catch(() => null);
  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: formatIssues(parsed.error) }, { status: 400 });
  try {
    return Response.json({ profile: await saveProfile(parsed.data) });
  } catch (error) {
    if (error instanceof ZodError) return Response.json({ error: formatIssues(error) }, { status: 400 });
    return Response.json({ error: error instanceof Error ? error.message : "Could not save" }, { status: 400 });
  }
}
