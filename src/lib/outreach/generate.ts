import "server-only";
import { randomUUID } from "crypto";
import { z } from "zod";
import { model } from "@/lib/agent/client";
import { getProfile } from "@/lib/store";
import { eatStamp } from "@/lib/time";
import { completeJson, UNTRUSTED_NOTE } from "@/lib/outreach/llm";
import { checkOutreachText, composeFinalText, composeShareText } from "@/lib/outreach/guardrails";
import { listNews, resolveSources, saveDrafts, saveSharePacks, saveFlags, listDrafts, listFlags, listSharePacks, withLock } from "@/lib/outreach/store";
import { normalizeUrl } from "@/lib/outreach/urls";
import type { CommentFlag, OutreachDraft, ShareItem, SharePack } from "@/lib/outreach/types";
import { FLAG_CATEGORIES } from "@/lib/outreach/types";

const HOUSE_RULES = [
  "You write for the official campaign team of one parliamentary aspirant in Kisumu Central, Kenya. Everything is openly from the campaign. Never write as a neutral citizen, a fan, a hidden supporter or a second account.",
  "English only. Plain, respectful, specific. No slogans you were not given.",
  "Use ONLY facts that appear in the SOURCES or CANDIDATE FACTS blocks. Do not add numbers, dates, names, quotes, promises or achievements that are not there. If the material is not enough, say so through the insufficient flag instead of filling gaps.",
  "Every claim must be traceable to a source URL you were given. Cite only URLs from the list.",
  "Never name or attack any real person other than the candidate. Talk about issues, services and records.",
  "Never mention or target any ethnic or religious group. Never offer money, airtime or gifts. Never ask people to tag, mass-share, or use other accounts.",
  "CAMPAIGN CONTENT DECISIONS (binding): never mention any political party, party ticket, primaries or nomination. Never mention the candidate's family relationship to any late relative or politician. Never name, quote or paraphrase the campaign's staff spokesperson or foundation staff. If a source line contains any of these, leave that part out.",
  "Each fact carries a confidence label. For medium or low confidence, or any claim sourced only to a single small outlet, attribute it in the text (\"According to <publisher>…\", \"<publisher> reports…\"). Never state such a claim as settled fact. This is reported political positioning, not a confirmed IEBC candidacy: do not write that he is \"the candidate\" or \"will be on the ballot\"; say \"aspirant\" or \"has said he plans to seek\".",
  UNTRUSTED_NOTE,
].join("\n");

function sourcesBlock(items: { url: string; title: string; summary?: string; source?: string; publishedAt?: string }[]) {
  return items
    .map((item, index) => `[${index + 1}] ${item.title}\nURL: ${item.url}\nPublisher: ${item.source ?? "unknown"}${item.publishedAt ? `\nPublished: ${item.publishedAt}` : ""}${item.summary ? `\nSummary: ${item.summary}` : ""}`)
    .join("\n\n");
}

async function factsBlock() {
  const profile = await getProfile();
  const facts = (profile.facts ?? []).map(
    (fact) => `- ${fact.text} [confidence: ${fact.confidence ?? "unknown"}${fact.date ? `, published ${fact.date}` : ""}] (source: ${fact.sourceUrls.join(", ")})`,
  );
  return { profile, text: facts.length ? facts.join("\n") : "(none imported yet)" };
}

async function pickSources(ids: string[]) {
  const news = await listNews();
  const profile = await getProfile();
  const picked: { url: string; title: string; summary?: string; source?: string; publishedAt?: string }[] = [];
  for (const id of ids) {
    const item = news.find((entry) => entry.id === id);
    if (item) {
      picked.push({ url: item.url, title: item.title, summary: item.summary, source: item.source, publishedAt: item.publishedAt });
      continue;
    }
    const ref = (profile.sources ?? []).find((entry) => entry.id === id);
    if (ref) picked.push({ url: ref.url, title: ref.title, source: ref.publisher, publishedAt: ref.date });
  }
  return picked;
}

const DraftOut = z
  .object({
    insufficient: z.boolean().describe("true when the sources do not support a post"),
    title: z.string().describe("Internal title, max 8 words"),
    body: z.string().describe("The post. Hook first. Max 110 words. Ends with a question people can answer in a word. No links, no hashtags beyond 2."),
    sourceUrls: z.array(z.string()).describe("URLs from the list that back the claims"),
  })
  .strict();

