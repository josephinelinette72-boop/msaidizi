import "server-only";
import type { Tool } from "openai/resources/responses/responses";
import { z } from "zod";
import { checkCompliance } from "@/lib/compliance";
import { parametersSchema } from "@/lib/agent/json-schema";
import { omitId } from "@/lib/omit-id";
import { INPUT_SCHEMAS, isoDate } from "@/lib/schemas";
import { listNews } from "@/lib/outreach/store";
import { getProfile, list, stageProposal } from "@/lib/store";
import { ageInDays, eatDateOffset } from "@/lib/time";
import {
  CASE_CATEGORIES,
  CASE_STATUSES,
  CHANNEL_PLATFORMS,
  LESSON_KINDS,
  POST_PLATFORMS,
  WARDS,
  WARD_OR_WIDE,
  engagementScore,
  withoutAdminPhone,
  type Channel,
  type Post,
} from "@/lib/types";

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "has", "have", "had",
  "not", "but", "you", "your", "our", "their", "about", "into", "over", "after", "before", "they",
  "them", "been", "will", "can", "just", "than", "then", "also", "what", "when", "where", "who",
  "how", "why", "all", "any", "some", "more", "most", "other", "only", "very", "there", "here",
  "out", "off", "too", "now", "katika", "lakini", "sana", "hii", "hiyo", "yao", "yetu", "yake",
  "ambayo", "ambao", "kama", "pia", "bila", "kabla", "baada", "leo", "jana", "kesho", "watu",
  "mtu", "ndiyo", "hapana", "sisi", "wao", "yeye",
]);

function tokens(text: string) {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 2 && !STOPWORDS.has(word)),
  );
}

function jaccard(left: Set<string>, right: Set<string>) {
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return shared / (left.size + right.size - shared);
}

function publicCase<T extends { contactName?: string; contactPhone?: string }>(item: T) {
  const { contactName, contactPhone, ...rest } = item;
  return { ...rest, hasContact: Boolean(contactName || contactPhone) };
}

export interface AgentTool {
  name: string;
  schema: z.ZodType;
  def: Tool;
  run: (args: never, chatId: string) => Promise<unknown>;
}

function defineTool<T extends z.ZodType>(options: {
  name: string;
  description: string;
  schema: T;
  run: (args: z.infer<T>, chatId: string) => Promise<unknown>;
}): AgentTool {
  return {
    name: options.name,
    schema: options.schema,
    def: {
      type: "function",
      name: options.name,
      description: options.description,
      parameters: parametersSchema(options.schema),
      strict: false,
    },
    run: (args, chatId) => options.run(args as z.infer<T>, chatId),
  };
}

const none = z.object({}).strict();

