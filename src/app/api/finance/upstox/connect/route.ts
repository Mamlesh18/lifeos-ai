import { NextResponse, type NextRequest } from "next/server";
import { appOrigin } from "@/lib/origin";
import { makeState } from "@/lib/finance/google";
import { upstoxAuthUrl } from "@/lib/finance/invest";
import { upstoxCreds } from "@/lib/finance/investSync";

// /api/finance/upstox/connect -> Upstox login (the token it gives lasts until 3:30 AM IST).
export async function GET(request: NextRequest) {
  const creds = await upstoxCreds();
  if (!creds) return NextResponse.redirect(`${appOrigin(request)}/finance/investments?upstox=nocreds`);
  return NextResponse.redirect(upstoxAuthUrl(creds, appOrigin(request), makeState(0)));
}
