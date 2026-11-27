import { timingSafeEqual } from "crypto";

export const SESSION_COOKIE = "kc_console";

export async function sessionToken(password: string): Promise<string> {
  const data = new TextEncoder().encode(`kisumu-central-console:${password}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function passwordMatches(input: string, expected: string): boolean {
  const left = Buffer.from(input);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
