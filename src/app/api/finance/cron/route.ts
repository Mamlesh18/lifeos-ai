import { NextResponse } from "next/server";
import { syncAll } from "@/lib/finance/sync";

export const maxDuration = 300;

// Hourly Vercel schedule. Vercel sends "Authorization: Bearer $CRON_SECRET".
// This path skips the login check in proxy.ts, so the secret check here is the only guard.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const results = await syncAll();
  return NextResponse.json({ ok: true, results: results.map((r) => ({ ok: r.ok, added: r.added, more: r.more })) });
}
