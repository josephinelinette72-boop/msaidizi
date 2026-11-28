import "server-only";
import type { ResponseOutputItem, Tool } from "openai/resources/responses/responses";
import { createClient, hasApiKey, model, providerConfig, supportsServerSearch } from "@/lib/agent/client";
import { dynamicBlock, SYSTEM_PROMPT } from "@/lib/agent/prompt";
import { agentTools, toolMap, webSearchTool, xSearchTool } from "@/lib/agent/tools";
import { missingKeyMessage } from "@/lib/errors";
import type { AgentMode, ComplianceResult, StopReason } from "@/lib/types";

export const REFUSAL_MESSAGE =
  "I can't help with that one. Try reframing it around the issues and the candidate's record — e.g. water, jobs, markets, bursaries.";

export interface HistoryTurn {
  role: "user" | "assistant";
  text: string;
}

export interface ToolTrace {
  name: string;
  input: unknown;
}

export interface AgentResult {
  text: string;
  toolCalls: ToolTrace[];
  stopReason: StopReason;
  proposals: unknown[];
  citations: { url: string; title?: string }[];
  compliance: ComplianceResult[];
}

export async function runAgent(options: {
  chatId: string;
  mode?: AgentMode;
  history: HistoryTurn[];
}): Promise<AgentResult> {
  if (!hasApiKey()) throw new Error(missingKeyMessage());
  const client = createClient();
  const mode = options.mode ?? "auto";
  const history = options.history.slice(-40);
  const input: unknown[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "system", content: await dynamicBlock(mode) },
    ...history.map((turn) => ({ role: turn.role, content: turn.text })),
  ];
  const functionDefs = agentTools.map((tool) => tool.def);
  // web_search and x_search only exist on xAI. On other providers the agent keeps its function tools
  // (including search_news over the ingested news store) and the prompt says search is unavailable.
  let tools: Tool[] = supportsServerSearch() ? [...functionDefs, webSearchTool(), xSearchTool()] : [...functionDefs];
  const stateOptions = providerConfig().stateOptions;
  let searches = 0;
  const toolCalls: ToolTrace[] = [];
  const proposals: unknown[] = [];
  const compliance: ComplianceResult[] = [];
  const citations: { url: string; title?: string }[] = [];
  let text = "";
  let stopReason: StopReason = "completed";

  for (let i = 0; i < 12; i += 1) {
    const response = await client.responses.create({
      model: model(),
      input: input as never,
      tools,
      reasoning: { effort: mode === "rapid" ? "medium" : "low" },
      max_output_tokens: 16000,
      temperature: 0.7,
      top_p: 0.95,
      ...(stateOptions ? { store: false, prompt_cache_key: options.chatId } : {}),
      parallel_tool_calls: true,
      tool_choice: "auto",
    });
    const output = response.output ?? [];
    input.push(...output);
    if (response.output_text) text = response.output_text;
    citations.push(...collectCitations(output));
    if (hasRefusal(output)) {
      return {
        text: REFUSAL_MESSAGE,
        toolCalls,
        stopReason: "refusal",
        proposals,
        citations,
        compliance,
      };
    }
    for (const item of output) {
      if (item.type === "web_search_call") {
        searches += 1;
        toolCalls.push({ name: "web_search", input: item.action ?? {} });
      } else if (item.type === "custom_tool_call") {
        searches += 1;
        toolCalls.push({ name: item.name || "x_search", input: {} });
      }
    }
    if (searches >= 6) tools = [...functionDefs];
    const calls = output.filter((item) => item.type === "function_call");
    if (calls.length === 0) {
      stopReason = response.status === "completed" ? "completed" : "incomplete";
      if (stopReason === "incomplete") {
        text = `${text}\n\n(The answer was cut off before it finished.)`;
      }
      break;
    }
    const outputs = await Promise.all(
      calls.map((call) => executeCall(call, options.chatId, toolCalls, proposals, compliance)),
    );
    input.push(...outputs);
    if (i === 11) {
      stopReason = "max_iterations";
      text = `${text} (stopped after 12 steps — ask me to continue)`;
    }
  }

  return { text, toolCalls, stopReason, proposals, citations, compliance };
}

async function executeCall(
  call: Extract<ResponseOutputItem, { type: "function_call" }>,
  chatId: string,
  toolCalls: ToolTrace[],
  proposals: unknown[],
  compliance: ComplianceResult[],
) {
  const tool = toolMap.get(call.name);
  let traced = false;
  try {
    if (!tool) {
      toolCalls.push({ name: call.name, input: call.arguments });
      traced = true;
      return outputFor(call.call_id, { error: `Unknown tool ${call.name}` });
    }
    const parsed = tool.schema.parse(JSON.parse(call.arguments || "{}"));
    toolCalls.push({ name: call.name, input: parsed });
    traced = true;
    const result = await tool.run(parsed as never, chatId);
    remember(result, call.name, proposals, compliance);
    return outputFor(call.call_id, result);
  } catch (error) {
    if (!traced) toolCalls.push({ name: call.name, input: call.arguments });
    const message = error instanceof Error ? error.message : "Tool failed";
    return outputFor(call.call_id, { error: message });
  }
}

function outputFor(callId: string, result: unknown) {
  return { type: "function_call_output" as const, call_id: callId, output: JSON.stringify(result) };
}

function remember(result: unknown, name: string, proposals: unknown[], compliance: ComplianceResult[]) {
  if (!result || typeof result !== "object") return;
  const record = result as { proposalId?: string; compliance?: ComplianceResult; blocking?: string[]; warnings?: string[] };
  if (record.proposalId) proposals.push(result);
  if (record.compliance) compliance.push(record.compliance);
  if (name === "check_compliance" && Array.isArray(record.blocking) && Array.isArray(record.warnings)) {
    compliance.push({ blocking: record.blocking, warnings: record.warnings });
  }
}

function hasRefusal(output: ResponseOutputItem[]) {
  return output.some((item) => item.type === "message" && item.content.some((part) => part.type === "refusal"));
}

function collectCitations(output: ResponseOutputItem[]) {
  const citations: { url: string; title?: string }[] = [];
  for (const item of output) {
    if (item.type !== "message") continue;
    for (const part of item.content) {
      if (part.type !== "output_text") continue;
      for (const annotation of part.annotations ?? []) {
        if (annotation.type === "url_citation" && annotation.url) {
          citations.push({ url: annotation.url, title: annotation.title });
        }
      }
    }
  }
  return citations;
}
