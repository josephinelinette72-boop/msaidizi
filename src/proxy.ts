import { timingSafeEqual } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, sessionToken } from "@/lib/auth";

export async function proxy(request: NextRequest) {
  const password = process.env.CONSOLE_PASSWORD;
  if (!password) {
    if (process.env.NODE_ENV === "production") {
      return new NextResponse("Set CONSOLE_PASSWORD…", { status: 503 });
    }
    return NextResponse.next();
  }
  const expected = await sessionToken(password);
  const cookie = request.cookies.get(SESSION_COOKIE)?.value;
  if (sameToken(cookie, expected)) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

function sameToken(cookie: string | undefined, expected: string) {
  if (!cookie) return false;
  const left = Buffer.from(cookie);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export const config = {
  matcher: ["/((?!login|api/login|api/n8n|media/|_next/static|_next/image|favicon.ico).*)"],
};
