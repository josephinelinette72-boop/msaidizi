import "server-only";
import { timingSafeEqual } from "crypto";

/**
 * The n8n routes skip the console password (n8n has no browser session) and use a bearer token instead.
 * The token only opens /api/n8n/*: ingest news, fetch approved posts, report a Buffer result.
 * It cannot approve anything, read cases, or call any other route.
 */
export function n8nAuth(request: Request): Response | null {
  const expected = process.env.INGEST_TOKEN?.trim();
  if (!expected || expected.length < 16) {
    return Response.json({ error: "Set INGEST_TOKEN (16+ characters) in the console's .env.local to enable n8n." }, { status: 503 });
  }
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const left = Buffer.from(given);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return Response.json({ error: "Invalid token." }, { status: 401 });
  }
  return null;
}
