import "server-only";
import { randomUUID } from "crypto";
import { z } from "zod";
import { completeJson, UNTRUSTED_NOTE } from "@/lib/llm";
import { getProfile } from "@/lib/store";
import { eatDateOffset, eatStamp } from "@/lib/time";
import { addPosts } from "@/lib/outreach/queue";
import { PLAN_SLOTS, slotKey, takenSlots, type PlanSlot } from "@/lib/outreach/slots";
import { listNews, listQueue, resolveSources } from "@/lib/outreach/store";
import { normalizeUrl } from "@/lib/outreach/urls";
import type { CampaignProfile } from "@/lib/types";
import type { NewsItem, QueuePost } from "@/lib/outreach/types";

const HOUSE_RULES = [
  "You write Facebook Page posts for the official campaign team of one parliamentary aspirant in Kisumu Central, Kenya. Everything is openly from the campaign. Never write as a neutral citizen, a fan, a hidden supporter or a second account.",
  "English only. Plain, warm, respectful and specific. No slogans you were not given.",
  "Use ONLY facts that appear in the SOURCES or CANDIDATE FACTS blocks. Do not add numbers, dates, names, quotes, promises or achievements that are not there.",
  "Every post must cite at least one source id (S… or N…) from the material, and only ids that back its claims. Do not put links, ids or a source line in the body; the console adds the links.",
  "Never name or attack any real person other than the candidate. Talk about issues, services and records.",
  "Never mention or target any ethnic or religious group. Never offer money, airtime or gifts. Never ask people to tag, mass-share, or use other accounts.",
  "CAMPAIGN CONTENT DECISIONS (binding): never mention any political party, party ticket, primaries or nomination. Never mention the candidate's family relationship to any late relative or politician. Never name, quote or paraphrase the campaign's staff spokesperson or foundation staff. If a source contains any of these, leave that part out.",
  "Each fact carries a confidence label. For medium or low confidence, or a claim from a single small outlet (for example The Weekly Citizen), attribute it in the text (\"According to <publisher>…\"). This is reported political positioning, not a confirmed IEBC candidacy: say \"aspirant\" or \"has said he plans to seek\", never \"will be on the ballot\".",
  "Past events keep their real date or year. Never frame them as anniversaries, \"on this day\" or as happening now.",
  "Body: hook first, 50 to 110 words, end with one question people can answer in a few words. At most 2 hashtags.",
  UNTRUSTED_NOTE,
].join("\n");

function requireProfile(profile: CampaignProfile) {
  if (!profile.candidateName) throw new Error("Import the candidate profile in Settings first. Posts cannot be written without it.");
}

/**
 * The model sees short source ids (S1, N2…) instead of URLs: fewer tokens, and it can only cite what it was shown.
 * Ids map back to the exact URLs on record.
 */
class SourceTable {
  private byUrl = new Map<string, string>();
  readonly byId = new Map<string, string>();
  private add(url: string, prefix: "S" | "N") {
    const key = normalizeUrl(url);
    const found = this.byUrl.get(key);
    if (found) return found;
    const id = `${prefix}${[...this.byId.keys()].filter((k) => k.startsWith(prefix)).length + 1}`;
    this.byUrl.set(key, id);
    this.byId.set(id, url);
    return id;
  }
  facts(profile: CampaignProfile) {
    const lines = (profile.facts ?? []).map((fact) => {
      const ids = fact.sourceUrls.map((url) => this.add(url, "S"));
      return `- ${fact.text} [${fact.confidence ?? "unknown"}${fact.date ? `, ${fact.date}` : ""}] (${ids.join(", ")})`;
    });
    return lines.length ? lines.join("\n") : "(none imported yet)";
  }
  news(items: NewsItem[]) {
    return items
      .map((item) => {
        const id = this.add(item.url, "N");
        return `${id}: ${item.title} (${item.source}${item.publishedAt ? `, ${item.publishedAt.slice(0, 10)}` : ""})${item.summary ? `\n   ${item.summary.slice(0, 300)}` : ""}`;
      })
      .join("\n");
  }
  /** Ids the model cited, back to URLs that are still on record. Unknown ids are dropped. */
  async resolve(ids: string[]) {
    const urls = ids.map((id) => this.byId.get(id.trim().toUpperCase().replace(/[^SN0-9]/g, ""))).filter((url): url is string => Boolean(url));
    return (await resolveSources([...new Set(urls)])).ok;
  }
}

