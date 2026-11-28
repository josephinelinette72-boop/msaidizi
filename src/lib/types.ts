export interface SourceRef {
  id: string;
  url: string;
  title: string;
  publisher?: string;
  date?: string;
}

export interface SourcedFact {
  text: string;
  sourceUrls: string[];
  date?: string;
  /** From the research: high | medium | low. Lower confidence must be attributed to the outlet. */
  confidence?: string;
}

export interface WithheldFact {
  text: string;
  sourceUrl?: string;
  reason: string;
}

export interface ProfileContentRules {
  mentionGraceRelationship: boolean;
  mentionParty: boolean;
  useWeeklyCitizenClaims: boolean;
  quoteKavinMakavi: boolean;
  facebookPageOfficial?: string;
  decidedAt?: string;
}

export interface CampaignProfile {
  candidateName: string;
  party: string;
  slogan: string;
  pledges: string[];
  tone: string;
  verifiedFacts: string[];
  facebookPage?: string;
  alias?: string;
  sources?: SourceRef[];
  facts?: SourcedFact[];
  /** Research notes with no source. Never usable in posts until a source is added. */
  unsourcedNotes?: string[];
  /** Research claims kept out of posts by the campaign's content rules. Never sent to the AI. */
  withheld?: WithheldFact[];
  contentRules?: ProfileContentRules;
  importedAt?: string;
}

export const POSTING_MODES = ["draft", "schedule"] as const;
export type PostingMode = (typeof POSTING_MODES)[number];

export interface ConsoleSettings {
  /** Buffer channel for the official Facebook Page. Empty until the page is connected in Buffer. */
  bufferChannelId: string;
  /** draft: lands in Buffer as a draft for a final look. schedule: Buffer posts it on the planned day. */
  postingMode: PostingMode;
  /** Local times (EAT, HH:MM) for the two daily slots. */
  morningTime: string;
  eveningTime: string;
  /** Colours for the branded graphics (#RRGGBB). */
  brandBackground: string;
  brandAccent: string;
  brandText: string;
}

export interface CheckResult {
  blocking: string[];
  warnings: string[];
}
