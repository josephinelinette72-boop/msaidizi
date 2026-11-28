import { DEFAULT_RULES, isWeeklyCitizen, ruleViolations, type ContentRules } from "@/lib/outreach/content-rules";
import type { CampaignProfile, SourceRef, SourcedFact, WithheldFact } from "@/lib/types";

/**
 * Importer for the candidate research job's output:
 *   candidate-research/edward-onyango.md   facts, written as headed sections with bullets
 *   candidate-research/sources.json        the source list (array, or { "sources": [...] })
 *
 * Nothing is invented. A claim becomes a usable fact only when the line carries a citation that resolves to a
 * real URL: a markdown link, a bare URL, or a marker such as [3] / [^3] / [S3] that matches an entry in sources.json.
 * Uncited lines are kept as "unsourced notes" for the team to see, and drafts never use them.
 */

const URL_RE = /https?:\/\/[^\s)\]>"']+/g;

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function parseSources(input: unknown): SourceRef[] {
  const list = Array.isArray(input)
    ? input
    : input && typeof input === "object" && Array.isArray((input as { sources?: unknown }).sources)
      ? (input as { sources: unknown[] }).sources
      : [];
  const out: SourceRef[] = [];
  list.forEach((raw, index) => {
    if (typeof raw === "string") {
      if (/^https?:\/\//i.test(raw)) out.push({ id: String(index + 1), url: raw.trim(), title: raw.trim() });
      return;
    }
    if (!raw || typeof raw !== "object") return;
    const rec = raw as Record<string, unknown>;
    const url = str(rec.url) ?? str(rec.link) ?? str(rec.href) ?? str(rec.source_url) ?? str(rec.sourceUrl);
    if (!url || !/^https?:\/\/\S+$/i.test(url)) return;
    if (out.some((existing) => existing.url === url)) return;
    const id = str(rec.id) ?? str(rec.key) ?? str(rec.ref) ?? (typeof rec.n === "number" ? String(rec.n) : undefined) ?? String(index + 1);
    out.push({
      id,
      url,
      title: str(rec.title) ?? str(rec.name) ?? str(rec.headline) ?? slugTitle(url),
      publisher:
        str(rec.publisher) ?? str(rec.outlet) ?? str(rec.site) ?? (typeof rec.source === "string" ? rec.source : undefined) ?? new URL(url).hostname.replace(/^www\./, ""),
      date: str(rec.date) ?? str(rec.published) ?? str(rec.publishedAt) ?? str(rec.published_at) ?? str(rec.accessed),
    });
  });
  return out;
}

/** sources.json written as { claim, url, date, confidence } entries. Each entry is one sourced claim. */
export function parseClaims(input: unknown): SourcedFact[] {
  const list = Array.isArray(input)
    ? input
    : input && typeof input === "object" && Array.isArray((input as { sources?: unknown }).sources)
      ? (input as { sources: unknown[] }).sources
      : [];
  const out: SourcedFact[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    const claim = str(rec.claim);
    const url = str(rec.url) ?? str(rec.link) ?? str(rec.href);
    if (!claim || !url || !/^https?:\/\/\S+$/i.test(url)) continue;
    out.push({ text: claim, sourceUrls: [url], date: str(rec.date), confidence: str(rec.confidence)?.toLowerCase() });
  }
  return out;
}

function slugTitle(url: string): string {
  try {
    const u = new URL(url);
    const last = u.pathname.split("/").filter(Boolean).pop() ?? "";
    const words = last.replace(/\.[a-z]+$/i, "").replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/[-_]+/g, " ").trim();
    return words.length > 6 ? `${words.charAt(0).toUpperCase()}${words.slice(1)}` : u.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function cleanText(line: string): string {
  return line
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
    .replace(/\[\^?[A-Za-z]{0,6}-?\d+\]/g, "")
    .replace(/\((?:sources?|src|see)\s*:?\s*[^)]*\)/gi, "")
    .replace(URL_RE, "")
    .replace(/\s+(?:sources?|src)\s*:\s*$/i, "")
    .replace(/[*_`]+/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim();
}

function citationsOf(line: string, sources: SourceRef[]): string[] {
  const urls: string[] = [];
  for (const m of line.matchAll(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g)) urls.push(m[1]);
  for (const m of line.matchAll(URL_RE)) urls.push(m[0].replace(/[.,;:]+$/, ""));
  for (const m of line.matchAll(/\[\^?([A-Za-z]{0,6}-?\d+|[A-Za-z][\w-]{0,20})\](?!\()/g)) {
    const key = m[1].toLowerCase();
    const byId = sources.find((s) => s.id.toLowerCase() === key);
    if (byId) {
      urls.push(byId.url);
      continue;
    }
    const digits = /(\d+)/.exec(key);
    if (digits) {
      const byIndex = sources[Number(digits[1]) - 1];
      if (byIndex) urls.push(byIndex.url);
    }
  }
  return [...new Set(urls)];
}

const META = /^\s*(?:[-*]\s*)?\**\s*(name|candidate|full name|alias|also known as|aka|nickname|party|political party|slogan|facebook|facebook page|official facebook)\s*\**\s*[:\-–]\s*\**\s*(.+?)\s*$/i;
const SKIP_SECTION = /\b(sources?|references?|bibliography|citations?|methodology|method|how this was compiled|search log|queries)\b/i;
const UNSURE_SECTION = /\b(unverified|unconfirmed|gaps?|could not (?:verify|find)|not found|conflicting|disputed|open questions?|caveats?|limitations|rumou?rs?)\b/i;
const PLEDGE_SECTION = /\b(pledges?|manifesto|agenda|priorit(?:y|ies)|promises?|campaign (?:plan|promises|issues)|policy (?:positions?|platform)|platform)\b/i;

export interface ParsedResearch {
  candidateName?: string;
  alias?: string;
  party?: string;
  slogan?: string;
  facebookPage?: string;
  pledges: SourcedFact[];
  facts: SourcedFact[];
  unsourced: string[];
  unsourcedBySection: { section: string; text: string }[];
  sources: SourceRef[];
}

export function parseResearch(markdown: string, sourcesIn: SourceRef[]): ParsedResearch {
  const sources = [...sourcesIn];
  const result: ParsedResearch = { pledges: [], facts: [], unsourced: [], unsourcedBySection: [], sources };
  let section = "";
  let inCode = false;
  let h1: string | undefined;
  const seen = new Set<string>();

  const handle = (raw: string) => {
    const line = raw.trim();
    if (!line) return;
    const meta = META.exec(line);
    if (meta && !UNSURE_SECTION.test(section)) {
      const key = meta[1].toLowerCase();
      const value = cleanText(meta[2]);
      const link = /\((https?:\/\/[^)]+)\)/.exec(meta[2])?.[1] ?? /https?:\/\/\S+/.exec(meta[2])?.[0];
      if (/facebook/.test(key)) result.facebookPage = link ?? value;
      else if (/^(name|candidate|full name)$/.test(key)) result.candidateName ??= value;
      else if (/alias|aka|nickname|known/.test(key)) result.alias ??= value;
      else if (/party/.test(key)) result.party ??= value;
      else if (/slogan/.test(key)) result.slogan ??= value;
      return;
    }
    const text = cleanText(line);
    if (text.length < 12) return;
    const key = text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const urls = citationsOf(line, sources);
    for (const url of urls) {
      if (!sources.some((s) => s.url === url)) sources.push({ id: String(sources.length + 1), url, title: url });
    }
    if (UNSURE_SECTION.test(section) || urls.length === 0) {
      result.unsourced.push(text);
      result.unsourcedBySection.push({ section, text });
      return;
    }
    const fact: SourcedFact = { text, sourceUrls: urls };
    (PLEDGE_SECTION.test(section) ? result.pledges : result.facts).push(fact);
  };

  for (const rawLine of markdown.split(/\r?\n/)) {
    if (/^\s*```/.test(rawLine)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(rawLine);
    if (heading) {
      if (heading[1].length === 1 && !h1) h1 = cleanText(heading[2]);
      section = cleanText(heading[2]);
      continue;
    }
    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(rawLine)) continue;
    if (SKIP_SECTION.test(section) && !PLEDGE_SECTION.test(section)) continue;
    const bullet = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(rawLine);
    if (bullet) {
      handle(bullet[1]);
      continue;
    }
    if (/^\s*\|/.test(rawLine)) {
      if (/^\s*\|[\s:|-]+\|?\s*$/.test(rawLine)) continue;
      const cells = rawLine.split("|").map((cell) => cell.trim()).filter(Boolean);
      if (cells.length) handle(cells.join(" — "));
      continue;
    }
    if (rawLine.trim().startsWith(">")) continue;
    handle(rawLine.replace(/^\s+/, ""));
  }
  if (!result.candidateName && h1) {
    // e.g. "Public-source research: Hon. Edward Onyango (“Bob CEO”)" -> name "Hon. Edward Onyango", alias "Bob CEO"
    const afterColon = h1.includes(":") ? h1.slice(h1.indexOf(":") + 1) : h1;
    const alias = /[(“"‘]\s*[“"‘]?\s*([^()“”"‘’]{2,40}?)\s*[”"’]?\s*[)”"’]/.exec(afterColon)?.[1];
    const name = afterColon.replace(/\(.*$/, "").replace(/[“"].*$/, "").trim();
    result.candidateName = name || h1;
    if (alias && !result.alias) result.alias = alias.trim();
  }
  return result;
}

export interface ImportOptions {
  facebookPage?: string;
  candidateName?: string;
  rules?: Partial<ContentRules>;
  /** Claim entries from sources.json. When present they are the fact list and the markdown only supplies identity and gaps. */
  claims?: SourcedFact[];
}

export function mergeResearchIntoProfile(existing: CampaignProfile, parsed: ParsedResearch, options: ImportOptions = {}): CampaignProfile {
  const rules: ContentRules = { ...DEFAULT_RULES, ...(options.rules ?? {}) };
  const claimMode = (options.claims?.length ?? 0) > 0;
  const candidates = claimMode ? (options.claims as SourcedFact[]) : [...parsed.facts, ...parsed.pledges];
  const kept: SourcedFact[] = [];
  const withheld: WithheldFact[] = [];
  const notes: string[] = claimMode ? parsed.unsourcedBySection.filter((entry) => /\bgaps?\b|nothing reliable/i.test(entry.section)).map((entry) => entry.text) : [...parsed.unsourced];
  for (const fact of candidates) {
    const url = fact.sourceUrls[0];
    const violations = ruleViolations(fact.text, rules);
    if (violations.length) {
      // Drop only whole trailing sentences that break a rule, and only when the main (first) sentence is clean.
      const sentences = fact.text.split(/(?<=[.!?])\s+/).filter(Boolean);
      const clean = sentences.filter((sentence) => ruleViolations(sentence, rules).length === 0);
      if (sentences.length > 1 && clean.length > 0 && clean[0] === sentences[0] && clean.join(" ").length >= 60) {
        const removed = sentences.filter((sentence) => !clean.includes(sentence)).join(" ");
        kept.push({ ...fact, text: clean.join(" ") });
        withheld.push({ text: removed, sourceUrl: url, reason: `Sentence removed from a usable claim: ${violations.join("; ")}` });
      } else {
        withheld.push({ text: fact.text, sourceUrl: url, reason: `Withheld: ${violations.join("; ")}` });
      }
    } else if (!rules.useWeeklyCitizenClaims && fact.sourceUrls.every(isWeeklyCitizen)) {
      withheld.push({ text: fact.text, sourceUrl: url, reason: "Withheld: Weekly Citizen claims are switched off" });
    } else if (fact.confidence === "unverified") {
      notes.push(`(unverified) ${fact.text}`);
    } else {
      kept.push(fact);
    }
  }
  const alias = parsed.alias || existing.alias;
  const pledgeTexts = claimMode ? [] : parsed.pledges.map((fact) => fact.text);
  return {
    ...existing,
    candidateName: options.candidateName || parsed.candidateName || existing.candidateName,
    alias,
    party: "", // The campaign decided drafts never mention a party, so none is stored.
    slogan: parsed.slogan || existing.slogan,
    pledges: pledgeTexts,
    verifiedFacts: kept.map((fact) => fact.text),
    facts: kept,
    sources: parsed.sources,
    unsourcedNotes: notes,
    withheld,
    contentRules: rules,
    facebookPage: options.facebookPage || rules.facebookPageOfficial || parsed.facebookPage || existing.facebookPage,
    importedAt: new Date().toISOString(),
  };
}
