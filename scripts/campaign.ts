import { existsSync, readdirSync, readFileSync } from "fs";
import path from "path";
import { z, ZodError } from "zod";
import { assertPublishable, checkCompliance } from "../src/lib/compliance";
import { omitId } from "../src/lib/omit-id";
import { INPUT_SCHEMAS, consentProblem, formatIssues, joinMessages } from "../src/lib/schemas";
import { create, get, getProfile, list, update } from "../src/lib/store";
import { ageInDays } from "../src/lib/time";
import { importResearch } from "../src/lib/outreach/import-server";
import { listDrafts, listFlags, listNews, listSharePacks } from "../src/lib/outreach/store";
import {
  CASE_CATEGORIES,
  CASE_STATUSES,
  CHANNEL_PLATFORMS,
  COLLECTIONS,
  EVENT_KINDS,
  LESSON_KINDS,
  POST_PLATFORMS,
  POST_STATUSES,
  WARDS,
  WARD_OR_WIDE,
  withoutAdminPhone,
  type CollectionName,
  type Post,
} from "../src/lib/types";

const checkSchema = z
  .object({
    text: z.string(),
    language: z.string().optional(),
    platform: z.string().optional(),
    purpose: z.string().optional(),
    ward: z.string().optional(),
  })
  .strict();

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function print(value: unknown) {
  console.log(JSON.stringify(value, null, 2));
}

function isCollection(value: string | undefined): value is CollectionName {
  return Boolean(value && (COLLECTIONS as readonly string[]).includes(value));
}

function readPayload(source?: string) {
  const raw = !source || source === "-" ? readFileSync(0, "utf8") : source;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    fail("Invalid JSON");
  }
}

function sanitize(collection: string, value: unknown): unknown {
  if (collection !== "channels" || !value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => withoutAdminPhone(item));
  return withoutAdminPhone(value as { adminPhone?: string });
}

function matches(item: object, key: string, value: string) {
  const current = (item as Record<string, unknown>)[key];
  if (typeof current === "boolean" || typeof current === "number") return String(current) === value;
  return current === value;
}

async function stats() {
  const now = Date.now();
  const [cases, channels, posts, events] = await Promise.all([
    list("cases"),
    list("channels"),
    list("posts"),
    list("events"),
  ]);
  const wards: Record<string, unknown> = {};
  for (const ward of WARDS) {
    const wardCases = cases.filter((item) => item.ward === ward);
    const open = wardCases.filter((item) => item.status !== "resolved");
    const openByCategory: Record<string, number> = {};
    for (const item of open) openByCategory[item.category] = (openByCategory[item.category] ?? 0) + 1;
    const wardChannels = channels.filter((channel) => channel.ward === ward);
    wards[ward] = {
      openCases: open.length,
      resolvedCases: wardCases.filter((item) => item.status === "resolved").length,
      openByCategory,
      oldestOpenDays: open.reduce((max, item) => Math.max(max, ageInDays(item.createdAt, now)), 0),
      channels: wardChannels.length,
      members: wardChannels.reduce((sum, channel) => sum + (channel.members ?? 0), 0),
    };
  }
  const wide = channels.filter((channel) => channel.ward === "Constituency-wide");
  const postPipeline = { idea: 0, draft: 0, approved: 0, scheduled: 0, posted: 0 };
  for (const post of posts) postPipeline[post.status] += 1;
  return {
    wards,
    constituencyWide: {
      channels: wide.length,
      members: wide.reduce((sum, channel) => sum + (channel.members ?? 0), 0),
    },
    postPipeline,
    upcomingEvents: events
      .filter((event) => Date.parse(event.startsAt) >= now)
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
  };
}

function help() {
  console.log(`Usage: npm run -s campaign -- <command>

profile
stats
list <collection> [key=value ...]
get <collection> <id>
add <collection> [json | -]
update <collection> <id> [json | -]
check '<json {text,language,platform}>'
import-profile [dir]     load the candidate research (a .md file plus sources.json) into the profile
outreach-stats           counts for news, drafts, share packs and comment flags
help

Collections: ${COLLECTIONS.join(", ")}
Wards: ${WARDS.join(", ")} | Constituency-wide
Case categories: ${CASE_CATEGORIES.join(", ")}
Case statuses: ${CASE_STATUSES.join(", ")}
Channel platforms: ${CHANNEL_PLATFORMS.join(", ")}
Post platforms: ${POST_PLATFORMS.join(", ")}
Post statuses: ${POST_STATUSES.join(", ")}
Event kinds: ${EVENT_KINDS.join(", ")}
Lesson kinds: ${LESSON_KINDS.join(", ")}
Ward targets: ${WARD_OR_WIDE.join(", ")}

adminPhone is never printed. Contact details on a case need consent: true.
Writes go through the same schemas as the console. Do not edit data/*.json directly.`);
}

