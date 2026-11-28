import { connection } from "next/server";
import { getProfile, getSettings } from "@/lib/store";
import { llmAvailable } from "@/lib/llm";
import { planDays } from "@/lib/outreach/generate";
import { listChecked } from "@/lib/outreach/queue";
import { listBriefs, listNews } from "@/lib/outreach/store";

export async function GET() {
  await connection();
  const [profile, settings, news, briefs, posts] = await Promise.all([getProfile(), getSettings(), listNews(), listBriefs(), listChecked()]);
  return Response.json({
    candidateName: profile.candidateName,
    alias: profile.alias ?? null,
    factCount: profile.facts?.length ?? 0,
    assistantReady: llmAvailable(),
    posting: { mode: settings.postingMode, channelSet: Boolean(settings.bufferChannelId), morningTime: settings.morningTime, eveningTime: settings.eveningTime },
    brief: briefs[0] ?? null,
    news: news.slice(0, 80),
    days: planDays(),
    posts,
  });
}
