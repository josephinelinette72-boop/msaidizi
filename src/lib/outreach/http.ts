import "server-only";
import { ZodError } from "zod";

export async function readBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function formatIssues(error: ZodError): string {
  return error.issues.map((issue) => (issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message)).join(", ");
}

export function fail(error: unknown, status = 400): Response {
  if (error instanceof ZodError) return Response.json({ error: formatIssues(error) }, { status });
  return Response.json({ error: error instanceof Error ? error.message : "Something went wrong" }, { status });
}
