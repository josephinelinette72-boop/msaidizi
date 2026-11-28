import { connection } from "next/server";
import { findPublicMedia, readMediaFile } from "@/lib/media/store";

/**
 * Public image link for Buffer (PUBLIC_MEDIA_BASE_URL + /media/<token>.jpg). No sign-in, so Buffer can fetch it.
 * Only files attached to an approved or sent post are served, under a random token. Everything else is a 404.
 */
export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  await connection();
  const { file } = await context.params;
  const item = await findPublicMedia(file);
  if (!item) return new Response("Not found", { status: 404 });
  try {
    const data = await readMediaFile(item);
    return new Response(new Uint8Array(data), {
      headers: { "content-type": item.mime, "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
