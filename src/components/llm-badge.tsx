"use client";

import { useEffect, useState } from "react";

interface Status {
  provider: string | null;
  model: string | null;
  configured: boolean;
  webSearch: boolean;
  error: string | null;
  keyVariable: string | null;
}

export function LlmBadge() {
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/outreach/llm", { cache: "no-store" })
      .then((response) => response.json() as Promise<Status>)
      .then((body) => alive && setStatus(body))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  if (!status) return null;
  if (status.error) return <p className="text-xs text-red-700">{status.error}</p>;
  return (
    <p className="text-xs text-stone-600">
      AI: <strong>{status.provider}</strong> · {status.model} ·{" "}
      {status.configured ? "key set" : <span className="text-amber-800">no key ({status.keyVariable} missing)</span>}
      {!status.webSearch ? " · web and X search off on this provider (news store is used instead)" : ""}
    </p>
  );
}
