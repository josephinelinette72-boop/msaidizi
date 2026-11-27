import { connection } from "next/server";
import { NextResponse } from "next/server";
import { passwordMatches, SESSION_COOKIE, sessionToken } from "@/lib/auth";

export async function POST(request: Request) {
  await connection();
  const expected = process.env.CONSOLE_PASSWORD;
  if (!expected) {
    return NextResponse.json({ error: "Set CONSOLE_PASSWORD…" }, { status: 503 });
  }
  const password = await readPassword(request);
  if (!passwordMatches(password, expected)) {
    return NextResponse.json({ error: "Wrong password." }, { status: 401 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, await sessionToken(expected), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return response;
}

async function readPassword(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as { password?: unknown };
    return String(body.password ?? "");
  }
  const form = await request.formData();
  return String(form.get("password") ?? "");
}
