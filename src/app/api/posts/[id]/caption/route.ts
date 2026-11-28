import { connection } from "next/server";
import sharp from "sharp";
import { llmFailureResponse, UNAVAILABLE_MESSAGE } from "@/lib/errors";
import { visionAvailable } from "@/lib/llm";
import { suggestCaption } from "@/lib/outreach/generate";
import { checkPost } from "@/lib/outreach/queue";
import { listQueue } from "@/lib/outreach/store";
import { getMedia, readMediaFile } from "@/lib/media/store";

/** Suggests a caption and alt text from the attached photo. Nothing is saved until the team applies it. */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  const post = (await listQueue()).find((item) => item.id === id);
  if (!post) return Response.json({ error: "Post not found" }, { status: 404 });
  if (post.status === "sent") return Response.json({ error: "Already sent to Buffer. Edit it in Buffer instead." }, { status: 400 });
  if (!post.mediaId) return Response.json({ error: "Attach a photo to the post first." }, { status: 400 });
  if (!visionAvailable()) return Response.json({ error: UNAVAILABLE_MESSAGE }, { status: 503 });
  const media = await getMedia(post.mediaId);
  if (!media) return Response.json({ error: "The attached image is no longer in the library." }, { status: 400 });
  try {
    // A graphic built on a photo is described from the photo itself; its printed text comes from the team.
    const source = media.graphic?.photoId ? ((await getMedia(media.graphic.photoId)) ?? media) : media;
    const small = await sharp(await readMediaFile(source)).resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
    const suggestion = await suggestCaption({ post, image: `data:image/jpeg;base64,${small.toString("base64")}` });
    const { checks, finalText } = await checkPost({ ...post, body: suggestion.body, sourceUrls: suggestion.sourceUrls, altText: suggestion.altText });
    return Response.json({ suggestion, checks, finalText });
  } catch (error) {
    return llmFailureResponse("caption", error);
  }
}