export const agentTools: AgentTool[] = [
  defineTool({
    name: "search_news",
    description:
      "Search the news items the campaign has ingested (Google News RSS and Kenyan outlets via n8n, plus links the team added). Works on every model provider and is the fallback when web search is unavailable. Returns title, publisher, date, link and summary. It is not a live web search.",
    schema: z.object({ text: z.string().optional(), limit: z.number().int().min(1).max(30).optional() }).strict(),
    async run(args) {
      const needle = args.text?.toLowerCase().trim();
      const items = (await listNews()).filter((item) => !needle || `${item.title}\n${item.summary ?? ""}\n${item.issueTags.join(" ")}`.toLowerCase().includes(needle));
      return {
        total: items.length,
        items: items.slice(0, args.limit ?? 10).map((item) => ({
          title: item.title,
          source: item.source,
          publishedAt: item.publishedAt,
          url: item.url,
          summary: item.summary,
        })),
      };
    },
  }),
  defineTool({
    name: "get_campaign_profile",
    description: "Return the campaign profile. Candidate claims must come from pledges and verifiedFacts.",
    schema: none,
    async run() {
      return getProfile();
    },
  }),
  defineTool({
    name: "search_cases",
    description: "Search constituent cases. Contact names and phones are never returned, only hasContact.",
    schema: z.object({
      ward: z.enum(WARDS).optional(),
      status: z.enum(CASE_STATUSES).optional(),
      category: z.enum(CASE_CATEGORIES).optional(),
      text: z.string().optional(),
      olderThanDays: z.number().int().nonnegative().optional(),
      limit: z.number().int().min(1).max(50).optional(),
    }).strict(),
    async run(args) {
      const limit = args.limit ?? 50;
      const needle = args.text?.toLowerCase();
      const cases = (await list("cases")).filter((item) => {
        if (args.ward && item.ward !== args.ward) return false;
        if (args.status && item.status !== args.status) return false;
        if (args.category && item.category !== args.category) return false;
        if (args.olderThanDays !== undefined && ageInDays(item.createdAt) < args.olderThanDays) return false;
        if (needle) {
          const haystack = `${item.summary}\n${item.notes ?? ""}`.toLowerCase();
          if (!haystack.includes(needle)) return false;
        }
        return true;
      });
      return { total: cases.length, cases: cases.slice(0, limit).map(publicCase) };
    },
  }),
  defineTool({
    name: "case_stats",
    description: "Counts by status and ward, plus the oldest open case, stale ids (open more than 14 days) and unassigned ids.",
    schema: z.object({ ward: z.enum(WARDS).optional() }).strict(),
    async run(args) {
      const cases = (await list("cases")).filter((item) => !args.ward || item.ward === args.ward);
      const byStatus = { new: 0, in_progress: 0, referred: 0, resolved: 0 };
      const wards = args.ward ? [args.ward] : [...WARDS];
      const byWard: Record<string, Record<string, number>> = {};
      for (const ward of wards) byWard[ward] = {};
      for (const item of cases) {
        byStatus[item.status] += 1;
        const bucket = byWard[item.ward] ?? {};
        bucket[item.category] = (bucket[item.category] ?? 0) + 1;
        byWard[item.ward] = bucket;
      }
      const open = cases.filter((item) => item.status !== "resolved");
      return {
        total: cases.length,
        byStatus,
        byWard,
        oldestOpenDays: open.reduce((max, item) => Math.max(max, ageInDays(item.createdAt)), 0),
        stale: open.filter((item) => ageInDays(item.createdAt) > 14).map((item) => item.id),
        unassigned: open.filter((item) => !item.assignedTo?.trim()).map((item) => item.id),
      };
    },
  }),
  defineTool({
    name: "find_duplicate_case",
    description: "Open cases in the same ward and category from the last 90 days, scored by token overlap. Top 3 with a score of at least 0.35.",
    schema: z.object({
      ward: z.enum(WARDS),
      category: z.enum(CASE_CATEGORIES),
      summary: z.string().min(1),
    }).strict(),
    async run(args) {
      const wanted = tokens(args.summary);
      const matches = (await list("cases"))
        .filter((item) => item.status !== "resolved" && item.ward === args.ward && item.category === args.category)
        .filter((item) => ageInDays(item.createdAt) <= 90)
        .map((item) => ({
          id: item.id,
          summary: item.summary,
          ward: item.ward,
          category: item.category,
          status: item.status,
          score: Math.round(jaccard(wanted, tokens(item.summary)) * 100) / 100,
        }))
        .filter((item) => item.score >= 0.35)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);
      return { matches };
    },
  }),
  defineTool({
    name: "network_coverage",
    description: "Per ward: channels by platform, members, stale channels (no post for 7 days) and gaps. Admin phones are removed.",
    schema: none,
    async run() {
      const channels = await list("channels");
      return {
        wards: WARDS.map((ward) => coverageFor(ward, channels.filter((channel) => channel.ward === ward))),
      };
    },
  }),
  defineTool({
    name: "list_channels",
    description: "Channels for one ward plus Constituency-wide channels. Admin phones are removed.",
    schema: z.object({ ward: z.enum(WARDS).optional() }).strict(),
    async run(args) {
      const channels = await list("channels");
      const picked = channels.filter((channel) => {
        if (!args.ward) return true;
        return channel.ward === args.ward || channel.ward === "Constituency-wide";
      });
      return picked.map(withoutAdminPhone);
    },
  }),
  defineTool({
    name: "engagement_insights",
    description: "Posted posts scored as reactions + 2×comments + 3×shares, grouped with averages and n. caution is true when n is under 5.",
    schema: z.object({ sinceDays: z.number().int().positive().optional() }).strict(),
    async run(args) {
      const sinceDays = args.sinceDays ?? 60;
      const posts = (await list("posts")).filter((post) => {
        if (post.status !== "posted") return false;
        const when = post.scheduledFor ?? post.createdAt;
        return ageInDays(when) <= sinceDays;
      });
      const ranked = [...posts].sort((a, b) => engagementScore(b) - engagementScore(a));
      const brief = (post: Post) => ({
        id: post.id,
        title: post.title,
        score: engagementScore(post),
        language: post.language,
        platform: post.platform,
        ward: post.targetWard ?? "unset",
      });
      return {
        sinceDays,
        n: posts.length,
        byLanguage: groupPosts(posts, (post) => post.language),
        byPlatform: groupPosts(posts, (post) => post.platform),
        byWard: groupPosts(posts, (post) => post.targetWard ?? "unset"),
        byWeekday: groupPosts(posts, (post) => weekdayOf(post)),
        byTimeSlot: groupPosts(posts, (post) => slotOf(post)),
        top: ranked.slice(0, 5).map(brief),
        bottom: [...ranked].reverse().slice(0, 3).map(brief),
      };
    },
  }),
  defineTool({
    name: "list_posts",
    description: "Posts, newest first, including engagement numbers. At most 60.",
    schema: z.object({
      status: z.enum(["idea", "draft", "approved", "scheduled", "posted"]).optional(),
      limit: z.number().int().min(1).max(60).optional(),
    }).strict(),
    async run(args) {
      const limit = args.limit ?? 60;
      const posts = (await list("posts")).filter((post) => !args.status || post.status === args.status);
      return posts.slice(0, limit);
    },
  }),
  defineTool({
    name: "list_events",
    description: "Events sorted by start time. Optional fromDate is an ISO date.",
    schema: z.object({ fromDate: isoDate.optional() }).strict(),
    async run(args) {
      const from = args.fromDate ? Date.parse(args.fromDate) : null;
      return (await list("events"))
        .filter((event) => from === null || Date.parse(event.startsAt) >= from)
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    },
  }),
  defineTool({
    name: "check_compliance",
    description: "Deterministic compliance check. Returns blocking flags and warnings. Run it on every public draft.",
    schema: z.object({
      text: z.string(),
      language: z.string().optional(),
      platform: z.enum(POST_PLATFORMS).optional(),
      purpose: z.string().optional(),
    }).strict(),
    async run(args) {
      return checkCompliance({
        text: args.text,
        language: args.language ?? "English",
        platform: args.platform ?? "facebook",
        purpose: args.purpose,
      });
    },
  }),
  defineTool({
    name: "recall_lessons",
    description: "Lessons matched on keywords, newest first, at most 10.",
    schema: z.object({
      topic: z.string().optional(),
      ward: z.enum(WARD_OR_WIDE).optional(),
      kind: z.enum(LESSON_KINDS).optional(),
    }).strict(),
    async run(args) {
      const words = (args.topic ?? "")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length > 2);
      const lessons = (await list("lessons")).filter((lesson) => {
        if (args.ward && lesson.ward !== args.ward) return false;
        if (args.kind && lesson.kind !== args.kind) return false;
        if (!words.length) return true;
        const haystack = lesson.text.toLowerCase();
        return words.some((word) => haystack.includes(word));
      });
      return lessons.slice(0, 10);
    },
  }),
  defineTool({
    name: "propose_post",
    description: "Stage a post proposal. Does not save it. Blocking compliance flags cap status at draft.",
    schema: z.object({
      title: z.string().min(1),
      body: z.string().optional(),
      platform: z.enum(POST_PLATFORMS),
      language: z.string().optional(),
      status: z.enum(["idea", "draft", "approved", "scheduled"]).optional(),
      scheduledFor: isoDate.optional(),
      targetWard: z.enum(WARD_OR_WIDE).optional(),
    }).strict(),
    async run(args, chatId) {
      const parsed = INPUT_SCHEMAS.posts.parse({
        ...args,
        body: args.body ?? "",
        language: args.language ?? "English",
        status: args.status ?? "draft",
      });
      const compliance = await checkCompliance({
        text: `${parsed.title}\n${parsed.body}`,
        language: parsed.language,
        platform: parsed.platform,
        ward: parsed.targetWard,
      });
      let status = parsed.status;
      if (compliance.blocking.length && (status === "approved" || status === "scheduled")) status = "draft";
      const payload = omitId({ ...parsed, status });
      const proposal = await stageProposal({ kind: "post", payload, compliance, chatId });
      return { proposalId: proposal.id, kind: "post", preview: payload, compliance };
    },
  }),
  defineTool({
    name: "propose_case",
    description: "Stage a new case. If consent is not true, contact details are left out of the proposal.",
    schema: z.object({
      ward: z.enum(WARDS),
      category: z.enum(CASE_CATEGORIES),
      summary: z.string().min(1),
      contactName: z.string().optional(),
      contactPhone: z.string().optional(),
      consent: z.boolean().optional(),
      assignedTo: z.string().optional(),
    }).strict(),
    async run(args, chatId) {
      const consent = args.consent === true;
      let note: string | undefined;
      const draft = { ...args, consent, status: "new" as const };
      if (!consent && (args.contactName || args.contactPhone)) {
        delete draft.contactName;
        delete draft.contactPhone;
        note = "Contact details were left out because consent was not given.";
      }
      const parsed = INPUT_SCHEMAS.cases.parse(draft);
      const payload = omitId(parsed);
      const compliance = { blocking: [] as string[], warnings: note ? [note] : [] };
      const proposal = await stageProposal({ kind: "case", payload, compliance, note, chatId });
      return { proposalId: proposal.id, kind: "case", preview: payload, compliance, note };
    },
  }),
  defineTool({
    name: "propose_case_update",
    description: "Stage an update. appendNote adds a dated line and never replaces existing notes.",
    schema: z.object({
      id: z.string().min(1),
      status: z.enum(CASE_STATUSES).optional(),
      assignedTo: z.string().optional(),
      appendNote: z.string().optional(),
    }).strict(),
    async run(args, chatId) {
      const existing = (await list("cases")).find((item) => item.id === args.id);
      if (!existing) return { error: "Case not found" };
      const proposal = await stageProposal({
        kind: "case_update",
        payload: { ...args },
        compliance: { blocking: [], warnings: [] },
        chatId,
      });
      return {
        proposalId: proposal.id,
        kind: "case_update",
        preview: {
          id: existing.id,
          summary: existing.summary,
          status: args.status ?? existing.status,
          assignedTo: args.assignedTo ?? existing.assignedTo,
          appendNote: args.appendNote,
        },
        compliance: { blocking: [], warnings: [] },
      };
    },
  }),
  defineTool({
    name: "propose_event",
    description: "Stage an event. Warns when another event in the same ward starts within 3 hours.",
    schema: z.object({
      title: z.string().min(1),
      kind: z.enum(["town_hall", "rally", "door_to_door", "facebook_live", "meeting", "other"]),
      ward: z.enum(WARD_OR_WIDE),
      venue: z.string().min(1),
      startsAt: isoDate,
      notes: z.string().optional(),
    }).strict(),
    async run(args, chatId) {
      const parsed = INPUT_SCHEMAS.events.parse(args);
      const start = Date.parse(parsed.startsAt);
      const clashes = (await list("events")).filter((event) => {
        if (event.ward !== parsed.ward) return false;
        return Math.abs(Date.parse(event.startsAt) - start) <= 3 * 60 * 60 * 1000;
      });
      const warnings = clashes.map((event) => `Another ${event.ward} event, "${event.title}", starts within 3 hours.`);
      const payload = omitId(parsed);
      const compliance = { blocking: [] as string[], warnings };
      const proposal = await stageProposal({ kind: "event", payload, compliance, chatId });
      return { proposalId: proposal.id, kind: "event", preview: payload, compliance };
    },
  }),
  defineTool({
    name: "propose_lesson",
    description: "Stage a lesson (worked, flopped, rumour_handled, or admin_feedback). It is saved only after a person confirms.",
    schema: z.object({
      kind: z.enum(LESSON_KINDS),
      text: z.string().min(1).max(200),
      ward: z.enum(WARD_OR_WIDE).optional(),
      evidencePostIds: z.array(z.string()).optional(),
    }).strict(),
    async run(args, chatId) {
      const parsed = INPUT_SCHEMAS.lessons.parse(args);
      const payload = omitId(parsed);
      const proposal = await stageProposal({
        kind: "lesson",
        payload,
        compliance: { blocking: [], warnings: [] },
        chatId,
      });
      return { proposalId: proposal.id, kind: "lesson", preview: payload, compliance: { blocking: [], warnings: [] } };
    },
  }),
];

