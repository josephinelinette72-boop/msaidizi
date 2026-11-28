import { connection } from "next/server";
import { getProfile } from "@/lib/store";
import { composeShareText, VOLUNTEER_RULES } from "@/lib/outreach/guardrails";
import { listSharePacks } from "@/lib/outreach/store";

// Plain-text export for an approved pack, to send to real volunteers. A draft pack cannot be exported.
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  const [packs, profile] = await Promise.all([listSharePacks(), getProfile()]);
  const pack = packs.find((item) => item.id === id);
  if (!pack) return Response.json({ error: "Share pack not found" }, { status: 404 });
  if (pack.status !== "approved") return Response.json({ error: "Approve the pack before exporting it." }, { status: 409 });
  const lines = [
    `${profile.candidateName} campaign: volunteer share pack for ${pack.date}`,
    "",
    "Rules for sharing",
    ...VOLUNTEER_RULES.map((rule) => `- ${rule}`),
    "",
    "READY-TO-SHARE POSTS",
    ...pack.posts.flatMap((post, index) => [`#${index + 1}`, composeShareText({ text: post.text, sourceUrls: post.sourceUrls, candidateName: profile.candidateName }), ""]),
    "TALKING POINTS",
    ...pack.talkingPoints.flatMap((point) => [`- ${point.text} (${point.sourceUrls.join(", ")})`]),
    "",
  ];
  return new Response(lines.join("\n"), {
    headers: { "content-type": "text/plain; charset=utf-8", "content-disposition": `attachment; filename="share-pack-${pack.date}.txt"` },
  });
}
