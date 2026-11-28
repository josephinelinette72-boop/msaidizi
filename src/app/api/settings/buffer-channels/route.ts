import { connection } from "next/server";

const QUERY_ORGS = "query { account { organizations { id name } } }";
const QUERY_CHANNELS = "query Channels($organizationId: OrganizationId!) { channels(input: { organizationId: $organizationId }) { id name service } }";

async function buffer<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const response = await fetch("https://api.buffer.com", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.BUFFER_API_KEY?.trim()}` },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await response.json().catch(() => ({}))) as { data?: T; errors?: { message: string }[] };
  if (!response.ok || !body.data) throw new Error(body.errors?.map((e) => e.message).join("; ") || `HTTP ${response.status}`);
  return body.data;
}

/** Read-only: lists the Buffer channels so the right Facebook Page can be picked. Never creates or changes anything. */
export async function GET() {
  await connection();
  if (!process.env.BUFFER_API_KEY?.trim()) return Response.json({ error: "Buffer lookup is not set up on this console. Paste the channel id instead." }, { status: 503 });
  try {
    const { account } = await buffer<{ account: { organizations: { id: string; name: string }[] } }>(QUERY_ORGS);
    const channels: { id: string; name: string; service: string; organization: string }[] = [];
    for (const org of account.organizations) {
      const data = await buffer<{ channels: { id: string; name: string; service: string }[] }>(QUERY_CHANNELS, { organizationId: org.id });
      for (const channel of data.channels) channels.push({ ...channel, organization: org.name });
    }
    return Response.json({ channels });
  } catch (error) {
    console.error(`[buffer] channel lookup failed: ${error instanceof Error ? error.message : String(error)}`);
    return Response.json({ error: "Buffer could not be reached right now. Try again shortly or paste the channel id." }, { status: 502 });
  }
}
