import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { fin } from "@/lib/finance/db";
import { categoryFor, findTwin } from "@/lib/finance/ingest";
import { looksLikeTransaction } from "@/lib/finance/parse";
import { parseSms } from "@/lib/finance/sms";

// Your phone forwards each bank SMS here (Android "SMS Forwarder" app or an iPhone Shortcuts automation).
// Not behind the login cookie: it checks SMS_SECRET itself, from "Authorization: Bearer ..." or ?key=...
// Body: JSON { text, from?, received? } (also accepts message/body/msg, sender/phone, time/timestamp)
// or plain text. Sending the same SMS twice is harmless.

function authorised(request: NextRequest) {
  const secret = process.env.SMS_SECRET;
  if (!secret) return false;
  const given =
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? request.nextUrl.searchParams.get("key") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

const pick = (o: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number") return String(v);
  }
  return "";
};

function receivedAt(raw: string) {
  if (!raw) return new Date();
  const n = Number(raw);
  const d = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(raw);
  // Ignore nonsense times (bad template, wrong clock): keep "now".
  return isNaN(d.getTime()) || Math.abs(d.getTime() - Date.now()) > 7 * 86_400_000 ? new Date() : d;
}

export async function POST(request: NextRequest) {
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const raw = await request.text();
  let body: Record<string, unknown> = {};
  try {
    const j = JSON.parse(raw);
    if (j && typeof j === "object") body = j;
  } catch {
    body = { text: raw };
  }
  const text = pick(body, ["text", "message", "body", "msg", "content", "sms"]).slice(0, 2000);
  const from = pick(body, ["from", "sender", "phone", "address", "number"]).slice(0, 60) || "SMS";
  const received = receivedAt(pick(body, ["received", "time", "timestamp", "date", "sentStamp", "receivedStamp"]));
  if (!text) return NextResponse.json({ error: "text required" }, { status: 400 });

  const hash = createHash("sha256").update(text).digest("hex").slice(0, 24);
  const { txns, rules, review } = await fin();
  const p = parseSms(text, from, received);

  if (!p) {
    const isTxn = looksLikeTransaction({ from, subject: "", text, received });
    if (isTxn) {
      await review.updateOne(
        { _id: `sms_${hash}` },
        { $setOnInsert: { email: "sms", from, subject: `SMS from ${from}`, snippet: text.slice(0, 300), received, status: "open" } },
        { upsert: true },
      );
    }
    return NextResponse.json({ ok: true, result: isTxn ? "needs review" : "not a transaction" });
  }

  const id = `sms_${hash}`;
  if (await txns.findOne({ _id: id }, { projection: { _id: 1 } })) return NextResponse.json({ ok: true, result: "already saved" });
  const twin = await findTwin(txns, p, "sms");
  if (twin) return NextResponse.json({ ok: true, result: "already saved from email", id: twin._id });

  const ruleMap = new Map((await rules.find().toArray()).map((r) => [r._id, r.category]));
  const { kind, ...fields } = p;
  void kind; // only used for categorising
  await txns.updateOne(
    { _id: id },
    { $setOnInsert: { ...fields, source: "sms", category: categoryFor(p, ruleMap), note: "" } },
    { upsert: true },
  );
  return NextResponse.json({ ok: true, result: "saved", account: p.account, amount: p.amount, direction: p.direction });
}