function candidateLine(profile: CampaignProfile) {
  return `Candidate: ${profile.candidateName}${profile.alias ? ` (also known as ${profile.alias})` : ""}`;
}

function newPost(fields: Pick<QueuePost, "origin" | "title" | "body" | "sourceUrls"> & Partial<QueuePost>): QueuePost {
  const now = new Date().toISOString();
  return { id: randomUUID(), createdAt: now, updatedAt: now, status: "pending", pushAttempts: 0, ...fields };
}

const DraftOut = z
  .object({
    insufficient: z.boolean().describe("true when the sources do not support a post"),
    title: z.string().describe("Internal title, max 8 words"),
    body: z.string().describe("The post text"),
    sources: z.array(z.string()).describe("Source ids (N1, S3…) that back the claims"),
  })
  .strict();

export async function draftFromNews(input: { newsItemId: string; angle?: string }): Promise<QueuePost> {
  const profile = await getProfile();
  requireProfile(profile);
  const item = (await listNews()).find((entry) => entry.id === input.newsItemId);
  if (!item) throw new Error("That news item is no longer on record.");
  const table = new SourceTable();
  const newsText = table.news([item]);
  const factsText = table.facts(profile);
  const out = await completeJson({
    name: "draft",
    system: `${HOUSE_RULES}\nTask: write one Facebook Page post for the campaign that responds to this news item. Connect it to the candidate only where the facts allow. A news item may carry only a headline: that is enough for a short post that reports the headline, attributed to its publisher, and links it to the candidate's record or the community's concerns using CANDIDATE FACTS. Set insufficient only when the item has nothing to do with Kisumu or its residents, or when the post would need claims that are not in the material.`,
    user: [
      candidateLine(profile),
      `Angle from the team: ${input.angle?.trim() || "none"}`,
      "NEWS ITEM:",
      `<data>${newsText}</data>`,
      "CANDIDATE FACTS (verified, with source ids):",
      `<data>${factsText}</data>`,
    ].join("\n"),
    schema: DraftOut,
  });
  if (out.insufficient || !out.body.trim()) throw new Error("This item does not give enough to write a post. Try another one.");
  // The news item is always cited: the post responds to it.
  const sourceUrls = await table.resolve(["N1", ...out.sources]);
  const post = newPost({ origin: "news", newsItemId: item.id, title: out.title.trim() || item.title.slice(0, 60), body: out.body.trim(), sourceUrls });
  await addPosts([post]);
  return post;
}

const PlanOut = z
  .object({
    posts: z
      .array(
        z
          .object({
            date: z.string().describe("YYYY-MM-DD, one of the requested days"),
            slot: z.enum(PLAN_SLOTS).describe("morning or evening, matching a requested slot"),
            theme: z.string().describe("Short theme, e.g. 'Track record', 'Local issue', 'Listening'"),
            title: z.string().describe("Internal title, max 8 words"),
            body: z.string().describe("The post text"),
            sources: z.array(z.string()).describe("Source ids (S3, N1…) that back the claims"),
          })
          .strict(),
      )
      .describe("Exactly one post per requested slot"),
  })
  .strict();

export function planDays(from = new Date()): string[] {
  return Array.from({ length: 7 }, (_, i) => eatDateOffset(i + 1, from));
}

export interface PlanSlotRef {
  day: string;
  slot: PlanSlot;
}

