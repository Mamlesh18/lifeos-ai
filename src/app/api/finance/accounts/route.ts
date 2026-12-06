import { NextResponse, type NextRequest } from "next/server";
import { fin } from "@/lib/finance/db";
import { decrypt, oauthClients, revoke } from "@/lib/finance/google";
import { decodeEntities } from "@/lib/finance/parse";

// Connected Gmail accounts (never the tokens), configured clients, and emails needing review.
export async function GET() {
  const { accounts, review } = await fin();
  const list = await accounts.find({}, { projection: { refreshToken: 0 } }).toArray();
  const open = await review.find({ status: "open" }).sort({ received: -1 }).limit(50).toArray();
  return NextResponse.json({
    clients: oauthClients().map((c) => c.index),
    accounts: list.map(({ _id, ...a }) => ({ email: _id, ...a })),
    review: open.map(({ _id, ...r }) => ({ id: _id, ...r, snippet: decodeEntities(r.snippet) })),
  });
}

// DELETE ?email=... disconnects that Gmail and revokes access. Its transactions stay.
export async function DELETE(request: NextRequest) {
  const email = request.nextUrl.searchParams.get("email");
  if (!email) return NextResponse.json({ error: "email required" }, { status: 400 });
  const { accounts } = await fin();
  const acc = await accounts.findOne({ _id: email });
  if (acc) {
    try {
      await revoke(decrypt(acc.refreshToken));
    } catch {
      // Already revoked or undecryptable: removing it is still right.
    }
    await accounts.deleteOne({ _id: email });
  }
  return NextResponse.json({ ok: true });
}
