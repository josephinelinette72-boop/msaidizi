import { connection } from "next/server";
import { extensionFor } from "@/lib/media/types";
import { getMedia, readMediaFile } from "@/lib/media/store";

/** Signed-in only (the proxy guards /api). ?variant=thumb for the grid, ?download=1 to save the file. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  const item = await getMedia(id);
  if (!item) return Response.json({ error: "Image not found." }, { status: 404 });
  const url = new URL(request.url);
  const thumb = url.searchParams.get("variant") === "thumb";
  try {
    const data = await readMediaFile(item, thumb ? "thumb" : "full");
    const headers: Record<string, string> = {
      "content-type": thumb ? "image/jpeg" : item.mime,
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
    };
    if (url.searchParams.get("download") === "1") {
      const name = item.kind === "graphic" ? `campaign-graphic-${item.id.slice(0, 8)}` : `campaign-photo-${item.id.slice(0, 8)}`;
      headers["content-disposition"] = `attachment; filename="${name}.${extensionFor(item.mime)}"`;
    }
    return new Response(new Uint8Array(data), { headers });
  } catch {
    return Response.json({ error: "Image file is missing." }, { status: 404 });
  }
}
