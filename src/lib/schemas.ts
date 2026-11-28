import { z } from "zod";
import {
  CASE_CATEGORIES,
  CASE_STATUSES,
  CHANNEL_PLATFORMS,
  EVENT_KINDS,
  LESSON_KINDS,
  POST_PLATFORMS,
  POST_STATUSES,
  WARD_OR_WIDE,
  WARDS,
} from "@/lib/types";

export const ISO_DATE_MESSAGE = "must be an ISO date, e.g. 2026-12-05T10:00:00+03:00";
export const CONSENT_MESSAGE = "Contact details need the constituent's consent (consent: true).";

export const isoDate = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: ISO_DATE_MESSAGE,
});

const blank = (value?: string) => !value || value.trim().length === 0;

export const caseSchema = z
  .object({
    id: z.string().optional(),
    createdAt: isoDate.default(() => new Date().toISOString()),
    ward: z.enum(WARDS),
    category: z.enum(CASE_CATEGORIES),
    summary: z.string().min(1),
    contactName: z.string().optional(),
    contactPhone: z.string().optional(),
    consent: z.boolean().default(false),
    status: z.enum(CASE_STATUSES).default("new"),
    assignedTo: z.string().optional(),
    notes: z.string().optional(),
  })
  .strict()
  .refine((record) => record.consent || (blank(record.contactName) && blank(record.contactPhone)), {
    message: CONSENT_MESSAGE,
  });

export const channelSchema = z
  .object({
    id: z.string().optional(),
    platform: z.enum(CHANNEL_PLATFORMS),
    name: z.string().min(1),
    ward: z.enum(WARD_OR_WIDE).optional(),
    audience: z.string().optional(),
    adminName: z.string().optional(),
    adminPhone: z.string().optional(),
    members: z.number().nonnegative().optional(),
    lastPostedAt: isoDate.optional(),
    notes: z.string().optional(),
  })
  .strict();

export const postSchema = z
  .object({
    id: z.string().optional(),
    createdAt: isoDate.default(() => new Date().toISOString()),
    title: z.string().min(1),
    body: z.string().default(""),
    platform: z.enum(POST_PLATFORMS),
    language: z.string().min(1).default("English"),
    scheduledFor: isoDate.optional(),
    status: z.enum(POST_STATUSES).default("draft"),
    targetWard: z.enum(WARD_OR_WIDE).optional(),
    reach: z.number().nonnegative().optional(),
    reactions: z.number().nonnegative().optional(),
    comments: z.number().nonnegative().optional(),
    shares: z.number().nonnegative().optional(),
  })
  .strict();

export const eventSchema = z
  .object({
    id: z.string().optional(),
    title: z.string().min(1),
    kind: z.enum(EVENT_KINDS),
    ward: z.enum(WARD_OR_WIDE),
    venue: z.string().min(1),
    startsAt: isoDate,
    notes: z.string().optional(),
  })
  .strict();

export const lessonSchema = z
  .object({
    id: z.string().optional(),
    createdAt: isoDate.default(() => new Date().toISOString()),
    kind: z.enum(LESSON_KINDS),
    text: z.string().min(1).max(200),
    ward: z.enum(WARD_OR_WIDE).optional(),
    evidencePostIds: z.array(z.string()).optional(),
  })
  .strict();

const httpUrl = z.string().refine((value) => /^https?:\/\/\S+$/i.test(value), { message: "must be an http(s) URL" });

export const sourceRefSchema = z
  .object({
    id: z.string().min(1),
    url: httpUrl,
    title: z.string(),
    publisher: z.string().optional(),
    date: z.string().optional(),
  })
  .strict();

export const sourcedFactSchema = z
  .object({ text: z.string().min(1), sourceUrls: z.array(httpUrl).min(1), date: z.string().optional(), confidence: z.string().optional() })
  .strict();

export const contentRulesSchema = z
  .object({
    mentionGraceRelationship: z.boolean(),
    mentionParty: z.boolean(),
    useWeeklyCitizenClaims: z.boolean(),
    quoteKavinMakavi: z.boolean(),
    facebookPageOfficial: z.string().optional(),
    decidedAt: z.string().optional(),
  })
  .strict();

export const profileSchema = z
  .object({
    candidateName: z.string().min(1),
    // Party, slogan and tone are optional: they stay empty until real data (research import or the user) fills them.
    party: z.string().default(""),
    slogan: z.string().default(""),
    pledges: z.array(z.string()),
    tone: z.string().default(""),
    verifiedFacts: z.array(z.string()),
    facebookPage: z.string().optional(),
    alias: z.string().optional(),
    sources: z.array(sourceRefSchema).optional(),
    facts: z.array(sourcedFactSchema).optional(),
    unsourcedNotes: z.array(z.string()).optional(),
    withheld: z.array(z.object({ text: z.string(), sourceUrl: z.string().optional(), reason: z.string() }).strict()).optional(),
    contentRules: contentRulesSchema.optional(),
    importedAt: z.string().optional(),
  })
  .strict();

export const INPUT_SCHEMAS = {
  cases: caseSchema,
  channels: channelSchema,
  posts: postSchema,
  events: eventSchema,
  lessons: lessonSchema,
} as const;

export function joinMessages(parts: Array<string | null | undefined | false>): string {
  return [...new Set(parts.filter((part): part is string => Boolean(part)))].join(", ");
}

export function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.join(".");
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join(", ");
}

export function consentProblem(input: unknown): string | null {
  if (!input || typeof input !== "object") return null;
  const record = input as { consent?: unknown; contactName?: unknown; contactPhone?: unknown };
  const name = typeof record.contactName === "string" ? record.contactName.trim() : "";
  const phone = typeof record.contactPhone === "string" ? record.contactPhone.trim() : "";
  if ((name || phone) && record.consent !== true) return CONSENT_MESSAGE;
  return null;
}
