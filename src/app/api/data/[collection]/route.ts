import { connection } from "next/server";
import { assertPublishable } from "@/lib/compliance";
import { omitId } from "@/lib/omit-id";
import { INPUT_SCHEMAS, consentProblem, formatIssues, joinMessages } from "@/lib/schemas";
import { create, get, list, remove, update } from "@/lib/store";
import { COLLECTIONS, type CollectionName, type Post } from "@/lib/types";

function isCollection(value: string): value is CollectionName {
  return (COLLECTIONS as readonly string[]).includes(value);
}

async function readJson(request: Request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function GET(_request: Request, context: { params: Promise<{ collection: string }> }) {
  await connection();
  const { collection } = await context.params;
  if (!isCollection(collection)) return Response.json({ error: "Unknown collection" }, { status: 404 });
  return Response.json({ items: await list(collection) });
}

export async function POST(request: Request, context: { params: Promise<{ collection: string }> }) {
  await connection();
  const { collection } = await context.params;
  if (!isCollection(collection)) return Response.json({ error: "Unknown collection" }, { status: 404 });
  const body = await readJson(request);
  if (!body || typeof body !== "object") {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }
  const consent = collection === "cases" ? consentProblem(body) : null;
  const parsed = INPUT_SCHEMAS[collection].safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: joinMessages([consent, formatIssues(parsed.error)]) }, { status: 400 });
  }
  if (consent) return Response.json({ error: consent }, { status: 400 });
  try {
    if (collection === "posts") await assertPublishable(parsed.data as Post);
    const item = await create(collection, omitId(parsed.data) as never);
    return Response.json({ item }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not save" }, { status: 400 });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ collection: string }> }) {
  await connection();
  const { collection } = await context.params;
  if (!isCollection(collection)) return Response.json({ error: "Unknown collection" }, { status: 404 });
  const body = await readJson(request);
  if (!body || typeof body !== "object" || typeof (body as { id?: unknown }).id !== "string") {
    return Response.json({ error: "id is required" }, { status: 400 });
  }
  const id = (body as { id: string }).id;
  const existing = await get(collection, id);
  if (!existing) return Response.json({ error: "Record not found" }, { status: 404 });
  const merged = { ...existing, ...(body as object), id };
  const consent = collection === "cases" ? consentProblem(merged) : null;
  const parsed = INPUT_SCHEMAS[collection].safeParse(merged);
  if (!parsed.success) {
    return Response.json({ error: joinMessages([consent, formatIssues(parsed.error)]) }, { status: 400 });
  }
  if (consent) return Response.json({ error: consent }, { status: 400 });
  try {
    if (collection === "posts") await assertPublishable(parsed.data as Post);
    const item = await update(collection, id, parsed.data as never);
    return Response.json({ item });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not save" }, { status: 400 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ collection: string }> }) {
  await connection();
  const { collection } = await context.params;
  if (!isCollection(collection)) return Response.json({ error: "Unknown collection" }, { status: 404 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!id) return Response.json({ error: "id is required" }, { status: 400 });
  try {
    await remove(collection, id);
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not delete" }, { status: 404 });
  }
}

