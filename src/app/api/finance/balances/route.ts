import { NextResponse } from "next/server";
import { fin } from "@/lib/finance/db";
import type { BalanceDoc } from "@/lib/finance/db";
import { istOf } from "@/lib/finance/parse";

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * GET: each account's current balance = the balance you entered (at asOf)
 * moved by every non-hidden transaction after that moment.
 *   bank: balance + credits - debits
 *   card: outstanding + spends - payments; available = limit - outstanding
 */
export async function GET() {
  const { balances, txns } = await fin();
  const docs = await balances.find().toArray();
  const out = [];
  for (const b of docs) {
    const after = await txns.find({ account: b._id, ts: { $gt: b.asOf }, hidden: { $ne: true } }).toArray();
    let credits = 0;
    let debits = 0;
    let unpriced = 0; // foreign-currency spends with no INR amount yet
    for (const t of after) {
      if (t.currency && !t.amount) unpriced++;
      if (t.direction === "credit") credits += t.amount;
      else debits += t.amount;
    }
    const isCard = b.type === "card";
    const current = isCard ? b.balance + debits - credits : b.balance + credits - debits;
    out.push({
      account: b._id,
      type: b.type,
      entered: b.balance,
      asOf: b.asOf,
      limit: b.limit ?? null,
      current: round2(current),
      available: isCard && b.limit ? round2(b.limit - current) : null,
      changes: after.length,
      unpriced,
    });
  }
  const known = (await txns.distinct("account")).filter((a) => !docs.some((d) => d._id === a));
  return NextResponse.json({ balances: out, withoutBalance: known.sort() });
}

/** PUT { account, type, balance, limit? }: "this is my balance right now". For cards, balance = amount owed. */
export async function PUT(request: Request) {
  const b = await request.json().catch(() => null);
  const account = typeof b?.account === "string" ? b.account.trim().slice(0, 60) : "";
  const balance = Number(b?.balance);
  const limit = b?.limit === null || b?.limit === undefined || b?.limit === "" ? undefined : Number(b.limit);
  if (!account || !Number.isFinite(balance) || (b.type !== "bank" && b.type !== "card")) {
    return NextResponse.json({ error: "account, type (bank|card) and balance required" }, { status: 400 });
  }
  if (limit !== undefined && !(limit > 0)) return NextResponse.json({ error: "limit must be positive" }, { status: 400 });
  const { balances } = await fin();
  const doc: Omit<BalanceDoc, "_id"> = {
    type: b.type,
    balance: round2(balance),
    asOf: istOf(new Date()).ts, // same "+05:30" format as transaction ts, so they compare as strings
    ...(limit !== undefined ? { limit: round2(limit) } : {}),
  };
  await balances.replaceOne({ _id: account }, doc, { upsert: true });
  return NextResponse.json({ ok: true });
}

/** DELETE { account } stops tracking that account's balance. */
export async function DELETE(request: Request) {
  const b = await request.json().catch(() => null);
  if (typeof b?.account !== "string") return NextResponse.json({ error: "account required" }, { status: 400 });
  const { balances } = await fin();
  await balances.deleteOne({ _id: b.account });
  return NextResponse.json({ ok: true });
}
