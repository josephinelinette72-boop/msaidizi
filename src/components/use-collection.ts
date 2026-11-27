"use client";

import { useCallback, useEffect, useState } from "react";

async function readError(response: Response) {
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  return body.error ?? "Request failed";
}

export function useCollection<T extends { id: string }>(name: string) {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/data/${name}`, { cache: "no-store" });
    if (!response.ok) throw new Error(await readError(response));
    const body = (await response.json()) as { items: T[] };
    setItems(body.items);
    setError(null);
    return body.items;
  }, [name]);

  useEffect(() => {
    let alive = true;
    fetch(`/api/data/${name}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(await readError(response));
        return (await response.json()) as { items: T[] };
      })
      .then((body) => {
        if (!alive) return;
        setItems(body.items);
        setError(null);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : "Could not load records");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [name]);

  async function create(input: unknown) {
    const response = await fetch(`/api/data/${name}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!response.ok) throw new Error(await readError(response));
    const body = (await response.json()) as { item: T };
    await refresh();
    return body.item;
  }

  async function update(id: string, patch: Record<string, unknown>) {
    const response = await fetch(`/api/data/${name}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, ...patch }),
    });
    if (!response.ok) throw new Error(await readError(response));
    const body = (await response.json()) as { item: T };
    await refresh();
    return body.item;
  }

  async function remove(id: string) {
    const response = await fetch(`/api/data/${name}?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!response.ok) throw new Error(await readError(response));
    await refresh();
  }

  return { items, loading, error, refresh, create, update, remove };
}
