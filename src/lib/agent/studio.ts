import "server-only";
import { z } from "zod";
import { createClient, hasApiKey, model, providerConfig } from "@/lib/agent/client";
import { parametersSchema } from "@/lib/agent/json-schema";
import { dynamicBlock, SYSTEM_PROMPT } from "@/lib/agent/prompt";
import { checkCompliance } from "@/lib/compliance";
import { missingKeyMessage } from "@/lib/errors";
import { list, getProfile } from "@/lib/store";
import { STUDIO_GOALS, WARD_OR_WIDE, withoutAdminPhone, type ComplianceResult } from "@/lib/types";

export const studioRequestSchema = z.object({
  topic: z.string().min(3),
  goal: z.enum(STUDIO_GOALS),
  ward: z.enum(WARD_OR_WIDE).default("Constituency-wide"),
  languages: z.array(z.string()).min(1),
  extra: z.string().optional(),
});

export type StudioRequest = z.infer<typeof studioRequestSchema>;

const textField = z.string();

export const StudioPack = z
  .object({
    facebookPost: textField.describe("Hook first. End with a question people can answer in one word."),
    firstComment: textField.describe("The first comment. Put any link here, not in the post."),
    reelScript: textField.describe("30–60 seconds, with shot notes and captions."),
    whatsappMessages: z
      .array(z.object({ language: z.string(), text: z.string() }).strict())
      .min(1)
      .describe("One message per requested language. Each under 80 words."),
    voiceNoteScript: textField.describe("30–45 seconds, written to be read aloud."),
    imageCard: z
      .object({
        headline: z.string(),
        subtext: z.string(),
        designNotes: z.string(),
      })
      .strict()
      .describe("1080×1080 card."),
    bestTimesEAT: z.array(z.string()).min(1),
    distribution: z.array(z.string()).min(1).describe("Ordered. Coordinators first."),
    engagementMoves: z.array(z.string()).min(2).max(4),
    hashtags: z.array(z.string()),
    complianceFlags: z.array(z.string()).describe("Placeholders, consent, claims that need sources, native-speaker review."),
    lessonsUsed: z.array(z.string()),
  })
  .strict();

export type StudioPackResult = z.infer<typeof StudioPack>;

export interface FieldCompliance {
  field: string;
  blocking: string[];
  warnings: string[];
}

const STUDIO_ERROR =
  "The studio could not finish that pack. Try a narrower topic framed around a ward issue and the candidate's record.";

export async function runStudio(request: StudioRequest) {
  if (!hasApiKey()) throw new Error(missingKeyMessage());
  const client = createClient();
  const [profile, channels, posts, lessons] = await Promise.all([
    getProfile(),
    list("channels"),
    list("posts"),
    list("lessons"),
  ]);
  const posted = posts.filter((post) => post.status === "posted").slice(0, 15);
  const user = [
    "Create one content pack as JSON.",
    `Topic: ${request.topic}`,
    `Goal: ${request.goal}`,
    `Ward: ${request.ward}`,
    `WhatsApp languages: ${request.languages.join(", ")}`,
    `Extra instructions: ${request.extra?.trim() || "none"}`,
    "",
    `Campaign profile: ${JSON.stringify(profile)}`,
    `Channels (admin phones removed): ${JSON.stringify(channels.map(withoutAdminPhone))}`,
    `Learn from what worked (up to 15 posted posts): ${JSON.stringify(posted)}`,
    `Recent lessons: ${JSON.stringify(lessons.slice(0, 5))}`,
  ].join("\n");

  const response = await client.responses.create({
    model: model(),
    input: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "system", content: await dynamicBlock("content") },
      { role: "user", content: user },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "studio_pack",
        schema: parametersSchema(StudioPack),
        strict: true,
      },
    },
    reasoning: { effort: "medium" },
    max_output_tokens: 16000,
    temperature: 0.7,
    top_p: 0.95,
    ...(providerConfig().stateOptions ? { store: false, prompt_cache_key: "studio" } : {}),
  });

  if (hasRefusal(response.output ?? [])) throw new Error(STUDIO_ERROR);
  if (!response.output_text || response.status === "incomplete") throw new Error(STUDIO_ERROR);
  let pack: StudioPackResult;
  try {
    pack = StudioPack.parse(JSON.parse(response.output_text));
  } catch {
    throw new Error(STUDIO_ERROR);
  }

  const fields: { field: string; text: string; language?: string; platform?: string; purpose?: string; ward?: string }[] = [
    { field: "Facebook post", text: pack.facebookPost, platform: "facebook", ward: request.ward },
    { field: "First comment", text: pack.firstComment, platform: "facebook", purpose: "first comment", ward: request.ward },
    { field: "Reel script", text: pack.reelScript, platform: "script", ward: request.ward },
    ...pack.whatsappMessages.map((message) => ({
      field: `WhatsApp (${message.language})`,
      text: message.text,
      language: message.language,
      platform: "whatsapp",
      ward: request.ward,
    })),
    { field: "Voice note", text: pack.voiceNoteScript, platform: "script", ward: request.ward },
    {
      field: "Image card",
      text: `${pack.imageCard.headline}\n${pack.imageCard.subtext}`,
      platform: "card",
      ward: request.ward,
    },
  ];
  const fieldCompliance: FieldCompliance[] = [];
  for (const field of fields) {
    const result = await checkCompliance(field);
    if (result.blocking.length || result.warnings.length) {
      fieldCompliance.push({ field: field.field, ...result });
    }
  }
  const checkBeforePosting = unique([
    ...pack.complianceFlags,
    ...fieldCompliance.flatMap((item) => [
      ...item.blocking.map((flag) => `${item.field}: ${flag}`),
      ...item.warnings.map((flag) => `${item.field}: ${flag}`),
    ]),
  ]);
  return { pack, checkBeforePosting, fieldCompliance };
}

function unique(items: string[]) {
  return [...new Set(items.filter(Boolean))];
}

function hasRefusal(output: { type: string; content?: { type: string }[] }[]) {
  return output.some((item) => item.type === "message" && item.content?.some((part) => part.type === "refusal"));
}

export type { ComplianceResult };
