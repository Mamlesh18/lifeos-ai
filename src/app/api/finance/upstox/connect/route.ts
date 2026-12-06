import { NextResponse, type NextRequest } from "next/server";
import { makeState } from "@/lib/finance/google";
import { upstoxAuthUrl, upstoxConfigured } from "@/lib/finance/invest";

// /api/finance/upstox/connect -> Upstox login (the token it gives lasts until 3:30 AM IST).
export function GET(request: NextRequest) {
  if (!upstoxConfigured()) return NextResponse.json({ error: "UPSTOX_API_KEY / UPSTOX_API_SECRET are not set" }, { status: 400 });
  return NextResponse.redirect(upstoxAuthUrl(request.nextUrl.origin, makeState(0)));
}
