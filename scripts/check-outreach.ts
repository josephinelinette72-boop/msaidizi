/**
 * Guardrail and flow checks for the outreach features.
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

async function main() {
  const { getProfile } = await import("../src/lib/store");
  const { importResearch } = await import("../src/lib/outreach/import-server");
  const { checkOutreachText, composeFinalText } = await import("../src/lib/outreach/guardrails");
  const drafts = await import("../src/lib/outreach/drafts");
  const store = await import("../src/lib/outreach/store");
  const { llmStatus, hasApiKey } = await import("../src/lib/agent/client");

  // Empty states: nothing is seeded.
  ok("profile starts empty", (await getProfile()).candidateName === "");
  ok("news starts empty", (await store.listNews()).length === 0);
  ok("drafts start empty", (await store.listDrafts()).length === 0);
  const { list } = await import("../src/lib/store");
  ok("cases start empty (no sample data)", (await list("cases")).length === 0);
  ok("channels start empty (no sample data)", (await list("channels")).length === 0);
  await throws("a draft cannot be written before the profile exists", () => drafts.createDraft({ title: "t", body: "b", sourceUrls: ["https://example.org/x"] }), /not recognised|Cite/);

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
      const joined = (profile.verifiedFacts ?? []).join("\n");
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
    // The remaining checks need a profile and a source. Use the importer's own parser on a minimal claim list.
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
  ];
  for (const [label, text] of blocked) {
    const result = await checkOutreachText(text);
    ok(`blocks: ${label}`, !result.ok, result.blocking.join("; "));
  }
  const fine = await checkOutreachText("A free medical camp is running in Nyalenda this Friday. Which ward should be next?");
  ok("allows a plain, civil post", fine.ok, fine.blocking.join("; "));

  // Draft workflow: draft -> approved -> sent_to_buffer, human approval mandatory, source mandatory.
  await throws("draft without a source is rejected", () => drafts.createDraft({ title: "t", body: "A civil update.", sourceUrls: [] }));
  await throws("draft citing an unknown URL is rejected", () => drafts.createDraft({ title: "t", body: "A civil update.", sourceUrls: ["https://unknown.example/none"] }), /not recognised/);
  const draft = await drafts.createDraft({ title: "Check", body: "A free medical camp is running in Nyalenda. Which ward is next?", sourceUrls: [firstSource] });
  ok("new draft has status draft", draft.status === "draft");
  ok("draft is not offered to n8n", (await drafts.claimOutbox()).length === 0);
  await throws("approval needs the human confirmation", () => drafts.approveDraft(draft.id, false), /Confirm/);
  const approved = await drafts.approveDraft(draft.id, true);
  ok("approved by a person", approved.status === "approved" && Boolean(approved.approvedAt));
  const out = await drafts.claimOutbox();
  ok("outbox hands out the approved draft once", out.length === 1 && (await drafts.claimOutbox()).length === 0);
  ok("outbox text carries the source and the campaign disclosure", out[0].text.includes(`Source: ${firstSource}`) && out[0].text.includes(`campaign team of ${name}`));
  ok("final text composes as expected", out[0].text === composeFinalText({ body: draft.body, sourceUrls: [firstSource], candidateName: name }));
  const edited = await drafts.updateDraft(draft.id, { body: "A free medical camp runs in Nyalenda on Friday. Where next?" });
  ok("editing an approved draft sends it back to draft", edited.status === "draft" && !edited.approvedAt);
  await drafts.approveDraft(draft.id, true);
  await drafts.claimOutbox();
  await drafts.recordPushResult(draft.id, { ok: false, error: "simulated failure" });
  ok("a failed push stays approved and is retried", (await store.listDrafts())[0].status === "approved");
  const final = await drafts.recordPushResult(draft.id, { ok: true, bufferPostId: "buf-1", mode: "draft" });
  ok("a successful push becomes sent_to_buffer", final.status === "sent_to_buffer");
  await throws("a sent draft cannot be edited", () => drafts.updateDraft(draft.id, { body: "changed" }), /already sent/);
  const bad = await drafts.createDraft({ title: "Bad", body: "He is the best ODM man.", sourceUrls: [firstSource] });
  await throws("a guardrail failure blocks approval", () => drafts.approveDraft(bad.id, true), /party/);

  // News ingest dedupe.
  const first = await store.ingestNews({ items: [{ url: "https://news.example/a?utm_source=x", title: "Headline A", source: "Example" }], origin: "n8n" });
  const again = await store.ingestNews({ items: [{ url: "https://www.news.example/a", title: "Headline A again", source: "Example" }], origin: "n8n" });
  ok("news ingest adds once and dedupes by URL", first.added === 1 && again.added === 0 && again.duplicates === 1);
  ok("ingested news becomes a citable source", (await store.resolveSources(["https://news.example/a"])).ok.length === 1);

  // n8n auth.
  const { n8nAuth } = await import("../src/lib/outreach/n8n-auth");
  ok("n8n route rejects a missing token", n8nAuth(new Request("http://x/api/n8n/outbox"))?.status === 401);
  ok("n8n route accepts the token", n8nAuth(new Request("http://x/api/n8n/outbox", { headers: { authorization: `Bearer ${process.env.INGEST_TOKEN}` } })) === null);

  // Provider switch.
  delete process.env.LLM_MODEL;
  process.env.LLM_PROVIDER = "groq";
  delete process.env.GROQ_API_KEY;
  const status = llmStatus();
  ok("groq provider: base model is gpt-oss-120b", status.model === "openai/gpt-oss-120b" && status.provider === "groq");
  ok("groq provider: search is off", status.webSearch === false && status.xSearch === false);
  ok("groq provider: missing key detected", hasApiKey() === false);
  process.env.LLM_PROVIDER = "nope";
  ok("an invalid provider is reported, not guessed", llmStatus().error !== null);
  delete process.env.LLM_PROVIDER;
  ok("default provider is groq", llmStatus().provider === "groq");

  const { UNAVAILABLE_MESSAGE, llmFailureResponse, unavailableResponse } = await import("../src/lib/errors");
  ok("public unavailable message does not mention keys", !/api key|GROQ|XAI|\.env/i.test(UNAVAILABLE_MESSAGE));
  const missing = unavailableResponse("test");
  const missingBody = (await missing.json()) as { error: string };
  ok("unavailable response is the public message", missingBody.error === UNAVAILABLE_MESSAGE);
  const failed = llmFailureResponse("test", new Error("API key missing or invalid (set GROQ_API_KEY)"));
  const failedBody = (await failed.json()) as { error: string };
  ok("provider failures are rewritten for the client", failedBody.error === UNAVAILABLE_MESSAGE && !/GROQ|API key/i.test(failedBody.error));


  console.log(failures ? `\n${failures} check(s) failed` : "\nAll outreach checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
