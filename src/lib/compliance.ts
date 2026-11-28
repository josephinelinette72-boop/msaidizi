import "server-only";
import { BRIBERY_PHRASES, COMMUNITY_TERMS, HOSTILE_OR_TARGETING_WORDS } from "@/lib/compliance-terms";
import { list, getProfile } from "@/lib/store";
import type { ComplianceResult, Post } from "@/lib/types";
import { WARDS } from "@/lib/types";

export interface ComplianceInput {
  text: string;
  language?: string;
  platform?: string;
  purpose?: string;
  ward?: string;
}

function unique(items: string[]) {
  return [...new Set(items)];
}

function wordCount(text: string) {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function hasPhone(text: string) {
  const compact = text.replace(/[\s()-]/g, "");
  return /(?:\+?254|0)7\d{8}/.test(compact) || /(?:^|\D)01\d{8}(?:\D|$)/.test(compact);
}

function hasSource(text: string) {
  return /https?:\/\/\S+/i.test(text) || /\bsource\s*:/i.test(text);
}

export async function checkCompliance(input: ComplianceInput): Promise<ComplianceResult> {
  const text = input.text ?? "";
  const lower = text.toLowerCase();
  const blocking: string[] = [];
  const warnings: string[] = [];
  const [cases, channels, profile] = await Promise.all([list("cases"), list("channels"), getProfile()]);

  if (text.includes("[PLACEHOLDER")) {
    blocking.push("A [PLACEHOLDER] is still in the text.");
  }
  if (hasPhone(text.replace(/https?:\/\/\S+/gi, " "))) {
    blocking.push("A phone number is in the text.");
  }
  for (const item of cases) {
    const name = item.contactName?.trim();
    if (!name || name.length < 3) continue;
    if (lower.includes(name.toLowerCase())) {
      blocking.push("A constituent name from the case file is in the text.");
      break;
    }
  }
  for (const phrase of BRIBERY_PHRASES) {
    if (lower.includes(phrase.toLowerCase())) {
      blocking.push(`Bribery phrasing ("${phrase}") is not allowed.`);
      break;
    }
  }
  for (const term of COMMUNITY_TERMS) {
    const at = lower.indexOf(term.toLowerCase());
    if (at < 0) continue;
    const window = lower.slice(Math.max(0, at - 48), at + term.length + 48);
    if (HOSTILE_OR_TARGETING_WORDS.some((word) => window.includes(word.toLowerCase()))) {
      blocking.push("A community term appears next to hostile or targeting language.");
      break;
    }
  }
  const factualResults =
    /\b(election|poll|ballot)\s+results?\b/i.test(text) ||
    /\bresults?\s+(show|showed|are|were|will be|prove)\b/i.test(text);
  if ((/\bIEBC\b/i.test(text) || factualResults) && !hasSource(text)) {
    blocking.push("Mentions IEBC or results without a URL or source note.");
  }

  if (/dholuo|sheng/i.test(input.language ?? "")) {
    warnings.push("Dholuo or Sheng: native-speaker check before posting.");
  }
  if (/https?:\/\/|www\./i.test(text) && !/first comment/i.test(input.purpose ?? "")) {
    warnings.push("A link is in the body. Move it to the first comment.");
  }
  const words = wordCount(text);
  const platform = input.platform ?? "";
  if ((platform === "whatsapp" || platform === "both") && words > 80) {
    warnings.push("WhatsApp message is over 80 words.");
  }
  if ((platform === "facebook" || platform === "both") && words > 120) {
    warnings.push("Facebook post is over 120 words.");
  }
  if (/\b(boosts?|advertisements?|advertising|adverts?|ads?|sponsored|sponsorships?)\b/i.test(text)) {
    warnings.push('Mentions a boost, ad or sponsorship. Needs Meta political-ad authorization and a "Paid for by" line.');
  }
  if (/\b(child|children|kid|kids|minor|minors|mtoto|watoto)\b/i.test(text)) {
    warnings.push("Names or pictures a child. Needs guardian consent.");
  } else if (
    /\b(photo|picture|picha|pictured)\b/i.test(text) &&
    /\b(resident|mama|boda|trader|fisherman|student)\b/i.test(text)
  ) {
    warnings.push("Names or pictures a resident. Needs their consent.");
  }
  const facts = profile.verifiedFacts.join("\n");
  const withoutTimes = text.replace(/https?:\/\/\S+/gi, " ").replace(/\b\d{1,2}:\d{2}\b/g, " ");
  const numbers = withoutTimes.match(/\b\d[\d,]{1,}\b/g) ?? [];
  const unseen = [...new Set(numbers)].filter((value) => {
    const bare = value.replace(/,/g, "");
    return !facts.includes(value) && !facts.includes(bare);
  });
  if (unseen.length) {
    warnings.push(`Number not in verified facts: ${unseen.join(", ")}.`);
  }

  const mentioned = new Set<string>();
  if (input.ward && input.ward !== "Constituency-wide") mentioned.add(input.ward);
  const haystack = `${text}\n${input.purpose ?? ""}`.toLowerCase();
  for (const ward of WARDS) {
    if (haystack.includes(ward.toLowerCase())) mentioned.add(ward);
  }
  const covered = new Set(channels.map((channel) => channel.ward).filter(Boolean));
  for (const ward of mentioned) {
    if (!covered.has(ward as (typeof WARDS)[number])) {
      warnings.push(`${ward} has no channels yet.`);
    }
  }

  return { blocking: unique(blocking), warnings: unique(warnings) };
}

export async function assertPublishable(post: Pick<Post, "title" | "body" | "language" | "platform" | "status" | "targetWard">) {
  if (post.status !== "approved" && post.status !== "scheduled") return;
  const result = await checkCompliance({
    text: `${post.title}\n${post.body}`,
    language: post.language,
    platform: post.platform,
    ward: post.targetWard,
  });
  if (result.blocking.length) {
    throw new Error(result.blocking.join("; "));
  }
}
