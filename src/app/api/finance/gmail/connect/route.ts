import { NextResponse, type NextRequest } from "next/server";
import { appOrigin } from "@/lib/origin";
import { authUrl, oauthClients } from "@/lib/finance/google";

// /api/finance/gmail/connect?client=1 -> Google sign-in (read-only Gmail).
export function GET(request: NextRequest) {
  const index = Number(request.nextUrl.searchParams.get("client") ?? "1");
  if (!oauthClients().some((c) => c.index === index)) {
    return NextResponse.json({ error: `Google client ${index} is not configured` }, { status: 400 });
  }
  return NextResponse.redirect(authUrl(index, appOrigin(request), request.nextUrl.searchParams.get("send") === "1"));
}
