# §9.3 Running the agent (`src/lib/agent/run.ts`) — Grok / xAI version

> Drop-in replacement for §9.3. Verified against docs.x.ai on 27 Nov 2026. Items marked **(unverified)** were not confirmed in the docs. Check them before you rely on them.

- **SDK:** use the official `openai` npm package pointed at xAI. Do not use `@ai-sdk/xai`: its web-search tool has no `user_location` option, and xAI's docs say advanced mixed-tool patterns are "not yet supported in the Vercel AI SDK". In `src/lib/agent/client.ts` (`import "server-only"`):
  ```ts
  export const client = new OpenAI({ apiKey: process.env.XAI_API_KEY, baseURL: "https://api.x.ai/v1", timeout: 300_000 });
  export const MODEL = "grok-4.7";
  ```
- **API:** use the **Responses API** (`client.responses.create`). xAI marks Chat Completions as deprecated, and it cannot carry the model's encrypted reasoning between steps.
- **No runner exists.** The `openai` SDK's `runTools` helper only works with Chat Completions. Write a manual loop that runs **at most 12 iterations**.
- Send these parameters on every call:
  - `model: MODEL` (`"grok-4.7"`, xAI's current flagship: 500k context, $2 in / $6 out per 1M tokens)
  - `max_output_tokens: 16000`. This limits only the visible answer. Reasoning and tool-call tokens don't count toward it.
  - `reasoning: { effort: "medium" }`. Set it explicitly. If you leave it out, `grok-4.7` defaults to `"high"`.
  - `temperature: 0.7`, `top_p: 0.95`. xAI recommends setting both explicitly to these values.
  - `store: false`. Constituent data must not be kept on xAI for 30 days, which is the default retention when `store` is true. Because of this, never use `previous_response_id`.
  - `prompt_cache_key: <chatId>`. The Assistant page creates a UUID per chat and resets it on "New chat". The key routes every turn of a chat to the same server so the cached prefix is reused.
  - `parallel_tool_calls: true` (this is also the default)
  - `tool_choice: "auto"` (the default)
  - `tools`: the §9.2 function tools plus the web search server tool:
    ```ts
    { type: "web_search", user_location: { type: "approximate", country: "KE", city: "Kisumu", region: "Kisumu County", timezone: "Africa/Nairobi" } }
    ```
  - `input`: two system messages first, then the history:
    ```ts
    [ { role: "system", content: SYSTEM_PROMPT },                                   // byte-stable → cacheable prefix
      { role: "system", content: `Now (EAT): ${now} / Candidate: ${name} (${party}). Slogan: …` },
      ...history ]
    ```
- **Prompt caching.**
  - Caching is automatic and works on the prefix: whatever matches the start of an earlier request is reused. There is no `cache_control`.
  - Keep `SYSTEM_PROMPT` byte-stable, and keep it first.
  - Only ever append to the history. Never edit or reorder earlier messages.
  - To check that caching works, look at `usage.input_tokens_details.cached_tokens`. Above 0 means a cache hit.
- **Tools format.**
  - Define each §9.2 tool as `{ type: "function", name, description, parameters: z.toJSONSchema(schema) }`. `z.toJSONSchema` comes with zod v4, so `betaZodTool` and other helpers aren't needed.
  - The root of `parameters` must be an object. Anything else returns a 400.
  - xAI always enforces tool schemas strictly. Still re-check the arguments with `schema.parse(JSON.parse(item.arguments))` before running the tool.
- **Do NOT send:**
  - `reasoning: { effort: "none" }` (returns a 400 on grok-4.7; only grok-4.3 accepts it)
  - `presence_penalty`, `frequency_penalty` or `stop` (the Responses API ignores them; Chat Completions returns a 400)
  - `logprobs` / `top_logprobs` (ignored on grok-4.20 and newer)
  - `previous_response_id` (not compatible with `store: false`)
  - Anthropic-only fields: `cache_control`, `thinking`, `betas`, `fallbacks`, `output_config`, and `max_tokens` (the Responses API uses `max_output_tokens`)
  - Encrypted reasoning from a different xAI team or API key. It is silently ignored, and altered ciphertext returns a 400.
- **History.**
  - The browser sends the last 40 turns as `{role, text}`. Map them to `{ role, content: string }`.
  - Earlier turns' reasoning is not replayed, because the browser never holds the ciphertext. This is acceptable for a chat assistant.
  - **Within one run**, append **every** item in `response.output` to `input` unchanged before the next iteration. That includes `reasoning` items with `encrypted_content`, `function_call` items and server-tool call items. xAI says this "drastically improves" agent loops. `grok-4.7` always returns `encrypted_content`.
- **Loop:**
  ```
  for i in 0..11:
    res = await client.responses.create({...params, input})
    input.push(...res.output)
    for each item in res.output:
      "function_call"    → toolCalls.push({name, input: args}); run it (all calls together with Promise.all);
                           input.push({type:"function_call_output", call_id, output: JSON.stringify(result)})
      "web_search_call"  → toolCalls.push({name:"web_search", input: item.action ?? {}})
      "custom_tool_call" → toolCalls.push({name: item.name ?? "x_search", input: {}})   // xAI: X search arrives as custom_tool_call
    if no function_call in this response → stop (stopReason = res.status, e.g. "completed" or "incomplete")
  if the cap is reached → stopReason = "max_iterations"; text = last text + " (stopped after 12 steps — ask me to continue)"
  ```
  - Get the text from `res.output_text`. Tool errors go back to the model as `{error: message}` and are not thrown.
  - Server-side searches run on xAI's servers inside one response. xAI's `max_turns` limit is documented for the xAI SDK. Whether the REST Responses API accepts it is **(unverified)**, so don't send it. Instead, the 12-iteration cap bounds cost. Web search costs $5 per 1k calls.
- **Refusals and incomplete answers.**
  - xAI documents no `refusal` stop reason and no fallback beta. **(unverified)**: whether Grok emits OpenAI-style `{type:"refusal"}` content parts.
  - Handle it defensively. If any message content part has `type === "refusal"`, set `stopReason = "refusal"` and return: "I can't help with that one. Try reframing it around the issues and the candidate's record — e.g. water, jobs, markets, bursaries."
  - If `res.status === "incomplete"`, treat the answer as cut off and say so.
- **Response shape:** `{ text, toolCalls: [{name, input}], stopReason }`.
  - `stopReason` is one of `"completed" | "incomplete" | "refusal" | "max_iterations"`.
  - Optionally add `citations` from any `url_citation` annotations on `output_text` parts. The exact annotation shape is **(unverified)**.
- **Error mapping** (`src/lib/errors.ts`), most specific first. Use the `openai` package's error classes. In the `openai` SDK, `APIConnectionError` is a **subclass** of `APIError`, so check it **before** `APIError`. The original order in the spec would never reach it, in either SDK.
  - `AuthenticationError` → "API key missing or invalid (set XAI_API_KEY in .env.local)"
  - `RateLimitError` → "Rate limited, retry". xAI recommends retrying 429 and 5xx with exponential backoff. The SDK's default `maxRetries: 2` already does this.
  - `BadRequestError` → "Request rejected (400): <message>". This is usually a bad parameter or schema.
  - `APIConnectionTimeoutError` / `APIConnectionError` → "Could not reach API"
  - `APIError` → "API error <status>"
  - anything else → its message
  - Also: if `XAI_API_KEY` is unset, return the auth message **before** creating the client, so `/api/agent` answers with a JSON error and doesn't crash.

---

## Knock-on edits elsewhere in the spec

| § | Change |
|---|---|
| **1.6–1.7** | Replace with: "The owner has no API key. Full value comes through the **coding-agent CLI** path (Grok Build or Claude Code, below) using the same data as the web console. The web AI pages need `XAI_API_KEY`." Item 7 becomes: "Don't wire the web app to anyone's consumer Grok, X or Claude login. It uses an xAI **API key** only." The principle stays the same. I did not check xAI's consumer terms on this point. |
| **2** | AI pages "(need `XAI_API_KEY`)". Hosting line: "The agent loop runs inside the Next.js server as a manual tool loop on the xAI Responses API (`store: false`)." Keep the data note honest: prompts, including case data the model reads, are sent to xAI for inference. `store: false` stops the 30-day storage of responses. Rename the `.claude/` line to "`.claude/` (or `.grok/`) skills". |
| **3** | Replace `@anthropic-ai/sdk` with `openai` (v5+), so the install line is `npm install openai zod server-only`. In `.env.example`, `ANTHROPIC_API_KEY=` becomes `XAI_API_KEY=`. |
| **9.1** | The prompt text can stay. The "byte-stable" rule still matters, because xAI caching is prefix-based. The second system block becomes a second `system` message, not a content block. |
| **9.2** | Drop `betaZodTool`. Each tool is `{ zodSchema, run, def: {type:"function", name, description, parameters: z.toJSONSchema(zodSchema)} }`. The web search row becomes `{type:"web_search", user_location:{type:"approximate", country:"KE", city:"Kisumu", region:"Kisumu County", timezone:"Africa/Nairobi"}}`. xAI documents **no `max_uses`**, so the iteration cap stands in for it. Optional filters: `filters.allowed_domains` or `filters.excluded_domains`, max 5 each, and not both at once. Optional new row: `{type:"x_search", from_date:"YYYY-MM-DD"}`, read-only (see msaidizi-v2). |
| **9.4** | `client.responses.create` with `text: { format: { type: "json_schema", name: "studio_pack", schema: z.toJSONSchema(StudioPack), strict: true } }`, the same reasoning, `store`, `prompt_cache_key` and system messages as §9.3, then `StudioPack.parse(JSON.parse(res.output_text))`. `client.responses.parse` with `zodTextFormat` from `openai/helpers/zod` also appears in xAI's docs, but whether that helper supports zod v4 is **(unverified)**. Prefer the manual way. On a refusal part, empty text, `status:"incomplete"` or a zod failure, throw a friendly error. Note: xAI enforces `minItems` and `maxItems` but does **not** enforce `uniqueItems`. Word limits like "under 80 words" aren't in the schema, so check them in code if needed. |
| **10** | The CLI doesn't change. It's model-agnostic. |
| **11** | **Grok Build** (xAI's terminal agent, `grok`) is the subscription path. Per xAI's docs it is included with SuperGrok / X Premium+ (xAI's pricing page also lists Build under the newer Plus, Premium and higher tiers). It reads `.claude/skills/`, `CLAUDE.md` and `.claude/rules/` with no setup, and user-invocable skills show up as slash commands. So the six skills work **as they are**. You can also move them to `.grok/skills/` and the shared guide to `AGENTS.md`. **Differences:** (1) Grok Build **ignores `allowed-tools`** ("does not grant or restrict tools"), so the skill frontmatter no longer enforces the tool whitelist. (2) Whether Grok Build honours `.claude/settings.json` `permissions.deny` for `data/**` is **(unverified)**. Enforce it with a project `.grok/hooks/` pre-tool hook that blocks writes to `data/**` (project hooks need `/hooks-trust`), and keep the CLI as the only way to write. (3) `WebSearch` in `allowed-tools` is a Claude Code name. In Grok Build, just tell the skill to search the web. The owner can also keep Claude Code on her Claude Pro plan: the skills and CLI are the same for both agents. |
| **13** | "Without `XAI_API_KEY`, `/api/agent` returns a JSON error." "All six skills appear as slash commands in Grok Build (`/skills`) and in Claude Code." |
| **14** | README: "Pro-subscription path" becomes "Subscription path (Grok Build or Claude Code)". **Cost tip:** set `MODEL` to `grok-4.3` ($1.25 in / $2.50 out per 1M, 1M context; reasoning defaults to `"low"` and accepts `"none"`), or keep `grok-4.7` with `reasoning.effort: "low"`. Also set `prompt_cache_key` (cached input is $0.50 vs $2.00 per 1M on 4.7) and a spending limit in the xAI Console. The spending-limit feature itself is **(unverified)**. Note that search tools cost extra: web search is $5 per 1k calls, and X search is $5 per 1k posts plus $10 per 1k profiles fetched. |
