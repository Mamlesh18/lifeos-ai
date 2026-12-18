import { NextResponse } from "next/server";
import { fin } from "@/lib/finance/db";
import { reminderSettings, sendReminder } from "@/lib/server/reminder";

export async function GET() {
  return NextResponse.json(await reminderSettings());
}

/** Body: { enabled?: boolean, from?: string } */
export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const s = await reminderSettings();
  const set: { enabled?: boolean; from?: string } = {};
  if (typeof body?.enabled === "boolean") set.enabled = body.enabled;
  if (typeof body?.from === "string") {
    if (!s.accounts.some((a) => a.email === body.from && a.canSend)) {
      return NextResponse.json({ error: "That Gmail hasn't allowed sending yet." }, { status: 400 });
    }
    set.from = body.from;
  }
  const { meta } = await fin();
  await meta.updateOne({ _id: "reminder" }, { $set: set }, { upsert: true });
  return NextResponse.json(await reminderSettings());
}

/** Send today's reminder now (test). */
export async function POST() {
  const r = await sendReminder({ force: true });
  return NextResponse.json(r, { status: r.sent ? 200 : 400 });
}
