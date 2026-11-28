"use client";

import { useRef, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { AGENT_MODES, type AgentMode } from "@/lib/types";

interface ToolTrace {
  name: string;
  input?: unknown;
}

interface Proposal {
  proposalId: string;
  kind: string;
  preview: Record<string, unknown>;
  compliance?: { blocking: string[]; warnings: string[] };
  note?: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  toolCalls?: ToolTrace[];
  proposals?: Proposal[];
  citations?: { url: string; title?: string }[];
  mode?: AgentMode;
}

const STARTERS: { label: string; text: string; mode: AgentMode }[] = [
  { label: "Content", mode: "content", text: "Draft a Facebook post about [issue or ward]. Use only the verified facts and ingested news." },
  { label: "Service", mode: "service", text: "Log this issue: [describe the issue, the ward and where]." },
  { label: "Rapid response", mode: "rapid", text: "This claim is going around: [paste the claim]. Check it against the news and the verified facts, then draft a calm response." },
  { label: "Ops", mode: "ops", text: "Plan next week: ward walks, one Tumefanya post, and a Sunday Live." },
];

export default function AssistantPage() {
  const chatId = useRef("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<AgentMode>("auto");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function ensureChat() {
    if (!chatId.current) chatId.current = crypto.randomUUID();
    return chatId.current;
  }

  function newChat() {
    chatId.current = crypto.randomUUID();
    setMessages([]);
    setInput("");
    setError("");
  }

  async function send(text: string, nextMode = mode) {
    const draft = text.trim();
    if (!draft || pending) return;
    const previous = messages;
    const previousInput = input;
    const history = [...messages, { role: "user" as const, text: draft }].slice(-40).map((turn) => ({
      role: turn.role,
      text: turn.text,
    }));
    setMessages([...messages, { role: "user", text: draft }]);
    setInput("");
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chatId: ensureChat(), mode: nextMode, history }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Msaidizi could not answer");
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: body.text ?? "",
          toolCalls: body.toolCalls ?? [],
          proposals: body.proposals ?? [],
          citations: body.citations ?? [],
          mode: nextMode,
        },
      ]);
    } catch (err) {
      setMessages(previous);
      setInput(previousInput || draft);
      setError(err instanceof Error ? err.message : "Msaidizi could not answer");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-brand-900">Msaidizi</h1>
          <p className="text-sm text-stone-600">Looking things up can take a minute.</p>
        </div>
        <button type="button" className="btn-ghost" onClick={newChat}>
          New chat
        </button>
      </div>
      {messages.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {STARTERS.map((starter) => (
            <button
              key={starter.label}
              type="button"
              className="card text-left hover:border-brand-600"
              onClick={() => {
                setMode(starter.mode);
                void send(starter.text, starter.mode);
              }}
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">{starter.label}</p>
              <p className="mt-1 text-sm">{starter.text}</p>
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {messages.map((message, index) => (
            <article key={`${message.role}-${index}`} className={message.role === "user" ? "ml-8 card bg-brand-50" : "card"}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                  {message.role === "user" ? "Team" : "Msaidizi"}
                  {message.mode ? ` · ${message.mode}` : ""}
                </p>
                {message.role === "assistant" ? <CopyButton text={message.text} /> : null}
              </div>
              <p className="whitespace-pre-wrap text-sm leading-6">{message.text}</p>
              {message.toolCalls && message.toolCalls.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {message.toolCalls.map((call, callIndex) => (
                    <span key={`${call.name}-${callIndex}`} className="rounded-full bg-brand-100 px-2 py-1 text-xs text-brand-900">
                      {call.name}
                    </span>
                  ))}
                </div>
              ) : null}
              {message.citations?.map((citation) => (
                <a key={citation.url} href={citation.url} className="mt-2 block text-sm text-brand-700 underline" target="_blank" rel="noreferrer">
                  {citation.title || citation.url}
                </a>
              ))}
              {message.proposals?.map((proposal) => (
                <ProposalCard key={proposal.proposalId} proposal={proposal} />
              ))}
            </article>
          ))}
        </div>
      )}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <form
        className="card flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
        }}
      >
        <textarea
          className="input min-h-24"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask Msaidizi to draft, log, check or plan"
          disabled={pending}
        />
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-brand-900 px-2 py-1 text-xs font-semibold text-white">{mode}</span>
          <select className="input w-auto" value={mode} onChange={(event) => setMode(event.target.value as AgentMode)} disabled={pending}>
            {AGENT_MODES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <button className="btn" type="submit" disabled={pending || !input.trim()}>
            {pending ? "Looking things up…" : "Send"}
          </button>
        </div>
      </form>
    </div>
  );
}

function ProposalCard({ proposal }: { proposal: Proposal }) {
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState(proposal.preview);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const blocking = proposal.compliance?.blocking ?? [];
  const warnings = proposal.compliance?.warnings ?? [];

  async function confirm() {
    setError("");
    const response = await fetch("/api/agent/confirm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ proposalId: proposal.proposalId, edits: editing ? preview : undefined }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error ?? "Could not confirm");
      return;
    }
    setStatus(`Saved ${body.recordId}`);
  }

  async function discard() {
    await fetch("/api/agent/discard", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ proposalId: proposal.proposalId }),
    });
    setStatus("Discarded");
  }

  return (
    <div className="mt-3 rounded-lg border border-brand-100 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Proposal · {proposal.kind}</p>
      {proposal.note ? <p className="mt-1 text-sm text-amber-800">{proposal.note}</p> : null}
      {blocking.map((flag) => (
        <p key={flag} className="mt-1 text-sm text-red-700">
          {flag}
        </p>
      ))}
      {warnings.map((flag) => (
        <p key={flag} className="mt-1 text-sm text-amber-800">
          {flag}
        </p>
      ))}
      {editing ? (
        <textarea
          className="input mt-2 min-h-28 font-mono text-xs"
          value={JSON.stringify(preview, null, 2)}
          onChange={(event) => {
            try {
              setPreview(JSON.parse(event.target.value) as Record<string, unknown>);
              setError("");
            } catch {
              setError("Edit is not valid JSON yet");
            }
          }}
        />
      ) : (
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-xs text-stone-700">{JSON.stringify(preview, null, 2)}</pre>
      )}
      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
      {status ? <p className="mt-2 text-sm font-medium text-brand-800">{status}</p> : null}
      {!status ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={() => void confirm()}>
            Confirm
          </button>
          <button type="button" className="btn-ghost" onClick={() => setEditing((value) => !value)}>
            Edit
          </button>
          <button type="button" className="btn-ghost" onClick={() => void discard()}>
            Discard
          </button>
        </div>
      ) : null}
    </div>
  );
}
