export const WARDS = [
  "Railways",
  "Migosi",
  "Shaurimoyo Kaloleni",
  "Market Milimani",
  "Kondele",
  "Nyalenda B",
] as const;

export const WARD_OR_WIDE = [...WARDS, "Constituency-wide"] as const;

export const CASE_CATEGORIES = [
  "Water & sanitation",
  "Roads & drainage",
  "Security",
  "Education & bursaries",
  "Health",
  "Jobs & youth",
  "Business & traders",
  "Land & housing",
  "Electricity",
  "Other",
] as const;

export const CASE_STATUSES = ["new", "in_progress", "referred", "resolved"] as const;
export const LANGUAGES = ["English", "Kiswahili", "Dholuo", "Sheng"] as const;
export const CHANNEL_PLATFORMS = [
  "whatsapp_group",
  "whatsapp_channel",
  "facebook_page",
  "facebook_group",
] as const;
export const POST_PLATFORMS = ["facebook", "whatsapp", "both"] as const;
export const POST_STATUSES = ["idea", "draft", "approved", "scheduled", "posted"] as const;
export const EVENT_KINDS = [
  "town_hall",
  "rally",
  "door_to_door",
  "facebook_live",
  "meeting",
  "other",
] as const;
export const LESSON_KINDS = ["worked", "flopped", "rumour_handled", "admin_feedback"] as const;
export const STUDIO_GOALS = [
  "awareness",
  "event_turnout",
  "policy_explainer",
  "proof_of_work",
  "rebuttal",
  "volunteer_recruitment",
] as const;
export const AGENT_MODES = ["auto", "content", "service", "rapid", "ops"] as const;
export const COLLECTIONS = ["cases", "channels", "posts", "events", "lessons"] as const;

export type Ward = (typeof WARDS)[number];
export type WardOrWide = (typeof WARD_OR_WIDE)[number];
export type CaseCategory = (typeof CASE_CATEGORIES)[number];
export type CaseStatus = (typeof CASE_STATUSES)[number];
export type Language = (typeof LANGUAGES)[number];
export type ChannelPlatform = (typeof CHANNEL_PLATFORMS)[number];
export type PostPlatform = (typeof POST_PLATFORMS)[number];
export type PostStatus = (typeof POST_STATUSES)[number];
export type EventKind = (typeof EVENT_KINDS)[number];
export type LessonKind = (typeof LESSON_KINDS)[number];
export type StudioGoal = (typeof STUDIO_GOALS)[number];
export type AgentMode = (typeof AGENT_MODES)[number];
export type CollectionName = (typeof COLLECTIONS)[number];
export type StopReason = "completed" | "incomplete" | "refusal" | "max_iterations";
export type ProposalKind = "post" | "case" | "case_update" | "event" | "lesson";

export interface ConstituentCase {
  id: string;
  createdAt: string;
  ward: Ward;
  category: CaseCategory;
  summary: string;
  contactName?: string;
  contactPhone?: string;
  consent: boolean;
  status: CaseStatus;
  assignedTo?: string;
  notes?: string;
}

export interface Channel {
  id: string;
  platform: ChannelPlatform;
  name: string;
  ward?: WardOrWide;
  audience?: string;
  adminName?: string;
  adminPhone?: string;
  members?: number;
  lastPostedAt?: string;
  notes?: string;
}

export interface Post {
  id: string;
  createdAt: string;
  title: string;
  body: string;
  platform: PostPlatform;
  language: string;
  scheduledFor?: string;
  status: PostStatus;
  targetWard?: WardOrWide;
  reach?: number;
  reactions?: number;
  comments?: number;
  shares?: number;
}

export interface CampaignEvent {
  id: string;
  title: string;
  kind: EventKind;
  ward: WardOrWide;
  venue: string;
  startsAt: string;
  notes?: string;
}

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
  /** Imported from the research job (data/candidate-profile importer). */
  alias?: string;
  sources?: SourceRef[];
  facts?: SourcedFact[];
  /** Research notes with no source. Never usable in drafts until a source is added. */
  unsourcedNotes?: string[];
  /** Research claims kept out of drafts by the campaign's content rules. Never sent to the AI. */
  withheld?: WithheldFact[];
  contentRules?: ProfileContentRules;
  importedAt?: string;
}

export interface Lesson {
  id: string;
  createdAt: string;
  kind: LessonKind;
  text: string;
  ward?: WardOrWide;
  evidencePostIds?: string[];
}

export interface ComplianceResult {
  blocking: string[];
  warnings: string[];
}

export interface PendingProposal {
  id: string;
  kind: ProposalKind;
  payload: Record<string, unknown>;
  compliance?: ComplianceResult;
  note?: string;
  createdAt: string;
  chatId?: string;
}

export interface AuditEntry {
  at: string;
  kind: ProposalKind;
  recordId: string;
  proposalId: string;
}

export interface PlaybookSection {
  title: string;
  points: string[];
}

export interface CollectionMap {
  cases: ConstituentCase;
  channels: Channel;
  posts: Post;
  events: CampaignEvent;
  lessons: Lesson;
}

export function withoutAdminPhone<T extends { adminPhone?: string }>(channel: T): Omit<T, "adminPhone"> {
  const rest = { ...channel };
  delete rest.adminPhone;
  return rest;
}

export function engagementScore(post: {
  reactions?: number;
  comments?: number;
  shares?: number;
}): number {
  return (post.reactions ?? 0) + 2 * (post.comments ?? 0) + 3 * (post.shares ?? 0);
}
