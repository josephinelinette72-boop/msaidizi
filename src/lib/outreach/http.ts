import "server-only";
import { ZodError } from "zod";
import { formatIssues } from "@/lib/schemas";

export async function readBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function fail(error: unknown, status = 400): Response {
  if (error instanceof ZodError) return Response.json({ error: formatIssues(error) }, { status });
  return Response.json({ error: error instanceof Error ? error.message : "Something went wrong" }, { status });
}