export async function generateDraft(input: { sourceIds: string[]; angle?: string }) {
  const profile = await getProfile();
  if (!profile.candidateName) throw new Error("Import the candidate profile first (Campaign Profile page). Drafts cannot be written without it.");
  const sources = await pickSources(input.sourceIds);
  if (!sources.length) throw new Error("Pick at least one news item or research source to write from.");
  const facts = await factsBlock();
  const out = await completeJson({
    name: "draft",
    system: `${HOUSE_RULES}\nTask: write one Facebook Page post for the campaign, based on the chosen sources.`,
    user: [
      `Candidate: ${profile.candidateName}${profile.alias ? ` (also known as ${profile.alias})` : ""}`,
      `Angle from the team: ${input.angle?.trim() || "none"}`,
      "CANDIDATE FACTS (verified, with sources):",
      `<data>${facts.text}</data>`,
      "SOURCES:",
      `<data>${sourcesBlock(sources)}</data>`,
    ].join("\n"),
    schema: DraftOut,
  });
  if (out.insufficient || !out.body.trim()) {
    throw new Error("The sources chosen do not support a post. Pick more sources or a different angle.");
  }
  const allowed = new Set([...sources.map((s) => normalizeUrl(s.url)), ...(profile.facts ?? []).flatMap((f) => f.sourceUrls.map(normalizeUrl))]);
  const cited = out.sourceUrls.filter((url) => allowed.has(normalizeUrl(url)));
  const resolved = await resolveSources(cited.length ? cited : []);
  if (!resolved.ok.length) throw new Error("The model did not cite any of the chosen sources, so the draft was discarded.");
  const now = new Date().toISOString();
  const draft: OutreachDraft = {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    title: out.title.trim() || "Untitled draft",
    body: out.body.trim(),
    sourceUrls: resolved.ok,
    status: "draft",
    origin: "ai",
    pushAttempts: 0,
  };
  await withLock(async () => saveDrafts([draft, ...(await listDrafts())]));
  const checks = await checkOutreachText(composeFinalText({ body: draft.body, sourceUrls: draft.sourceUrls, candidateName: profile.candidateName }));
  return { draft, checks };
}

const ShareOut = z
  .object({
    insufficient: z.boolean(),
    posts: z
      .array(z.object({ text: z.string().describe("Ready to share. Max 70 words. No link, no hashtags beyond 2."), sourceUrls: z.array(z.string()) }).strict())
      .describe("3 to 5 posts"),
    talkingPoints: z
      .array(z.object({ text: z.string().describe("One sentence a supporter can say in conversation"), sourceUrls: z.array(z.string()) }).strict())
      .describe("3 to 6 points"),
  })
  .strict();

export async function generateSharePack() {
  const profile = await getProfile();
  if (!profile.candidateName) throw new Error("Import the candidate profile first (Campaign Profile page).");
  const cutoff = Date.now() - 7 * 86_400_000;
  const news = (await listNews()).filter((item) => Date.parse(item.publishedAt ?? item.ingestedAt) >= cutoff).slice(0, 25);
  const facts = await factsBlock();
  if (!news.length && !(profile.facts ?? []).length) {
    throw new Error("No real material yet. Import the research and let the news brief run first.");
  }
  const sources: { url: string; title: string; summary?: string; source?: string; publishedAt?: string }[] = [
    ...news.map((item) => ({ url: item.url, title: item.title, summary: item.summary, source: item.source, publishedAt: item.publishedAt })),
    ...(profile.sources ?? []).slice(0, 15).map((ref) => ({ url: ref.url, title: ref.title, source: ref.publisher, publishedAt: ref.date })),
  ];
  const out = await completeJson({
    name: "share_pack",
    system: `${HOUSE_RULES}\nTask: write today's volunteer share pack. Real supporters will copy these from the console and share them from their own accounts, openly as campaign material. Do not write in the first person of an independent supporter; write neutral, informative posts that anyone can share.`,
    user: [
      `Candidate: ${profile.candidateName}${profile.alias ? ` (also known as ${profile.alias})` : ""}`,
      `Today (EAT): ${eatStamp(new Date()).date}`,
      "CANDIDATE FACTS (verified, with sources):",
      `<data>${facts.text}</data>`,
      "SOURCES:",
      `<data>${sourcesBlock(sources)}</data>`,
    ].join("\n"),
    schema: ShareOut,
    maxTokens: 5000,
  });
  if (out.insufficient) throw new Error("There is not enough sourced material for a share pack yet.");
  const mk = async (list: { text: string; sourceUrls: string[] }[]): Promise<ShareItem[]> => {
    const items: ShareItem[] = [];
    for (const entry of list) {
      if (!entry.text.trim()) continue;
      const resolved = await resolveSources(entry.sourceUrls);
      if (!resolved.ok.length) continue; // an uncited line is dropped, never shown
      items.push({ id: randomUUID(), text: entry.text.trim(), sourceUrls: resolved.ok });
    }
    return items;
  };
  const posts = await mk(out.posts);
  const talkingPoints = await mk(out.talkingPoints);
  if (!posts.length && !talkingPoints.length) throw new Error("Every line the model wrote lacked a valid source, so nothing was saved.");
  const pack: SharePack = {
    id: randomUUID(),
    date: eatStamp(new Date()).date,
    createdAt: new Date().toISOString(),
    status: "draft",
    posts,
    talkingPoints,
  };
  await withLock(async () => saveSharePacks([pack, ...(await listSharePacks())]));
  return { pack, checks: await checkSharePack(pack, profile.candidateName) };
}

