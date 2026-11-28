export const DRAFT_STATUSES = ["draft", "approved", "sent_to_buffer"] as const;
export const SHAREPACK_STATUSES = ["draft", "approved"] as const;
export const FLAG_CATEGORIES = ["question", "rumour", "complaint", "praise", "abuse", "other"] as const;
export const FLAG_STATUSES = ["open", "handled"] as const;
export const RELEVANCE = ["candidate", "constituency", "issue", "other"] as const;

export type DraftStatus = (typeof DRAFT_STATUSES)[number];
export type SharePackStatus = (typeof SHAREPACK_STATUSES)[number];
export type FlagCategory = (typeof FLAG_CATEGORIES)[number];
export type FlagStatus = (typeof FLAG_STATUSES)[number];
export type Relevance = (typeof RELEVANCE)[number];

export interface NewsItem {
  id: string;
  url: string;
  title: string;
  source: string;
  publishedAt?: string;
  summary?: string;
  relevance?: Relevance;
  issueTags: string[];
  query?: string;
  origin: "n8n" | "manual";
  ingestedAt: string;
  runId?: string;
}

export interface NewsBrief {
  id: string;
  date: string;
  text: string;
  itemIds: string[];
  createdAt: string;
  runId?: string;
}

export interface OutreachDraft {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  body: string;
  sourceUrls: string[];
  status: DraftStatus;
  origin: "human" | "ai";
  scheduledFor?: string;
  approvedAt?: string;
  /** Set when n8n fetches the post. Stops it being handed out twice. */
  claimedAt?: string;
  pushAttempts: number;
  lastError?: string;
  bufferPostId?: string;
  bufferMode?: "draft" | "schedule";
  sentAt?: string;
  sentManually?: boolean;
}

export interface ShareItem {
  id: string;
  text: string;
  sourceUrls: string[];
}

export interface SharePack {
  id: string;
  date: string;
  createdAt: string;
  status: SharePackStatus;
  posts: ShareItem[];
  talkingPoints: ShareItem[];
  approvedAt?: string;
}

export interface CommentFlag {
  id: string;
  batchId: string;
  createdAt: string;
  /** Comment text only. No names. Phone numbers, emails and @mentions are stripped before storing. */
  text: string;
  category: FlagCategory;
  flagged: boolean;
  rationale: string;
  suggestedReply?: string;
  replyChecks?: { blocking: string[]; warnings: string[] };
  status: FlagStatus;
}