export const toolMap = new Map(agentTools.map((tool) => [tool.name, tool]));

export function webSearchTool(): Tool {
  return {
    type: "web_search",
    user_location: {
      type: "approximate",
      country: "KE",
      city: "Kisumu",
      region: "Kisumu County",
      timezone: "Africa/Nairobi",
    },
  };
}

export function xSearchTool(): Tool {
  return {
    type: "x_search",
    from_date: eatDateOffset(-14),
  } as unknown as Tool;
}

function coverageFor(ward: string, channels: Channel[]) {
  const byPlatform = Object.fromEntries(CHANNEL_PLATFORMS.map((platform) => [platform, 0])) as Record<string, number>;
  for (const channel of channels) byPlatform[channel.platform] += 1;
  const audiences = channels.map((channel) => (channel.audience ?? "").toLowerCase());
  const gaps: string[] = [];
  if (!channels.some((channel) => channel.platform === "facebook_group")) gaps.push("no Facebook group");
  if (!channels.some((channel) => channel.platform === "whatsapp_group")) gaps.push("no WhatsApp group");
  if (!audiences.some((audience) => audience.includes("trader"))) gaps.push("no traders audience");
  if (!audiences.some((audience) => audience.includes("youth"))) gaps.push("no youth audience");
  if (!audiences.some((audience) => audience.includes("church"))) gaps.push("no church audience");
  const stale = channels.filter((channel) => !channel.lastPostedAt || ageInDays(channel.lastPostedAt) >= 7);
  return {
    ward,
    byPlatform,
    members: channels.reduce((sum, channel) => sum + (channel.members ?? 0), 0),
    stale: stale.map((channel) => ({ id: channel.id, name: channel.name })),
    gaps,
    channels: channels.map(withoutAdminPhone),
  };
}

function groupPosts(posts: Post[], keyOf: (post: Post) => string) {
  const groups = new Map<string, Post[]>();
  for (const post of posts) {
    const key = keyOf(post);
    const list = groups.get(key) ?? [];
    list.push(post);
    groups.set(key, list);
  }
  const result: Record<string, { average: number; n: number; caution: boolean }> = {};
  for (const [key, list] of groups) {
    const n = list.length;
    const average = list.reduce((sum, post) => sum + engagementScore(post), 0) / n;
    result[key] = { average: Math.round(average * 10) / 10, n, caution: n < 5 };
  }
  return result;
}

function whenOf(post: Post) {
  return new Date(post.scheduledFor ?? post.createdAt);
}

function weekdayOf(post: Post) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", weekday: "short" }).format(whenOf(post));
}

function slotOf(post: Post) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", hour: "2-digit", hourCycle: "h23" }).format(whenOf(post)),
  );
  if (hour < 11) return "morning";
  if (hour < 17) return "midday";
  return "evening";
}
