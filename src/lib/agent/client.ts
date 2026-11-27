import "server-only";
import OpenAI from "openai";
import { MISSING_KEY_MESSAGE } from "@/lib/errors";

export const MODEL = "grok-4.7";

export function createClient() {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) throw new Error(MISSING_KEY_MESSAGE);
  return new OpenAI({
    apiKey,
    baseURL: "https://api.x.ai/v1",
    timeout: 300_000,
  });
}
