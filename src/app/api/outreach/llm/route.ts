import { connection } from "next/server";
import { llmStatus } from "@/lib/agent/client";

export async function GET() {
  await connection();
  return Response.json(llmStatus());
}
