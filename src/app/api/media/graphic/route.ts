import { connection } from "next/server";
import { z } from "zod";
import { checkOutreachText } from "@/lib/outreach/guardrails";
import { fail, readBody } from "@/lib/outreach/http";
import { addGraphic, getMedia, readMediaFile } from "@/lib/media/store";
import { renderGraphic } from "@/lib/media/render";
import { GRAPHIC_SIZES, GRAPHIC_TEMPLATES, templateNeedsPhoto, type GraphicSize } from "@/lib/media/types";
import { getProfile, getSettings } from "@/lib/store";

const bodySchema = z
  .object({
    template: z.enum(GRAPHIC_TEMPLATES),
    size: z.enum(Object.keys(GRAPHIC_SIZES) as [GraphicSize, ...GraphicSize[]]),
    headline: z.string().trim().min(1, "Add a headline for the graphic.").max(110, "Keep the headline under 110 characters."),
    photoId: z.uuid().optional(),
  })
  .strict();

/** Renders a branded card and saves it in the media library. The headline gets the same guardrails as post text. */
export async function POST(request: Request) {
  await connection();
  const parsed = bodySchema.safeParse(await readBody(request));
  if (!parsed.success) return fail(parsed.error);
  try {
    const { template, size, headline, photoId } = parsed.data;
    const [profile, settings] = await Promise.all([getProfile(), getSettings()]);
    if (!profile.candidateName) throw new Error("Import the candidate profile in Settings first.");
    const blocking = checkOutreachText(headline, profile).blocking;
    if (blocking.length) throw new Error(`Headline: ${blocking.join(" ")}`);
    const photo = templateNeedsPhoto(template) ? (photoId ? await getMedia(photoId) : undefined) : undefined;
    if (templateNeedsPhoto(template) && (!photo || photo.kind !== "photo")) throw new Error("Pick a photo from the library for this template.");
    const rendered = await renderGraphic({
      template,
      size,
      headline,
      candidateName: profile.candidateName,
      alias: profile.alias,
      photo: photo ? await readMediaFile(photo) : undefined,
      colors: { background: settings.brandBackground, accent: settings.brandAccent, text: settings.brandText },
    });
    // A graphic built on a photo carries that photo's consent record; a solid card shows no one.
    const consent = photo?.consent ?? { identifiablePeople: true as const, childrenPresent: false, guardianConsent: false, confirmedAt: new Date().toISOString() };
    const item = await addGraphic({ png: rendered.png, width: rendered.width, height: rendered.height, consent, graphic: { template, size, headline, photoId: photo?.id } });
    return Response.json({ item });
  } catch (error) {
    return fail(error);
  }
}
