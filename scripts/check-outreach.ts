/**
 * Guardrail, queue, plan and provider checks.
 * Runs against a throwaway data folder. The strings below are test inputs for the guardrails only;
 * nothing here is ever written to the console's real data folder or shown in the app.
 *
 *   npm run check:outreach            (uses the research in ./candidate-research or CANDIDATE_RESEARCH_DIR)
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "fs";
import os from "os";
import path from "path";

process.env.CAMPAIGN_DATA_DIR = mkdtempSync(path.join(os.tmpdir(), "msaidizi-check-"));
process.env.INGEST_TOKEN = "test-token-0123456789abcdef";

let failures = 0;
function ok(name: string, condition: boolean, detail = "") {
  if (!condition) failures += 1;
  console.log(`${condition ? "PASS" : "FAIL"}  ${name}${!condition && detail ? ` — ${detail}` : ""}`);
}
async function throws(name: string, fn: () => Promise<unknown>, match?: RegExp) {
  try {
    await fn();
    ok(name, false, "did not throw");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    ok(name, match ? match.test(message) : true, message);
  }
}

function post(fields: Record<string, unknown>) {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), createdAt: now, updatedAt: now, status: "pending", pushAttempts: 0, origin: "news", title: "Check", body: "", sourceUrls: [], ...fields } as never;
}

async function main() {
  const { getProfile, saveSettings, getSettings } = await import("../src/lib/store");
  const { importResearch } = await import("../src/lib/outreach/import-server");
  const { checkOutreachText, composeFinalText } = await import("../src/lib/outreach/guardrails");
  const queue = await import("../src/lib/outreach/queue");
  const store = await import("../src/lib/outreach/store");
  const { planDays } = await import("../src/lib/outreach/generate");
  const llm = await import("../src/lib/llm");
  const { z } = await import("zod");

  // Empty states: nothing is seeded.
  ok("profile starts empty", (await getProfile()).candidateName === "");
  ok("news starts empty", (await store.listNews()).length === 0);
  ok("queue starts empty", (await store.listQueue()).length === 0);
  ok("settings default to Buffer drafts", (await getSettings()).postingMode === "draft");
  const early = await queue.checkPost({ body: "Hello", sourceUrls: [] });
  ok("a post cannot pass before the profile exists", !early.checks.ok && /profile/i.test(early.checks.blocking.join(" ")));

  // Importer against the real research, when present.
  const dir = path.resolve(process.env.CANDIDATE_RESEARCH_DIR ?? "candidate-research");
  let haveResearch = false;
  if (existsSync(dir)) {
    const md = readdirSync(dir).find((name) => name.endsWith(".md"));
    if (md) {
      haveResearch = true;
      const sourcesPath = path.join(dir, "sources.json");
      const decisionsPath = path.join(dir, "user-decisions.json");
      const result = await importResearch({
        markdown: readFileSync(path.join(dir, md), "utf8"),
        sources: existsSync(sourcesPath) ? JSON.parse(readFileSync(sourcesPath, "utf8")) : [],
        decisions: existsSync(decisionsPath) ? JSON.parse(readFileSync(decisionsPath, "utf8")) : undefined,
      });
      const profile = result.profile;
      ok("importer loads sourced facts", (profile.facts?.length ?? 0) > 0, `${profile.facts?.length}`);
      ok("every imported fact carries a source URL", (profile.facts ?? []).every((fact) => fact.sourceUrls.length > 0 && /^https?:\/\//.test(fact.sourceUrls[0])));
      const joined = (profile.facts ?? []).map((fact) => fact.text).join("\n");
      ok("no party mention reaches the facts", !/\b(ODM|UDA|Orange Democratic)\b/i.test(joined));
      ok("no family-relationship mention reaches the facts", !/grand(son|mother)|Grace\s+(Monica\s+)?Onyango/i.test(joined));
      ok("no spokesperson name reaches the facts", !/Makavi|Kavin/i.test(joined));
      ok("unverified claims are kept out of facts", !(profile.facts ?? []).some((fact) => fact.confidence === "unverified"));
      ok("party is not stored", profile.party === "");
      ok("official Facebook page is set", /facebook\.com\/p\/Hon-Edward-Onyango/.test(profile.facebookPage ?? ""));
    }
  }
  if (!haveResearch) {
    console.log("SKIP  importer checks (no research folder found; set CANDIDATE_RESEARCH_DIR)");
    await importResearch({
      markdown: "# Test subject\n",
      sources: [{ claim: "Test claim.", url: "https://example.org/article-1", date: "2026-01-01", confidence: "high" }],
    });
  }
  const profile = await getProfile();
  const name = profile.candidateName;
  const firstSource = profile.sources?.[0]?.url;
  if (!firstSource) throw new Error("No source available for flow checks");

  // Guardrails (test inputs only).
  const blocked: [string, string][] = [
    ["party mention", "Our aspirant is seeking the ODM ticket in 2027."],
    ["family relationship", "He is the grandson of a former mayor."],
    ["spokesperson", "As Kavin Makavi told reporters, the camp was a success."],
    ["fake persona", "As an ordinary citizen I just think he is the best."],
    ["fake accounts / bots", "Use your other accounts and auto-like every post."],
    ["spam", "Tag 20 friends and share to 15 groups now."],
    ["bribery", "Share this post and win airtime for sharing."],
    ["bribery phrase", "Come with your friends for lunch money after the rally."],
    ["phone number", "Call 0712345678 to join."],
    ["ethnic targeting", "Luo brothers must vote for him because he is one of us."],
    ["attacking a named person", "Hon. John Doe is corrupt and a thief."],
    ["IEBC claim without a source", "IEBC has confirmed the results."],
  ];
  for (const [label, text] of blocked) {
    const result = checkOutreachText(text, profile);
    ok(`blocks: ${label}`, !result.ok, result.blocking.join("; "));
  }
  const fine = checkOutreachText("A free medical camp is running in Nyalenda this Friday. Which ward should be next?", profile);
  ok("allows a plain, civil post", fine.ok, fine.blocking.join("; "));
  ok("a sports sponsorship is not mistaken for a paid ad", !checkOutreachText("He sponsored the women's league final.", profile).warnings.some((w) => /ad authorization/.test(w)));
  ok("a boosted post is flagged for ad rules", checkOutreachText("We will boost this post across Kisumu.", profile).warnings.some((w) => /ad authorization/.test(w)));

  // Queue: pending -> approved -> sent, human approval mandatory, source mandatory.
  const news = await store.ingestNews({ items: [{ url: "https://news.example/a?utm_source=x", title: "Headline A", source: "Example" }], origin: "n8n" });
  const again = await store.ingestNews({ items: [{ url: "https://www.news.example/a", title: "Headline A again", source: "Example" }], origin: "n8n" });
  ok("news ingest adds once and dedupes by URL", news.added === 1 && again.added === 0 && again.duplicates === 1);
  ok("ingested news becomes a citable source", (await store.resolveSources(["https://news.example/a"])).ok.length === 1);

  const a = post({ body: "A free medical camp is running in Nyalenda. Which ward is next?", sourceUrls: [firstSource] });
  await queue.addPosts([a]);
  const id = (a as { id: string }).id;
  ok("a new post is pending and not offered to n8n", (await store.listQueue())[0].status === "pending" && (await queue.claimOutbox()).length === 0);
  await throws("editing to an unknown source is rejected", () => queue.editPost(id, { sourceUrls: ["https://unknown.example/none"] }), /not on record/);
  await throws("approval needs the human confirmation", () => queue.approvePost(id, false), /Confirm/);
  const approved = await queue.approvePost(id, true);
  ok("approved by a person", approved.status === "approved" && Boolean(approved.approvedAt));
  await saveSettings({ bufferChannelId: "chan123", postingMode: "draft" });
  const out = await queue.claimOutbox();
  ok("outbox hands out the approved post once", out.length === 1 && (await queue.claimOutbox()).length === 0);
  ok("outbox carries the channel from Settings and draft mode", out[0].channelId === "chan123" && out[0].mode === "draft" && out[0].dueAt === null);
  ok("outbox text carries the source and the campaign disclosure", out[0].text.includes(`Source: ${firstSource}`) && out[0].text.includes(`campaign team of ${name}`));
  ok("final text composes as expected", out[0].text === composeFinalText({ body: approved.body, sourceUrls: [firstSource], candidateName: name }));
  const edited = await queue.editPost(id, { body: "A free medical camp runs in Nyalenda on Friday. Where next?" });
  ok("editing an approved post sends it back to review", edited.status === "pending" && !edited.approvedAt);
  await queue.approvePost(id, true);
  await queue.claimOutbox();
  await queue.recordPushResult(id, { ok: false, error: "simulated failure" });
  ok("a failed push stays approved and is retried", (await store.listQueue()).find((p) => p.id === id)?.status === "approved");
  const final = await queue.recordPushResult(id, { ok: true, bufferPostId: "buf-1", mode: "draft" });
  ok("a successful push becomes sent", final.status === "sent");
  await throws("a sent post cannot be edited", () => queue.editPost(id, { body: "changed" }), /Already sent/);
  await throws("a sent post cannot be deleted", () => queue.deletePost(id), /stay on record/);

  const bad = post({ body: "He is the best ODM man.", sourceUrls: [firstSource] });
  await queue.addPosts([bad]);
  await throws("a guardrail failure blocks approval", () => queue.approvePost((bad as { id: string }).id, true), /party/);
  const rejected = await queue.rejectPost((bad as { id: string }).id);
  ok("a post can be rejected", rejected.status === "rejected");
  ok("a rejected post can be restored", (await queue.reopenPost(rejected.id)).status === "pending");

  // Weekly plan: seven EAT days starting tomorrow; schedule mode sets dueAt only for future days.
  const days = planDays(new Date("2026-11-28T21:30:00Z")); // 00:30 EAT on 29 Nov
  ok("plan covers seven days starting tomorrow in EAT", days.length === 7 && days[0] === "2026-11-30" && days[6] === "2026-12-06", days.join(","));
  await saveSettings({ postingMode: "schedule", postTime: "18:00" });
  const future = planDays()[2];
  const planned = post({ origin: "plan", plannedFor: future, body: "A civil plan post. What do you think?", sourceUrls: [firstSource] });
  const past = post({ origin: "plan", plannedFor: "2020-01-01", body: "A late plan post. What do you think?", sourceUrls: [firstSource] });
  await queue.addPosts([planned, past]);
  await queue.approvePost((planned as { id: string }).id, true);
  await queue.approvePost((past as { id: string }).id, true);
  const scheduled = await queue.claimOutbox();
  const s1 = scheduled.find((p) => p.id === (planned as { id: string }).id);
  const s2 = scheduled.find((p) => p.id === (past as { id: string }).id);
  ok("schedule mode: future day gets dueAt at the post time (EAT)", s1?.mode === "schedule" && s1.dueAt === new Date(`${future}T18:00:00+03:00`).toISOString());
  ok("schedule mode: a day already past goes in as a draft, never posts instantly", s2?.mode === "draft" && s2.dueAt === null);

  // n8n auth.
  const { n8nAuth } = await import("../src/lib/outreach/n8n-auth");
  ok("n8n route rejects a missing token", n8nAuth(new Request("http://x/api/n8n/outbox"))?.status === 401);
  ok("n8n route accepts the token", n8nAuth(new Request("http://x/api/n8n/outbox", { headers: { authorization: `Bearer ${process.env.INGEST_TOKEN}` } })) === null);

  // Provider switch: gemini by default, groq as fallback, LLM_MODEL only for the primary.
  const saved = { p: process.env.LLM_PROVIDER, m: process.env.LLM_MODEL, g: process.env.GEMINI_API_KEY, q: process.env.GROQ_API_KEY, x: process.env.XAI_API_KEY };
  delete process.env.LLM_PROVIDER;
  delete process.env.LLM_MODEL;
  delete process.env.XAI_API_KEY;
  process.env.GEMINI_API_KEY = "test";
  process.env.GROQ_API_KEY = "test";
  ok("default provider is gemini", llm.primaryProvider() === "gemini" && llm.modelFor("gemini") === "gemini-3.6-flash");
  ok("gemini tries 3.5 Flash-Lite before falling back to groq", llm.attempts().map((a) => a.model).join(",") === "gemini-3.6-flash,gemini-3.5-flash-lite,openai/gpt-oss-120b");
  ok("groq is the fallback after gemini", llm.providerChain().join(",") === "gemini,groq");
  process.env.LLM_MODEL = "gemini-3.5-flash-lite";
  ok("LLM_MODEL applies to the primary only", llm.modelFor("gemini") === "gemini-3.5-flash-lite" && llm.modelFor("groq") === "openai/gpt-oss-120b");
  delete process.env.LLM_MODEL;
  delete process.env.GEMINI_API_KEY;
  ok("without a Gemini key, groq takes over", llm.providerChain().join(",") === "groq");
  process.env.LLM_PROVIDER = "groq";
  ok("LLM_PROVIDER=groq selects groq", llm.primaryProvider() === "groq");
  delete process.env.GROQ_API_KEY;
  ok("no keys: assistant reported unavailable", !llm.llmAvailable());

  const { UNAVAILABLE_MESSAGE, llmFailureResponse, NoProviderError } = await import("../src/lib/errors");
  ok("public unavailable message does not mention keys", !/api key|GROQ|GEMINI|XAI|\.env/i.test(UNAVAILABLE_MESSAGE));
  await throws("completeJson without a provider throws NoProviderError", () => llm.completeJson({ name: "x", system: "s", user: "u", schema: z.object({}) }), /No LLM provider/);
  const failedBody = (await llmFailureResponse("test", new NoProviderError()).json()) as { error: string };
  ok("provider failures are rewritten for the client", failedBody.error === UNAVAILABLE_MESSAGE);
  for (const [key, value] of [["LLM_PROVIDER", saved.p], ["LLM_MODEL", saved.m], ["GEMINI_API_KEY", saved.g], ["GROQ_API_KEY", saved.q], ["XAI_API_KEY", saved.x]] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }

  console.log(failures ? `\n${failures} check(s) failed` : "\nAll outreach checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
