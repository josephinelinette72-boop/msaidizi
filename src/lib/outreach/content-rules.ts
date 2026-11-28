// Campaign content rules. Plain module (no server-only) so the importer, guardrails and CLI share one source.

export interface ContentRules {
  /** Family connection to a late relative. Default: never mention. */
  mentionGraceRelationship: boolean;
  /** Any political party. Default: never mention. */
  mentionParty: boolean;
  /** Claims whose only source is the Weekly Citizen site. Allowed, but they must cite the source URL. */
  useWeeklyCitizenClaims: boolean;
  /** Quoting or naming the named staff spokesperson. Default: never. */
  quoteKavinMakavi: boolean;
  facebookPageOfficial?: string;
  decidedAt?: string;
}

export const DEFAULT_RULES: ContentRules = {
  mentionGraceRelationship: false,
  mentionParty: false,
  useWeeklyCitizenClaims: true,
  quoteKavinMakavi: false,
};

const GRACE = /\bgrace\s+(?:monica\s+)?(?:akech\s+)?onyango\b|\bgrand(?:son|daughter|mother|father|child|children)\b|\bgrand-(?:son|mother)\b|\bakech\b|\bfirst\s+(?:kisumu\s+)?(?:woman\s+)?mayor\b/i;
const PARTY =
  /\bODM\b|\borange democratic movement\b|\bUDA\b|\bunited democratic alliance\b|\bjubilee\b(?!\s+market)|\bwiper\b|\bdap-?k\b|\bamani national congress\b|\bkanu\b|\bticket\b|\bpolitical part(?:y|ies)\b|\bparty (?:primar|nominat|ticket|member|chair|leader|affiliat)\w*|\bnominee\b|\bnomination\b/i;
const MAKAVI = /\bmakavi\b|\bkavin\b/i;
const WEEKLY = /weeklycitizen\.co\.ke/i;

export function ruleViolations(text: string, rules: Partial<ContentRules> = {}): string[] {
  const r = { ...DEFAULT_RULES, ...rules };
  const out: string[] = [];
  if (!r.mentionGraceRelationship && GRACE.test(text)) out.push("mentions the family relationship to Grace Onyango (the campaign decided not to)");
  if (!r.mentionParty && PARTY.test(text)) out.push("mentions a political party or party ticket (the campaign decided not to)");
  if (!r.quoteKavinMakavi && MAKAVI.test(text)) out.push("names or quotes Kavin Makavi (the campaign decided not to)");
  return out;
}

export function isWeeklyCitizen(url: string): boolean {
  return WEEKLY.test(url);
}

export function parseDecisions(input: unknown): Partial<ContentRules> {
  if (!input || typeof input !== "object") return {};
  const rec = input as Record<string, unknown>;
  const bool = (key: string): boolean | undefined => (typeof rec[key] === "boolean" ? (rec[key] as boolean) : undefined);
  const out: Partial<ContentRules> = {};
  const grace = bool("mention_grace_onyango_relationship");
  const party = bool("mention_party");
  const weekly = bool("use_weekly_citizen_claims");
  const makavi = bool("quote_kavin_makavi");
  if (grace !== undefined) out.mentionGraceRelationship = grace;
  if (party !== undefined) out.mentionParty = party;
  if (weekly !== undefined) out.useWeeklyCitizenClaims = weekly;
  if (makavi !== undefined) out.quoteKavinMakavi = makavi;
  if (typeof rec.facebook_page_official === "string" && /^https?:\/\//.test(rec.facebook_page_official)) out.facebookPageOfficial = rec.facebook_page_official;
  if (typeof rec.confirmed_at === "string") out.decidedAt = rec.confirmed_at;
  return out;
}
