import { connection } from "next/server";
import { z } from "zod";
import { fail, readBody } from "@/lib/outreach/http";
import { getProfile, getSettings, saveSettings } from "@/lib/store";
import { POSTING_MODES } from "@/lib/types";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM, 24-hour");

const colour = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Use a colour like #123B4A");

const patchSchema = z
  .object({
    bufferChannelId: z.string().trim().max(64).regex(/^[A-Za-z0-9_-]*$/, "A Buffer channel id is letters and numbers only").optional(),
    postingMode: z.enum(POSTING_MODES).optional(),
    morningTime: clock.optional(),
    eveningTime: clock.optional(),
    brandBackground: colour.optional(),
    brandAccent: colour.optional(),
    brandText: colour.optional(),
  })
  .strict();

export async function GET() {
  await connection();
  const [settings, profile] = await Promise.all([getSettings(), getProfile()]);
  return Response.json({
    settings,
    profile: {
      candidateName: profile.candidateName,
      alias: profile.alias ?? null,
      facebookPage: profile.facebookPage ?? null,
      importedAt: profile.importedAt ?? null,
      facts: profile.facts ?? [],
      sources: profile.sources ?? [],
      withheld: profile.withheld ?? [],
      notes: profile.unsourcedNotes ?? [],
      contentRules: profile.contentRules ?? null,
    },
    bufferLookup: Boolean(process.env.BUFFER_API_KEY?.trim()),
  });
}

export async function PUT(request: Request) {
  await connection();
  const parsed = patchSchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    return Response.json({ settings: await saveSettings(parsed.data) });
  } catch (error) {
    return fail(error);
  }
}
