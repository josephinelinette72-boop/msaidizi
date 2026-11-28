import { existsSync, readdirSync, readFileSync } from "fs";
import path from "path";
import { getProfile, getSettings } from "../src/lib/store";
import { checkOutreachText } from "../src/lib/outreach/guardrails";
import { importResearch } from "../src/lib/outreach/import-server";
import { listNews, listQueue } from "../src/lib/outreach/store";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function print(value: unknown) {
  console.log(JSON.stringify(value, null, 2));
}

function readJsonFile(file: string, label: string): unknown {
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    fail(`${label} is not valid JSON`);
  }
}

const HELP = `Usage: npm run -s campaign -- <command>

  import-profile [dir]   Import the candidate research (.md, sources.json, user-decisions.json)
  profile                Print the stored candidate profile
  stats                  Counts of news items and queued posts by status
  check "<text>"         Run the outreach guardrails on a piece of text`;

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "help") return console.log(HELP);
  if (command === "profile") return print(await getProfile());
  if (command === "stats") {
    const [news, queue, settings] = await Promise.all([listNews(), listQueue(), getSettings()]);
    const posts: Record<string, number> = {};
    for (const post of queue) posts[post.status] = (posts[post.status] ?? 0) + 1;
    return print({ newsItems: news.length, posts, postingMode: settings.postingMode, bufferChannelSet: Boolean(settings.bufferChannelId) });
  }
  if (command === "check") {
    const text = args.join(" ").trim() || readFileSync(0, "utf8");
    return print(checkOutreachText(text, await getProfile()));
  }
  if (command === "import-profile") {
    const dir = path.resolve(args[0] ?? process.env.CANDIDATE_RESEARCH_DIR ?? "candidate-research");
    if (!existsSync(dir)) fail(`Folder not found: ${dir}. Pass the folder holding the research .md and sources.json.`);
    const files = readdirSync(dir);
    const md = files.includes("edward-onyango.md") ? "edward-onyango.md" : files.find((name) => name.endsWith(".md"));
    if (!md) fail(`No .md research file in ${dir}`);
    const result = await importResearch({
      markdown: readFileSync(path.join(dir, md), "utf8"),
      sources: readJsonFile(path.join(dir, "sources.json"), "sources.json") ?? [],
      decisions: readJsonFile(path.join(dir, "user-decisions.json"), "user-decisions.json"),
    });
    return print({ file: md, ...result.counts, candidateName: result.profile.candidateName });
  }
  fail(`Unknown command: ${command}\n\n${HELP}`);
}

main().catch((error: unknown) => fail(error instanceof Error ? error.message : "Command failed"));
