import { NextResponse } from "next/server";
import { fin } from "@/lib/finance/db";
import { cleanHolding, refreshNavs } from "@/lib/finance/investSync";

// POST { holdings: Holding[] } with source "cas": replaces every statement-imported holding
// (a newer statement supersedes the older one). Upstox and manual holdings are left alone.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const raw: unknown[] = Array.isArray(body?.holdings) ? body.holdings : [];
  const list = raw.map(cleanHolding);
  if (!list.length || list.some((h) => !h || h.source !== "cas")) {
    return NextResponse.json({ error: "Expected { holdings } with source 'cas'" }, { status: 400 });
  }
  const { holdings } = await fin();
  // Funds already tracked live via Upstox are skipped.
  const live = new Set((await holdings.find({ source: "upstox" }, { projection: { isin: 1 } }).toArray()).map((h) => h.isin));
  const upstoxOn = live.size > 0;
  const keep = list.filter((h) => !(h!.isin && live.has(h!.isin)) && !(upstoxOn && h!.platform === "Upstox"));
  await holdings.deleteMany({ source: "cas" });
  for (const h of keep) {
    const { id, ...rest } = h!;
    await holdings.updateOne({ _id: id }, { $set: rest }, { upsert: true });
  }
  const nav = await refreshNavs(true).catch((e) => ({ error: (e as Error).message }));
  return NextResponse.json({ ok: true, imported: keep.length, skipped: list.length - keep.length, nav });
}
