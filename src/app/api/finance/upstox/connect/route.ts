import { NextResponse, type NextRequest } from "next/server";
import { makeState } from "@/lib/finance/google";
import { upstoxAuthUrl } from "@/lib/finance/invest";
import { upstoxCreds } from "@/lib/finance/investSync";

// /api/finance/upstox/connect -> Upstox login (the token it gives lasts until 3:30 AM IST).
export async function GET(request: NextRequest) {
  const creds = await upstoxCreds();
  if (!creds) return NextResponse.redirect(`${request.nextUrl.origin}/finance/investments?upstox=nocreds`);
  return NextResponse.redirect(upstoxAuthUrl(creds, request.nextUrl.origin, makeState(0)));
}
