import { BRIBERY_PHRASES, COMMUNITY_TERMS, HOSTILE_OR_TARGETING_WORDS } from "@/lib/compliance-terms";
import { ruleViolations } from "@/lib/outreach/content-rules";
import type { CampaignProfile, CheckResult } from "@/lib/types";

/**
 * Outreach guardrails. These are heuristics that catch the obvious breaches before a human looks.
 * They do not replace the human approval step, which is mandatory and cannot be skipped.
 */

/** Ethnic and religious group names. Used to stop targeting. A neutral mention only warns. */
const GROUP_TERMS = [
  "luo", "luhya", "kikuyu", "kalenjin", "kamba", "kisii", "gusii", "maasai", "meru", "embu", "mijikenda",
  "somali", "turkana", "taita", "teso", "nubian", "asian", "indian", "arab",
  "muslim", "muslims", "christian", "christians", "catholic", "catholics", "protestant", "hindu", "hindus",
  "pentecostal", "sda", "church members", "mosque", "tribe", "tribal", "tribalism", "ethnic", "ethnicity",
];

const CALL_TO_ACTION = [
  "vote", "elect", "support", "our people", "your own", "one of us", "son of", "sons of", "daughter of",
  "brothers", "sisters", "unite", "stand with", "chase", "remove", "bring down",
];

const ATTACK_WORDS = [
  "corrupt", "thief", "thieves", "liar", "liars", "fraud", "fraudster", "incompetent", "criminal", "useless",
  "stole", "steal", "looter", "looters", "murderer", "traitor", "idiot", "fool",
];

const TITLED_NAME =
  /\b(?:Hon\.?|Honourable|Governor|Gov\.?|Senator|Sen\.?|MP|MCA|Mheshimiwa|President|Deputy President|Speaker|CS|Cabinet Secretary|Dr\.?|Prof\.?|Mr\.?|Mrs\.?|Ms\.?|Mzee|Bw\.?|Bi\.?)\s+([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){0,2})/g;