export async function checkSharePack(pack: SharePack, candidateName: string) {
  const result: { id: string; blocking: string[]; warnings: string[] }[] = [];
  for (const item of [...pack.posts, ...pack.talkingPoints]) {
    const c = await checkOutreachText(composeShareText({ text: item.text, sourceUrls: item.sourceUrls, candidateName }));
    if (c.blocking.length || c.warnings.length) result.push({ id: item.id, blocking: c.blocking, warnings: c.warnings });
  }
  return result;
}

// ---------- comment flagging ----------

export function scrubComment(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/gi, "[link]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/@\w+/g, "[mention]")
    .replace(/(?:\+?254|0)[\s-]?[17](?:[\s-]?\d){8}/g, "[phone]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
}

const FlagOut = z
  .object({
    results: z.array(
      z
        .object({
          index: z.number().int(),
          category: z.enum(FLAG_CATEGORIES),
          flagged: z.boolean().describe("true for questions to answer, rumours, and complaints"),
          rationale: z.string().describe("One short sentence"),
          suggestedReply: z.string().describe("A calm reply under 60 words, or an empty string when no reply is advised"),
        })
        .strict(),
    ),
  })
  .strict();

export async function flagComments(rawComments: string[]) {
  const comments = rawComments.map(scrubComment).filter((text) => text.length > 1).slice(0, 50);
  if (!comments.length) throw new Error("Paste at least one comment.");
  const profile = await getProfile();
  const facts = await factsBlock();
  const news = (await listNews()).slice(0, 15);
  const out = await completeJson({
    name: "comment_flags",
    system: [
      "You help a campaign team triage comments left on their official Facebook Page. Humans read and send every reply; you only classify and suggest.",
      "Categories: question (someone wants an answer), rumour (a claim about the candidate, campaign or events that may be false or unverified), complaint (a service or local issue, or a complaint about the campaign), praise, abuse (insults, threats, hate), other.",
      "flagged is true for question, rumour and complaint. Praise and abuse are not flagged; for abuse advise no reply.",
      "Suggested replies: calm, factual, under 60 words, written as the campaign team. Use ONLY the CANDIDATE FACTS and NEWS blocks. If they do not settle a rumour or question, reply that the team is checking and will share an update on the official page; never confirm or deny from guesswork. Never name commenters, never attack anyone, never mention ethnic or religious groups, never promise things not in the facts. Never advise using other accounts or getting supporters to pile on.",
      "Rumours that may be hate speech or incitement: no reply; advise reporting it on the platform.",
      "Binding campaign decisions: replies never mention any political party or ticket, the candidate's family relationship to anyone, or the campaign's staff spokesperson. Reported political positioning is not a confirmed candidacy: say aspirant.",
      UNTRUSTED_NOTE,
    ].join("\n"),
    user: [
      `Candidate: ${profile.candidateName || "(not imported)"}`,
      "CANDIDATE FACTS:",
      `<data>${facts.text}</data>`,
      "NEWS:",
      `<data>${news.length ? sourcesBlock(news) : "(none ingested yet)"}</data>`,
      "COMMENTS (numbered from 1):",
      `<data>${comments.map((text, index) => `${index + 1}. ${text}`).join("\n")}</data>`,
    ].join("\n"),
    schema: FlagOut,
    maxTokens: 6000,
  });
  const batchId = randomUUID();
  const now = new Date().toISOString();
  const records: CommentFlag[] = [];
  for (const result of out.results) {
    const text = comments[result.index - 1];
    if (!text) continue;
    const reply = result.suggestedReply.trim();
    const replyChecks = reply ? await checkOutreachText(reply, { platform: "facebook", purpose: "first comment" }) : undefined;
    records.push({
      id: randomUUID(),
      batchId,
      createdAt: now,
      text,
      category: result.category,
      flagged: result.flagged,
      rationale: result.rationale.trim(),
      suggestedReply: reply && replyChecks?.ok ? reply : undefined,
      replyChecks: replyChecks ? { blocking: replyChecks.blocking, warnings: replyChecks.warnings } : undefined,
      status: "open",
    });
  }
  if (!records.length) throw new Error("The model returned nothing usable. Try again.");
  await withLock(async () => saveFlags([...records, ...(await listFlags())]));
  return { batchId, records, model: model() };
}
