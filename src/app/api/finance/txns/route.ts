import { NextResponse, type NextRequest } from "next/server";
import { fin, toTxn, type TxnDoc } from "@/lib/finance/db";
import { CATEGORIES, merchantKey } from "@/lib/finance/types";

const MONTH = /^\d{4}-\d{2}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
const isCategory = (c: unknown): c is string => typeof c === "string" && (CATEGORIES as readonly string[]).includes(c);

// GET ?month=YYYY-MM or ?from=YYYY-MM-DD&to=YYYY-MM-DD -> transactions (newest first), plus known account names.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const month = sp.get("month");
  const from = sp.get("from");
  const to = sp.get("to");
  let range: { $gte: string; $lte: string };
  if (month && MONTH.test(month)) range = { $gte: `${month}-01`, $lte: `${month}-31` };
  else if (from && to && DAY.test(from) && DAY.test(to) && from <= to) range = { $gte: from, $lte: to };
  else return bad("month=YYYY-MM or from/to=YYYY-MM-DD required");
  const { txns } = await fin();
  const list = await txns.find({ day: range }).sort({ ts: -1 }).toArray();
  const accounts = (await txns.distinct("account")).sort();
  return NextResponse.json({ txns: list.map(toTxn), accounts });
}

// POST: add a manual transaction.
export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  if (!b) return bad("JSON body required");
  const amount = Number(b.amount);
  if (!(amount > 0) || amount > 1e9) return bad("amount must be positive");
  if (!DAY.test(b.day ?? "")) return bad("day must be YYYY-MM-DD");
  if (b.time && !TIME.test(b.time)) return bad("time must be HH:MM");
  if (b.direction !== "debit" && b.direction !== "credit") return bad("direction must be debit or credit");
  if (typeof b.merchant !== "string" || !b.merchant.trim()) return bad("description required");
  if (!isCategory(b.category)) return bad("unknown category");

  const id = `mn_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const doc: TxnDoc = {
    _id: id,
    source: "manual",
    account: String(b.account || "Cash").slice(0, 60),
    accountType: b.accountType === "card" ? "card" : "bank",
    direction: b.direction,
    amount: Math.round(amount * 100) / 100,
    ts: `${b.day}T${b.time || "12:00"}:00+05:30`,
    day: b.day,
    merchant: b.merchant.trim().slice(0, 120),
    mode: "MANUAL",
    info: "",
    category: b.category,
    note: String(b.note ?? "").slice(0, 500),
  };
  const { txns } = await fin();
  await txns.insertOne(doc);
  return NextResponse.json({ txn: toTxn(doc) });
}

// PATCH: edit fields. With { learn: true } and a category, remember it for this merchant
// and apply it to this merchant's other uncategorized transactions.
export async function PATCH(request: Request) {
  const b = await request.json().catch(() => null);
  if (!b?.id || typeof b.id !== "string") return bad("id required");
  const { txns, rules } = await fin();
  const cur = await txns.findOne({ _id: b.id });
  if (!cur) return NextResponse.json({ error: "not found" }, { status: 404 });

  const set: Partial<TxnDoc> = {};
  if (b.category !== undefined) {
    if (!isCategory(b.category)) return bad("unknown category");
    set.category = b.category;
  }
  if (typeof b.note === "string") set.note = b.note.slice(0, 500);
  if (typeof b.merchant === "string" && b.merchant.trim()) set.merchant = b.merchant.trim().slice(0, 120);
  if (typeof b.hidden === "boolean") set.hidden = b.hidden;
  // Amount is editable for manual entries and for foreign-currency alerts (to enter the INR charged).
  if (b.amount !== undefined && (cur.source === "manual" || cur.currency)) {
    const a = Number(b.amount);
    if (!(a > 0)) return bad("amount must be positive");
    set.amount = Math.round(a * 100) / 100;
  }
  if (cur.source === "manual") {
    if (b.day !== undefined) {
      if (!DAY.test(b.day)) return bad("day must be YYYY-MM-DD");
      set.day = b.day;
      set.ts = `${b.day}T${cur.ts.slice(11, 16)}:00+05:30`;
    }
    if (b.direction === "debit" || b.direction === "credit") set.direction = b.direction;
    if (typeof b.account === "string" && b.account.trim()) set.account = b.account.trim().slice(0, 60);
  }
  await txns.updateOne({ _id: b.id }, { $set: set });

  let applied = 0;
  if (b.learn && set.category) {
    const key = merchantKey(set.merchant ?? cur.merchant);
    if (key) {
      await rules.updateOne({ _id: key }, { $set: { category: set.category } }, { upsert: true });
      const others = await txns.find({ category: "Uncategorized", _id: { $ne: b.id } }).toArray();
      const ids = others.filter((t) => merchantKey(t.merchant) === key).map((t) => t._id);
      if (ids.length) applied = (await txns.updateMany({ _id: { $in: ids } }, { $set: { category: set.category } })).modifiedCount;
    }
  }
  const updated = await txns.findOne({ _id: b.id });
  return NextResponse.json({ txn: toTxn(updated!), applied });
}

// DELETE ?id=... removes a manual transaction; synced ones are hidden instead (so a re-sync can't bring them back).
export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return bad("id required");
  const { txns } = await fin();
  if (id.startsWith("mn_")) await txns.deleteOne({ _id: id });
  else await txns.updateOne({ _id: id }, { $set: { hidden: true } });
  return NextResponse.json({ ok: true });
}
