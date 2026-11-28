import { APIConnectionError, APIConnectionTimeoutError, APIError, AuthenticationError, RateLimitError } from "openai";

/** Shown in the UI when the model cannot answer. Logs keep the real reason. */
export const UNAVAILABLE_MESSAGE = "Assistant is unavailable right now, try again shortly.";

/** Thrown when no provider is configured. Server logs only; the browser sees UNAVAILABLE_MESSAGE. */
export class NoProviderError extends Error {
  constructor() {
    super("No LLM provider configured (set GEMINI_API_KEY or GROQ_API_KEY in .env.local).");
  }
}

/** A request that does not fit a provider's free-tier limits. Treated like an outage: the next provider is tried. */
export class ProviderLimitError extends Error {}

export function describeError(error: unknown): string {
  if (error instanceof AuthenticationError) return "Provider rejected the credentials";
  if (error instanceof RateLimitError) return "Rate limited";
  if (error instanceof APIConnectionTimeoutError || error instanceof APIConnectionError) return "Could not reach the provider";
  if (error instanceof APIError) return `Provider error ${error.status}: ${error.message}`;
  if (error instanceof Error) return error.message;
  return "Something went wrong";
}

export function isProviderFailure(error: unknown): boolean {
  return error instanceof NoProviderError || error instanceof ProviderLimitError || error instanceof APIError || error instanceof APIConnectionError;
}

/** JSON body for the browser. Provider failures become UNAVAILABLE_MESSAGE; the real reason goes to the log. */
export function llmFailureResponse(context: string, error: unknown): Response {
  console.error(`[llm] ${context}: ${describeError(error)}`);
  if (isProviderFailure(error)) return Response.json({ error: UNAVAILABLE_MESSAGE }, { status: 503 });
  return Response.json({ error: error instanceof Error ? error.message : "Something went wrong" }, { status: 400 });
}
