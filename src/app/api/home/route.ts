import { connection } from "next/server";
import { getProfile, getSettings } from "@/lib/store";
import { llmAvailable, visionAvailable } from "@/lib/llm";
import { listMedia, publicMediaBase } from "@/lib/media/store";
import { planDays } from "@/lib/outreach/generate";
import { listChecked } from "@/lib/outreach/queue";
import { listBriefs, listNews } from "@/lib/outreach/store";

export async function GET() {
  await connection();
  const [profile, settings, news, briefs, posts] = await Promise.all([getProfile(), getSettings(), listNews(), listBriefs(), listChecked()]);
  const media = await listMedia();
  return Response.json({
    candidateName: profile.candidateName,
    alias: profile.alias ?? null,
    factCount: profile.facts?.length ?? 0,
    assistantReady: llmAvailable(),
    visionReady: visionAvailable(),
    media,
    publicMedia: Boolean(publicMediaBase()),
    posting: { mode: settings.postingMode, channelSet: Boolean(settings.bufferChannelId), morningTime: settings.morningTime, eveningTime: settings.eveningTime },
    brief: briefs[0] ?? null,
    news: news.slice(0, 80),
    days: planDays(),
    posts,
  });
}
