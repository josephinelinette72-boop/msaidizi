import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  BadRequestError,
  RateLimitError,
} from "openai";

/** Shown in the UI when the model cannot answer. Logs keep the real reason. */
export const UNAVAILABLE_MESSAGE = "Assistant is unavailable right now, try again shortly.";

/** Server-side / log message only. Never send this to the browser. */
export function missingKeyMessage(): string {
  const groq = (process.env.LLM_PROVIDER ?? "groq").trim().toLowerCase() !== "xai";
  return groq
    ? "API key missing or invalid (set GROQ_API_KEY in .env.local, or switch LLM_PROVIDER)"
    : "API key missing or invalid (set XAI_API_KEY in .env.local, or set LLM_PROVIDER=groq with GROQ_API_KEY)";
}

export function describeError(error: unknown): string {
  if (error instanceof AuthenticationError) return missingKeyMessage();
  if (error instanceof RateLimitError) return "Rate limited, retry";
  if (error instanceof BadRequestError) return `Request rejected (400): ${error.message}`;
  if (error instanceof APIConnectionTimeoutError || error instanceof APIConnectionError) {
    return "Could not reach API";
  }
  if (error instanceof APIError) return `API error ${error.status}`;
  if (error instanceof Error) return error.message;
  return "Something went wrong";
}

export function isProviderFailure(error: unknown): boolean {
  if (
    error instanceof AuthenticationError ||
    error instanceof RateLimitError ||
    error instanceof APIConnectionTimeoutError ||
    error instanceof APIConnectionError ||
    error instanceof APIError
  ) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return /API key missing|invalid_api_key|authentication|unauthorized|rate limit|could not reach api|ECONNRESET|ETIMEDOUT/i.test(
    message,
  );
}

export function logLlmError(context: string, error: unknown) {
  console.error(`[llm] ${context}: ${describeError(error)}`);
}

/** JSON body for the browser. Provider failures become UNAVAILABLE_MESSAGE. */
export function llmFailureResponse(context: string, error: unknown, status = 502): Response {
  logLlmError(context, error);
  const publicFacing = isProviderFailure(error);
  return Response.json(
    { error: publicFacing ? UNAVAILABLE_MESSAGE : describeError(error) },
    { status: publicFacing ? (status === 400 ? 502 : status) : status },
  );
}

export function unavailableResponse(context: string): Response {
  logLlmError(context, new Error(missingKeyMessage()));
  return Response.json({ error: UNAVAILABLE_MESSAGE }, { status: 503 });
}
