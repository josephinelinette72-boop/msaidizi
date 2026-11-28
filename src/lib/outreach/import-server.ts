import "server-only";
import { getProfile, saveProfile } from "@/lib/store";
import { parseDecisions } from "@/lib/outreach/content-rules";
import { mergeResearchIntoProfile, parseClaims, parseResearch, parseSources } from "@/lib/outreach/profile-import";

export async function importResearch(input: { markdown: string; sources: unknown; decisions?: unknown }) {
  const sources = parseSources(input.sources);
  const claims = parseClaims(input.sources);
  const parsed = parseResearch(input.markdown, sources);
  const existing = await getProfile();
  const rules = parseDecisions(input.decisions);
  const profile = mergeResearchIntoProfile(existing, parsed, {
    facebookPage: process.env.OFFICIAL_FACEBOOK_PAGE?.trim() || undefined,
    candidateName: process.env.CANDIDATE_NAME?.trim() || undefined,
    rules,
    claims,
  });
  if (!profile.candidateName) {
    throw new Error("The research file has no candidate name (add a 'Name: …' line or a top heading).");
  }
  const saved = await saveProfile(profile);
  return {
    profile: saved,
    counts: {
      facts: saved.facts?.length ?? 0,
      pledges: saved.pledges.length,
      sources: saved.sources?.length ?? 0,
      unsourced: saved.unsourcedNotes?.length ?? 0,
      withheld: saved.withheld?.length ?? 0,
    },
  };
}
