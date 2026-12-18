import { NextResponse } from "next/server";
import { sendReminder } from "@/lib/server/reminder";

export const maxDuration = 60;

// Daily 10 PM IST Vercel schedule (vercel.json). Vercel sends "Authorization: Bearer $CRON_SECRET".
// This path skips the login check in proxy.ts, so the secret check here is the only guard.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const r = await sendReminder();
  return NextResponse.json({ ok: true, sent: r.sent });
}
