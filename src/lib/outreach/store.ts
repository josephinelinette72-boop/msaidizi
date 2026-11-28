import "server-only";
import { randomUUID } from "crypto";
import { getProfile, readJson, withLock, writeJson } from "@/lib/store";
import { normalizeTitle, normalizeUrl } from "@/lib/outreach/urls";
import type { NewsBrief, NewsItem, QueuePost } from "@/lib/outreach/types";

export { withLock };

const FILES = { news: "news.json", briefs: "briefs.json", queue: "queue.json" } as const;

// Every collection starts empty. Nothing here is ever seeded.
export const listNews = () => readJson<NewsItem[]>(FILES.news, []);
export const listBriefs = () => readJson<NewsBrief[]>(FILES.briefs, []);
export const listQueue = () => readJson<QueuePost[]>(FILES.queue, []);
export const saveQueue = (items: QueuePost[]) => writeJson(FILES.queue, items);

export interface IngestItem {
  url: string;
  title: string;
  source: string;
  publishedAt?: string;
  summary?: string;
  relevance?: NewsItem["relevance"];
  issueTags?: string[];
  query?: string;
}

function hostOf(url: string) {
  return url.replace(/^https?:\/\//i, "").split(/[/?#]/)[0].replace(/^www\./, "");
}

export async function ingestNews(input: { items: IngestItem[]; brief?: { text: string; date: string }; origin: "n8n" | "manual"; runId?: string }) {
  return withLock(async () => {
    const existing = await listNews();
    const urls = new Set(existing.map((item) => normalizeUrl(item.url)));
    const titles = new Set(existing.map((item) => normalizeTitle(item.title)));
    const added: NewsItem[] = [];
    let duplicates = 0;
    for (const item of input.items) {
      const url = normalizeUrl(item.url);
      const title = normalizeTitle(item.title);
      if (urls.has(url) || (title && titles.has(title))) {
        duplicates += 1;
        continue;
      }
      urls.add(url);
      titles.add(title);
      added.push({
        id: randomUUID(),
        url: item.url.trim(),
        title: item.title.trim(),
        source: item.source.trim() || hostOf(item.url),
        publishedAt: item.publishedAt,
        summary: item.summary,
        relevance: item.relevance,
        issueTags: item.issueTags ?? [],
        query: item.query,
        origin: input.origin,
        ingestedAt: new Date().toISOString(),
        runId: input.runId,
      });
    }
    if (added.length) await writeJson(FILES.news, [...added, ...existing]);
    let briefId: string | undefined;
    if (input.brief && input.brief.text.trim() && added.length) {
      const brief: NewsBrief = {
        id: randomUUID(),
        date: input.brief.date,
        text: input.brief.text.trim(),
        itemIds: added.map((item) => item.id),
        createdAt: new Date().toISOString(),
        runId: input.runId,
      };
      briefId = brief.id;
      await writeJson(FILES.briefs, [brief, ...(await listBriefs())].slice(0, 60));
    }
    return { added: added.length, duplicates, briefId, items: added };
  });
}

export interface KnownSource {
  url: string;
  title: string;
  kind: "news" | "research";
}

/** Every URL a post is allowed to cite: ingested news and imported research sources. */
export async function knownSources(): Promise<Map<string, KnownSource>> {
  const [news, profile] = await Promise.all([listNews(), getProfile()]);
  const map = new Map<string, KnownSource>();
  for (const source of profile.sources ?? []) {
    map.set(normalizeUrl(source.url), { url: source.url, title: source.title || source.url, kind: "research" });
  }
  for (const fact of profile.facts ?? []) {
    for (const url of fact.sourceUrls) {
      const key = normalizeUrl(url);
      if (!map.has(key)) map.set(key, { url, title: url, kind: "research" });
    }
  }
  for (const item of news) map.set(normalizeUrl(item.url), { url: item.url, title: item.title, kind: "news" });
  return map;
}

export async function resolveSources(urls: string[]): Promise<{ ok: string[]; unknown: string[] }> {
  const known = await knownSources();
  const ok: string[] = [];
  const unknown: string[] = [];
  for (const url of urls) {
    const hit = known.get(normalizeUrl(url));
    if (hit) {
      if (!ok.includes(hit.url)) ok.push(hit.url);
    } else unknown.push(url);
  }
  return { ok, unknown };
}
