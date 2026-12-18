import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

// Everything requires login except the login page/API and PWA assets.
// /api/finance/cron + /api/reminder (Vercel scheduler), /api/finance/sms (phone) and /api/mcp/<secret>
// (Claude connector) check their own secrets.
const PUBLIC = ["/login", "/api/auth/login", "/api/finance/cron", "/api/finance/sms", "/api/reminder"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC.includes(pathname) || pathname.startsWith("/api/mcp/")) return NextResponse.next();

  if (await verifySession(request.cookies.get(SESSION_COOKIE)?.value)) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL("/login", request.url);
  if (pathname !== "/") url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icons/|apple-icon.png).*)",
  ],
};
