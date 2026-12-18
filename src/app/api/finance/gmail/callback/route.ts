import { NextResponse, type NextRequest } from "next/server";
import { appOrigin } from "@/lib/origin";
import { fin } from "@/lib/finance/db";
import { SEND_SCOPE, encrypt, exchangeCode, profile, readState } from "@/lib/finance/google";

// Google redirects here after consent: store the (encrypted) refresh token for this Gmail.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = appOrigin(request);
  const back = (q: string) => NextResponse.redirect(`${origin}/finance/accounts?${q}`);

  if (searchParams.get("error")) return back(`error=${encodeURIComponent(searchParams.get("error")!)}`);
  const state = readState(searchParams.get("state"));
  const code = searchParams.get("code");
  if (!state || !code) return back("error=invalid_request");

  try {
    const tokens = await exchangeCode(state.clientIndex, code, origin);
    if (!tokens.refresh_token) return back("error=no_refresh_token");
    const { emailAddress } = await profile(tokens.access_token);
    const { accounts } = await fin();
    await accounts.updateOne(
      { _id: emailAddress },
      {
        $set: { client: state.clientIndex, refreshToken: encrypt(tokens.refresh_token), canSend: (tokens.scope ?? "").includes(SEND_SCOPE), lastError: null },
        $setOnInsert: { connectedAt: new Date(), lastSyncAt: null, lastResult: null },
      },
      { upsert: true },
    );
    return back(`connected=${encodeURIComponent(emailAddress)}`);
  } catch (err) {
    console.error("Gmail connect failed:", (err as Error).message);
    return back("error=connect_failed");
  }
}
