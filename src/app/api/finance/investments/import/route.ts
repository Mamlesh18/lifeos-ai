import { NextResponse } from "next/server";
import { cleanHolding, importStatement } from "@/lib/finance/investSync";

// POST { asOf, statementTotal?, holdings: Holding[] } (source "cas"): replaces the previously
// imported statement. Upstox and manual holdings are left alone; hand-corrected costs are kept.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const raw: unknown[] = Array.isArray(body?.holdings) ? body.holdings : [];
  const list = raw.map(cleanHolding);
  if (!list.length || list.some((h) => !h || h.source !== "cas")) {
    return NextResponse.json({ error: "Expected { holdings } with source 'cas'" }, { status: 400 });
  }
  const asOf = typeof body?.asOf === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.asOf) ? body.asOf : list[0]!.asOf;
  const total = typeof body?.statementTotal === "number" ? body.statementTotal : null;
  const r = await importStatement(list as NonNullable<(typeof list)[number]>[], asOf, total);
  return NextResponse.json({ ok: true, ...r });
}