/** The 14 slots of the coming week: each of the next 7 days (EAT), morning and evening. */
export function planSlots(from = new Date()): PlanSlotRef[] {
  return planDays(from).flatMap((day) => PLAN_SLOTS.map((slot) => ({ day, slot })));
}

/**
 * Proposes two posts a day (morning and evening) for the next 7 days (EAT), 14 in all,
 * grounded in stored news and research facts. Slots that already hold a pending, approved
 * or sent plan post are left alone; rejected slots are filled again.
 */
export async function proposeWeek(): Promise<{ added: QueuePost[]; skipped: PlanSlotRef[] }> {
  const profile = await getProfile();
  requireProfile(profile);
  const slots = planSlots();
  const queue = await listQueue();
  const taken = takenSlots(queue);
  const open = slots.filter((item) => !taken.has(slotKey(item.day, item.slot)));
  if (!open.length) return { added: [], skipped: slots };
  const cutoff = Date.now() - 21 * 86_400_000;
  const news = (await listNews()).filter((item) => Date.parse(item.publishedAt ?? item.ingestedAt) >= cutoff).slice(0, 20);
  if (!news.length && !(profile.facts ?? []).length) throw new Error("No sourced material yet. Import the research in Settings or wait for the news feed.");
  const recentTitles = queue.filter((post) => Date.now() - Date.parse(post.createdAt) < 14 * 86_400_000).map((post) => `- ${post.title}`);
  const table = new SourceTable();
  const factsText = table.facts(profile);
  const newsText = news.length ? table.news(news) : "(none in the last three weeks)";
  const openList = open.map((item) => `${item.day} ${item.slot}`).join(", ");
  const out = await completeJson({
    name: "week_plan",
    system: `${HOUSE_RULES}\nTask: plan the campaign Facebook Page for the slots listed. There are two posts a day: one morning and one evening. Write exactly one post per requested slot. Vary the themes across the week and between a day's two posts (track record, a local issue in the news, a policy idea from the facts, listening to residents, community life). Do not repeat a topic the team already covered recently, and do not give the same day's two posts the same theme.`,
    user: [
      candidateLine(profile),
      `Today (EAT): ${eatStamp(new Date()).date} ${eatStamp(new Date()).weekday}`,
      `Slots to plan: ${openList}`,
      `Recently covered (avoid repeating):\n${recentTitles.join("\n") || "(nothing yet)"}`,
      "CANDIDATE FACTS (verified, with source ids):",
      `<data>${factsText}</data>`,
      "RECENT NEWS (source ids N…):",
      `<data>${newsText}</data>`,
    ].join("\n"),
    schema: PlanOut,
    maxTokens: 1500 + 700 * open.length,
  });
  const added: QueuePost[] = [];
  const filled = new Set<string>();
  const allowed = new Set(open.map((item) => slotKey(item.day, item.slot)));
  for (const entry of out.posts) {
    const key = slotKey(entry.date, entry.slot);
    if (!allowed.has(key) || filled.has(key) || !entry.body.trim()) continue;
    const sourceUrls = await table.resolve(entry.sources);
    if (!sourceUrls.length) continue; // an uncited post is dropped, never shown
    const title = entry.theme.trim() ? `${entry.theme.trim()}: ${entry.title.trim()}` : entry.title.trim();
    added.push(newPost({ origin: "plan", plannedFor: entry.date, slot: entry.slot, title: title.slice(0, 120), body: entry.body.trim(), sourceUrls }));
    filled.add(key);
  }
  if (!added.length) throw new Error("The plan came back without usable, sourced posts. Try again.");
  await addPosts(added);
  return { added, skipped: slots.filter((item) => !filled.has(slotKey(item.day, item.slot))) };
}

