import { NextResponse } from "next/server";
import { refreshNavs, syncUpstox } from "@/lib/finance/investSync";

export const maxDuration = 60;

// POST -> re-price funds from AMFI now and pull Upstox holdings (if logged in today).
export async function POST() {
  const [nav, upstox] = await Promise.all([refreshNavs(true).catch((e) => ({ error: (e as Error).message })), syncUpstox()]);
  return NextResponse.json({ nav, upstox });
}
