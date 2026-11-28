export const POST_STATUSES = ["pending", "approved", "sent", "rejected"] as const;
export const PLAN_SLOTS = ["morning", "evening"] as const;
export const RELEVANCE = ["candidate", "constituency", "issue", "other"] as const;

export type PostStatus = (typeof POST_STATUSES)[number];
export type PlanSlot = (typeof PLAN_SLOTS)[number];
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

/** One post in the single approval queue: pending → approved → sent (or rejected). */
export interface QueuePost {
  id: string;
  createdAt: string;
  updatedAt: string;
  /** news: drafted from one news item. plan: part of the weekly content plan. */
  origin: "news" | "plan";
  newsItemId?: string;
  /** EAT date (YYYY-MM-DD) the post is planned for. Plan posts always have one. */
  plannedFor?: string;
  /** Morning or evening slot on that day. Plan posts always have one. Missing on older posts is treated as evening. */
  slot?: PlanSlot;
  title: string;
  body: string;
  sourceUrls: string[];
  /** Photo or graphic from the media library shown with the post. */
  mediaId?: string;
  /** Image description for screen readers. Sent to Buffer as the image alt text. */
  altText?: string;
  status: PostStatus;
  approvedAt?: string;
  /** Set when n8n fetches the post. Stops it being handed out twice. */
  claimedAt?: string;
  pushAttempts: number;
  lastError?: string;
  bufferPostId?: string;
  bufferMode?: "draft" | "schedule";
  /** How the image reached Buffer: attached by URL, or left for a person to add by hand (no public media URL). */
  imageDelivery?: "attached" | "manual";
  sentAt?: string;
  sentManually?: boolean;
}