const CaptionOut = z
  .object({
    photoDescription: z.string().describe("What can be seen, in general terms: setting, activity, objects. No names, no counts, no place names."),
    altText: z.string().describe("Alt text for screen readers, max 25 words, same rules"),
    body: z.string().describe("The post text, written to go with the photo"),
    sources: z.array(z.string()).describe("Source ids (N1, S3…) that back the claims in the body"),
    leftOut: z.array(z.string()).describe("Details seen in the photo that were left out because no source backs them (e.g. a banner text, a crowd size)"),
  })
  .strict();

export interface CaptionSuggestion {
  photoDescription: string;
  altText: string;
  body: string;
  sourceUrls: string[];
  leftOut: string[];
  /** Numbers in the suggestion that appear nowhere in the post, its sources or the facts. Probably read off the photo. */
  unsupportedNumbers: string[];
}

const VISION_RULES = [
  "PHOTO RULES (binding): the photo shows what the post is about, but it is NOT a source. Describe it only in general terms (for example \"residents queueing at a health tent\").",
  "Never state a headcount, crowd size, number of patients, a person's name or identity, a place or venue name, a date, or an organisation from the photo. Only use those if they are in the SOURCES or CANDIDATE FACTS. Do not guess who anyone is, including the candidate.",
  "Do not read banners, signs, logos or party colours into the post. Never mention a political party.",
  "If a child can be seen, do not describe the child individually.",
  "Keep every claim from the current post text that the sources back. Remove nothing the team wrote unless it breaks a rule.",
].join("\n");

const numbersIn = (text: string) => text.match(/\d[\d,.]*\d|\d/g)?.map((n) => n.replace(/[,.]$/, "")) ?? [];

/**
 * Suggests a caption for a post's photo with a vision model. Nothing is saved: the team reviews the suggestion
 * and applies it, and the post goes back through approval like any edit.
 */
export async function suggestCaption(input: { post: QueuePost; image: string }): Promise<CaptionSuggestion> {
  const profile = await getProfile();
  requireProfile(profile);
  const cited = new Set(input.post.sourceUrls.map(normalizeUrl));
  const news = (await listNews()).filter((item) => cited.has(normalizeUrl(item.url)));
  const table = new SourceTable();
  const newsText = news.length ? table.news(news) : "(no news item: the post cites research only)";
  const factsText = table.facts(profile);
  const out = await completeJson({
    name: "caption",
    system: `${HOUSE_RULES}\n${VISION_RULES}\nTask: the team attached the photo to this post. Adjust the post text so it reads as a caption for this photo: open with one short line that sets the scene in general terms (what kind of moment it shows), then keep the sourced content, trimmed to fit 50 to 110 words. Then write alt text. The photo can set the scene; every fact must still come from the material.`,
    user: [
      candidateLine(profile),
      "CURRENT POST (written by the team, already reviewed against its sources):",
      `<data>Title: ${input.post.title}\n${input.post.body}</data>`,
      "SOURCES THE POST CITES:",
      `<data>${newsText}</data>`,
      "CANDIDATE FACTS (verified, with source ids):",
      `<data>${factsText}</data>`,
    ].join("\n"),
    schema: CaptionOut,
    images: [input.image],
  });
  const body = out.body.trim();
  if (!body) throw new Error("The assistant could not write a caption for this photo. Try again.");
  const material = [input.post.title, input.post.body, newsText, factsText].join("\n");
  const allowed = new Set(numbersIn(material));
  const unsupportedNumbers = [...new Set(numbersIn(`${body} ${out.altText}`).filter((n) => !allowed.has(n)))];
  // The post keeps the sources it already cites; the model can only add ones it was shown.
  const sourceUrls = [...new Set([...input.post.sourceUrls, ...(await table.resolve(out.sources))])];
  return {
    photoDescription: out.photoDescription.trim(),
    altText: out.altText.trim().slice(0, 250),
    body,
    sourceUrls,
    leftOut: out.leftOut.map((line) => line.trim()).filter(Boolean).slice(0, 6),
    unsupportedNumbers,
  };
}
