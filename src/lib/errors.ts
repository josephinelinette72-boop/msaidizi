import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  BadRequestError,
  RateLimitError,
} from "openai";

export function missingKeyMessage(): string {
  const groq = (process.env.LLM_PROVIDER ?? "").trim().toLowerCase() === "groq";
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
