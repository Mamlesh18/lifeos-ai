import { NextResponse, type NextRequest } from "next/server";
import { appOrigin } from "@/lib/origin";
import { fin } from "@/lib/finance/db";
import { encrypt, readState } from "@/lib/finance/google";
import { upstoxExchange, upstoxExpiry } from "@/lib/finance/invest";
import { syncUpstox, upstoxCreds } from "@/lib/finance/investSync";

export const maxDuration = 60;

// Upstox redirects here after login: keep the day's token (encrypted), then pull holdings.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = appOrigin(request);
  const back = (q: string) => NextResponse.redirect(`${origin}/finance/investments?${q}`);
  const state = readState(searchParams.get("state"));
  const code = searchParams.get("code");
  if (!state || state.clientIndex !== 0 || !code) return back("upstox=invalid");
  try {
    const creds = await upstoxCreds();
    if (!creds) return back("upstox=nocreds");
    const token = await upstoxExchange(creds, code, origin);
    await (await fin()).meta.updateOne({ _id: "upstox" }, { $set: { token: encrypt(token), expires: upstoxExpiry(), lastError: null } }, { upsert: true });
    const r = await syncUpstox();
    return back(r.status === "ok" ? `upstox=ok&count=${r.count}` : "upstox=failed");
  } catch (e) {
    console.error("Upstox connect failed:", (e as Error).message);
    return back("upstox=failed");
  }
}
