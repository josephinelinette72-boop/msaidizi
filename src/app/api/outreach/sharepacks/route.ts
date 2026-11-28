import { connection } from "next/server";
import { getProfile } from "@/lib/store";
import { checkSharePack } from "@/lib/outreach/generate";
import { composeShareText } from "@/lib/outreach/guardrails";
import { listSharePacks } from "@/lib/outreach/store";

export async function GET() {
  await connection();
  const [packs, profile] = await Promise.all([listSharePacks(), getProfile()]);
  const items = await Promise.all(
    packs.map(async (pack) => ({
      ...pack,
      checks: await checkSharePack(pack, profile.candidateName),
      posts: pack.posts.map((post) => ({ ...post, shareText: composeShareText({ text: post.text, sourceUrls: post.sourceUrls, candidateName: profile.candidateName }) })),
      talkingPoints: pack.talkingPoints.map((point) => ({ ...point, shareText: composeShareText({ text: point.text, sourceUrls: point.sourceUrls, candidateName: profile.candidateName }) })),
    })),
  );
  return Response.json({ items });
}