async function add(collection: CollectionName, source?: string) {
  const payload = readPayload(source);
  const consent = collection === "cases" ? consentProblem(payload) : null;
  const parsed = INPUT_SCHEMAS[collection].safeParse(payload);
  if (!parsed.success) fail(joinMessages([consent, formatIssues(parsed.error)]));
  if (consent) fail(consent);
  if (collection === "posts") await assertPublishable(parsed.data as Post);
  print(sanitize(collection, await create(collection, omitId(parsed.data) as never)));
}

async function patch(collection: CollectionName, id: string, source?: string) {
  const existing = await get(collection, id);
  if (!existing) fail("Record not found");
  const payload = readPayload(source);
  const merged = { ...existing, ...(payload as object), id };
  const consent = collection === "cases" ? consentProblem(merged) : null;
  const parsed = INPUT_SCHEMAS[collection].safeParse(merged);
  if (!parsed.success) fail(joinMessages([consent, formatIssues(parsed.error)]));
  if (consent) fail(consent);
  if (collection === "posts") await assertPublishable(parsed.data as Post);
  print(sanitize(collection, await update(collection, id, parsed.data as never)));
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "help") {
    help();
    return;
  }
  if (command === "profile") {
    print(await getProfile());
    return;
  }
  if (command === "stats") {
    print(await stats());
    return;
  }
  if (command === "import-profile") {
    const dir = path.resolve(args[0] ?? process.env.CANDIDATE_RESEARCH_DIR ?? "candidate-research");
    if (!existsSync(dir)) fail(`Folder not found: ${dir}. Pass the folder holding the research .md and sources.json.`);
    const files = readdirSync(dir);
    const md = files.includes("edward-onyango.md") ? "edward-onyango.md" : files.filter((name) => name.endsWith(".md"))[0];
    if (!md) fail(`No .md research file in ${dir}`);
    const sourcesPath = path.join(dir, "sources.json");
    let sources: unknown = [];
    if (existsSync(sourcesPath)) {
      try {
        sources = JSON.parse(readFileSync(sourcesPath, "utf8"));
      } catch {
        fail("sources.json is not valid JSON");
      }
    }
    let decisions: unknown;
    const decisionsPath = path.join(dir, "user-decisions.json");
    if (existsSync(decisionsPath)) {
      try {
        decisions = JSON.parse(readFileSync(decisionsPath, "utf8"));
      } catch {
        fail("user-decisions.json is not valid JSON");
      }
    }
    const result = await importResearch({ markdown: readFileSync(path.join(dir, md), "utf8"), sources, decisions });
    print({ file: md, ...result.counts, candidateName: result.profile.candidateName });
    return;
  }
  if (command === "outreach-stats") {
    const [news, drafts, packs, flags] = await Promise.all([listNews(), listDrafts(), listSharePacks(), listFlags()]);
    const byStatus: Record<string, number> = {};
    for (const draft of drafts) byStatus[draft.status] = (byStatus[draft.status] ?? 0) + 1;
    print({
      newsItems: news.length,
      drafts: byStatus,
      sharePacks: packs.length,
      openFlags: flags.filter((flag) => flag.status === "open" && flag.flagged).length,
    });
    return;
  }
  if (command === "check") {
    const parsed = checkSchema.safeParse(readPayload(args[0]));
    if (!parsed.success) fail(formatIssues(parsed.error));
    print(await checkCompliance(parsed.data));
    return;
  }
  if (!isCollection(args[0]) && command !== "list" && command !== "get" && command !== "add" && command !== "update") {
    fail(`Unknown command: ${command}`);
  }
  if (command === "list") {
    if (!isCollection(args[0])) fail("Unknown collection");
    let items = await list(args[0]);
    for (const filter of args.slice(1)) {
      const eq = filter.indexOf("=");
      if (eq <= 0) fail(`Bad filter ${filter}`);
      const key = filter.slice(0, eq);
      const value = filter.slice(eq + 1);
      items = items.filter((item) => matches(item, key, value)) as typeof items;
    }
    print(sanitize(args[0], items));
    return;
  }
  if (command === "get") {
    if (!isCollection(args[0]) || !args[1]) fail("Usage: get <collection> <id>");
    const item = await get(args[0], args[1]);
    if (!item) fail("Record not found");
    print(sanitize(args[0], item));
    return;
  }
  if (command === "add") {
    if (!isCollection(args[0])) fail("Unknown collection");
    await add(args[0], args[1]);
    return;
  }
  if (command === "update") {
    if (!isCollection(args[0]) || !args[1]) fail("Usage: update <collection> <id> [json | -]");
    await patch(args[0], args[1], args[2]);
    return;
  }
  fail(`Unknown command: ${command}`);
}

main().catch((error: unknown) => {
  if (error instanceof ZodError) fail(formatIssues(error));
  fail(error instanceof Error ? error.message : "Command failed");
});
