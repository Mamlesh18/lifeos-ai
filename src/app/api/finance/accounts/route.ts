import { NextResponse, type NextRequest } from "next/server";
import { fin } from "@/lib/finance/db";
import { CALLBACK_PATH, decrypt, oauthClients, revoke } from "@/lib/finance/google";
import { appOrigin } from "@/lib/origin";
import { decodeEntities } from "@/lib/finance/parse";

// Connected Gmail accounts (never the tokens), configured clients, and emails needing review.
export async function GET(request: NextRequest) {
  const { accounts, review } = await fin();
  const list = await accounts.find({}, { projection: { refreshToken: 0 } }).toArray();
  const open = await review.find({ status: "open" }).sort({ received: -1 }).limit(50).toArray();
  return NextResponse.json({
    clients: oauthClients().map((c) => c.index),
    redirectUri: appOrigin(request) + CALLBACK_PATH,
    // Only shown to you when logged in; anyone with this URL can read and edit your data via MCP.
    mcpUrl: process.env.MCP_SECRET && process.env.MCP_SECRET.length >= 16 ? `${appOrigin(request)}/api/mcp/${process.env.MCP_SECRET}` : null,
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