const FAKE_PERSONA =
  /\b(as an? (?:ordinary|independent|neutral|concerned|regular|normal) (?:citizen|voter|resident|supporter|fan)|i(?:'| a)?m not (?:affiliated|paid|part of)|i do not work for|i don't work for|not part of the campaign|just a (?:regular|normal|simple|random) (?:citizen|voter|person)|(?:this|my) (?:is|was) my own opinion,? not the campaign)/i;

const AUTOMATION =
  /\b(auto[- ]?(?:like|share|reshare|retweet|comment|follow|react)|bot (?:account|accounts|network|farm)|fake accounts?|dummy accounts?|extra accounts?|multiple accounts|sock ?puppets?|buy (?:likes|followers|shares|comments)|like and share from all your accounts|use (?:your )?other accounts)\b/i;

const SPAM =
  /\b((?:tag|mention|invite) (?:\d+|ten|twenty|thirty|fifty|everyone|all your friends|at least)|share (?:to|in|with|on) (?:\d+|ten|twenty|every|all|all your)\s*(?:groups?|friends|pages)|forward (?:this )?to (?:\d+|ten|twenty|everyone|all|all your)|copy (?:and|&) paste (?:this )?(?:to|in|on) (?:every|all|\d+)|spam|mass[- ]?(?:tag|dm|message|comment))\b/i;

const REWARD_FOR_ENGAGEMENT =
  /\b(share (?:and|&|to) (?:win|get|earn)|get paid to (?:share|like|post)|win .{0,30} (?:for|by) (?:sharing|liking)|airtime for (?:shares|likes|sharing)|(?:free )?(?:airtime|data bundles?|cash|money|mpesa|m-pesa) .{0,25}(?:for|if you) (?:share|like|vote|attend|follow)|pay(?:ing)? (?:people|supporters|youth) to (?:share|like|post))/i;

const REWARD_WORDS = ["pesa kwa", "tutakupa", "tutawapa", "we will pay", "we'll pay", "handout", "hand-out", "free money", "cash for votes", "pay for votes"];

function unique(items: string[]) {
  return [...new Set(items)];
}

function windowAround(lower: string, term: string, size = 50) {
  const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
  const m = re.exec(lower);
  if (!m) return null;
  return lower.slice(Math.max(0, m.index - size), m.index + term.length + size);
}

export interface OutreachCheck extends CheckResult {
  ok: boolean;
}

function hasPhone(text: string) {
  const compact = text.replace(/[\s()-]/g, "");
  return /(?:\+?254|0)7\d{8}/.test(compact) || /(?:^|\D)01\d{8}(?:\D|$)/.test(compact);
}

/** Checks text that will leave the console under the campaign's name. */
export function checkOutreachText(text: string, profile: CampaignProfile, body = text): OutreachCheck {
  const blocking: string[] = [];
  const warnings: string[] = [];
  const lower = text.toLowerCase();

  if (/\[PLACEHOLDER|\[TBD|\[INSERT/i.test(text)) blocking.push("A placeholder is still in the text.");
  if (hasPhone(text.replace(/https?:\/\/\S+/gi, " "))) blocking.push("A phone number is in the text.");
  for (const term of COMMUNITY_TERMS) {
    const at = lower.indexOf(term.toLowerCase());
    if (at < 0) continue;
    const near = lower.slice(Math.max(0, at - 48), at + term.length + 48);
    if (HOSTILE_OR_TARGETING_WORDS.some((word) => near.includes(word.toLowerCase()))) {
      blocking.push("A community term appears next to hostile or targeting language.");
      break;
    }
  }
  const results = /\b(election|poll|ballot)\s+results?\b/i.test(text) || /\bresults?\s+(show|showed|are|were|will be|prove)\b/i.test(text);
  if ((/\bIEBC\b/i.test(text) || results) && !/https?:\/\/\S+|\bsource\s*:/i.test(text)) {
    blocking.push("Mentions IEBC or results without a source.");
  }
  const words = body.trim() ? body.trim().split(/\s+/).length : 0;
  if (words > 120) warnings.push(`Post is ${words} words. Facebook posts work best under 120.`);
  if (/\b(boost(?:ed|ing)? (?:this|the|our|a) post|paid (?:ad|ads|promotion|post)|advertisements?|advertising|adverts?|sponsored (?:post|ad|ads|content)|facebook ads?|meta ads?)\b/i.test(text)) {
    warnings.push('Mentions a boost, ad or sponsorship. Needs Meta political-ad authorization and a "Paid for by" line.');
  }
  if (/\b(child|children|kid|kids|minor|minors|mtoto|watoto)\b/i.test(body)) warnings.push("Mentions children. Any photo needs guardian consent.");
  const known = [...(profile.facts ?? []).map((fact) => fact.text), ...profile.verifiedFacts].join("\n");
  const numbers = body.replace(/https?:\/\/\S+/gi, " ").replace(/\b\d{1,2}:\d{2}\b/g, " ").match(/\b\d[\d,]{1,}\b/g) ?? [];
  const unseen = [...new Set(numbers)].filter((value) => !known.includes(value) && !known.includes(value.replace(/,/g, "")));
  if (unseen.length) warnings.push(`Check this number against the source: ${unseen.join(", ")}.`);

  // The campaign's own content decisions (party, family relationship, named spokesperson). Links are ignored.
  const prose = text.replace(/https?:\/\/\S+/gi, " ");
  for (const violation of ruleViolations(prose, profile.contentRules)) {
    blocking.push(`Text ${violation}.`);
  }
  if (FAKE_PERSONA.test(text)) {
    blocking.push("Reads as an independent person or a hidden supporter. Content must be openly from the campaign. No fake or sockpuppet voices.");
  }
  if (AUTOMATION.test(text)) {
    blocking.push("Mentions fake or multiple accounts, bots, auto-engagement or bought engagement. All of that is banned here.");
  }
  if (SPAM.test(text)) {
    blocking.push("Spam pattern: mass tagging, forwarding to many groups or copy-paste chains.");
  }
  if (REWARD_FOR_ENGAGEMENT.test(text) || REWARD_WORDS.some((word) => lower.includes(word))) {
    blocking.push("Offers money, airtime, prizes or favours for sharing, liking, attending or voting. That is bribery.");
  }
  for (const phrase of BRIBERY_PHRASES) {
    if (lower.includes(phrase.toLowerCase())) {
      blocking.push(`Bribery phrasing ("${phrase}") is not allowed.`);
      break;
    }
  }

  for (const term of GROUP_TERMS) {
    const near = windowAround(lower, term);
    if (!near) continue;
    const hostile = HOSTILE_OR_TARGETING_WORDS.some((word) => near.includes(word.toLowerCase())) || ATTACK_WORDS.some((word) => near.includes(word));
    const pitch = CALL_TO_ACTION.some((word) => near.includes(word));
    if (hostile || pitch) {
      blocking.push(`"${term}" sits next to ${hostile ? "hostile" : "voting or appeal"} language. No ethnic or religious targeting, positive or negative.`);
    } else {
      warnings.push(`Mentions "${term}". Make sure this is not aimed at an ethnic or religious group.`);
    }
    if (blocking.some((line) => line.startsWith(`"${term}"`))) break;
  }

  const candidateTokens = [profile.candidateName, profile.alias ?? ""]
    .join(" ")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((token) => token.length > 2 && !["hon", "the", "mp"].includes(token));
  const hasAttack = ATTACK_WORDS.some((word) => new RegExp(`\\b${word}\\b`, "i").test(text)) ||
    HOSTILE_OR_TARGETING_WORDS.some((word) => lower.includes(word.toLowerCase()));
  if (hasAttack) {
    for (const match of text.matchAll(TITLED_NAME)) {
      const named = match[1].toLowerCase();
      if (candidateTokens.some((token) => named.includes(token))) continue;
      blocking.push(`Critical wording appears alongside a named person ("${match[0].trim()}"). Criticise issues, not named people. Only the candidate may be named.`);
      break;
    }
    const pairs = text.match(/\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}\b/g) ?? [];
    const other = pairs.filter((pair) => !candidateTokens.some((token) => pair.toLowerCase().includes(token)));
    if (other.length) {
      warnings.push(`Critical wording and capitalised names (${unique(other).slice(0, 3).join(", ")}). Make sure no real person other than the candidate is attacked.`);
    }
  }

  const hashtags = text.match(/#\w+/g) ?? [];
  if (hashtags.length > 4) warnings.push("More than 4 hashtags reads as spam.");
  if (/\b(like|share|comment)\b.{0,20}\b(like|share|comment)\b/i.test(text) && /\b(please|must|now|everyone)\b/i.test(text)) {
    warnings.push("Pushes people to like and share. Ask a real question instead.");
  }

  return { blocking: unique(blocking), warnings: unique(warnings), ok: blocking.length === 0 };
}

export function disclosureLine(candidateName: string): string {
  return `Posted by the campaign team of ${candidateName}.`;
}

/** The exact text that goes to Buffer. Body, then sources, then the campaign-authorship disclosure. */
export function composeFinalText(input: { body: string; sourceUrls: string[]; candidateName: string }): string {
  const parts = [input.body.trim()];
  if (input.sourceUrls.length) parts.push(input.sourceUrls.map((url) => `Source: ${url}`).join("\n"));
  parts.push(disclosureLine(input.candidateName));
  return parts.join("\n\n");
}
