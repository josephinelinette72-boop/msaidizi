import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  BadRequestError,
  RateLimitError,
} from "openai";

export const MISSING_KEY_MESSAGE = "API key missing or invalid (set XAI_API_KEY in .env.local)";

export function describeError(error: unknown): string {
  if (error instanceof AuthenticationError) return MISSING_KEY_MESSAGE;
  if (error instanceof RateLimitError) return "Rate limited, retry";
  if (error instanceof BadRequestError) return `Request rejected (400): ${error.message}`;
  if (error instanceof APIConnectionTimeoutError || error instanceof APIConnectionError) {
    return "Could not reach API";
  }
  if (error instanceof APIError) return `API error ${error.status}`;
  if (error instanceof Error) return error.message;
  return "Something went wrong";
}
