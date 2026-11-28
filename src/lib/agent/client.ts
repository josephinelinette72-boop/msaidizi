import "server-only";
import OpenAI from "openai";
import { missingKeyMessage } from "@/lib/errors";

export type Provider = "xai" | "groq";

interface ProviderConfig {
  keyVar: string;
  baseURL: string;
  defaultModel: string;
  /** web_search and x_search are xAI server-side tools. No other provider runs them. */
  serverSearch: boolean;
  /** `store` and `prompt_cache_key` are accepted by xAI and rejected by Groq's Responses API. */
  stateOptions: boolean;
}

const PROVIDERS: Record<Provider, ProviderConfig> = {
  xai: {
    keyVar: "XAI_API_KEY",
    baseURL: "https://api.x.ai/v1",
    defaultModel: "grok-4.7",
    serverSearch: true,
    stateOptions: true,
  },
  groq: {
    keyVar: "GROQ_API_KEY",
    baseURL: "https://api.groq.com/openai/v1",
    defaultModel: "openai/gpt-oss-120b",
    serverSearch: false,
    stateOptions: false,
  },
};

export function provider(): Provider {
  const value = (process.env.LLM_PROVIDER ?? "groq").trim().toLowerCase();
  if (value === "xai" || value === "groq") return value;
  throw new Error(`LLM_PROVIDER must be "xai" or "groq" (got "${value}").`);
}

export function providerConfig(): ProviderConfig {
  return PROVIDERS[provider()];
}

export function model(): string {
  return process.env.LLM_MODEL?.trim() || providerConfig().defaultModel;
}

export function hasApiKey(): boolean {
  return Boolean(process.env[providerConfig().keyVar]?.trim());
}

export function supportsServerSearch(): boolean {
  return providerConfig().serverSearch;
}

export function llmStatus() {
  let name: Provider | null = null;
  let error: string | null = null;
  try {
    name = provider();
  } catch (e) {
    error = e instanceof Error ? e.message : "Invalid LLM_PROVIDER";
  }
  return {
    provider: name,
    model: name ? model() : null,
    configured: name ? hasApiKey() : false,
    webSearch: name ? PROVIDERS[name].serverSearch : false,
    xSearch: name ? PROVIDERS[name].serverSearch : false,
    error,
    keyVariable: name ? PROVIDERS[name].keyVar : null,
  };
}

export function createClient() {
  const config = providerConfig();
  const apiKey = process.env[config.keyVar]?.trim();
  if (!apiKey) throw new Error(missingKeyMessage());
  return new OpenAI({ apiKey, baseURL: config.baseURL, timeout: 300_000 });
}
