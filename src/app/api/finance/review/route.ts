import { NextResponse } from "next/server";
import { fin } from "@/lib/finance/db";

// PATCH { id, status: "ignored" | "done" } closes an email in the "Needs review" list.
export async function PATCH(request: Request) {
  const b = await request.json().catch(() => null);
  if (!b?.id || (b.status !== "ignored" && b.status !== "done")) {
    return NextResponse.json({ error: "id and status (ignored|done) required" }, { status: 400 });
  }
  const { review } = await fin();
  await review.updateOne({ _id: String(b.id) }, { $set: { status: b.status } });
  return NextResponse.json({ ok: true });
}
