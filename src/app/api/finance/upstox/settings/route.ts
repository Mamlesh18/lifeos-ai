import { NextResponse } from "next/server";
import { fin } from "@/lib/finance/db";
import { encrypt } from "@/lib/finance/google";

// PUT { apiKey, apiSecret } -> save the Upstox app credentials (secret encrypted).
export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  const apiSecret = typeof body?.apiSecret === "string" ? body.apiSecret.trim() : "";
  if (!/^[\w-]{8,100}$/.test(apiKey) || !/^[\w-]{4,100}$/.test(apiSecret)) {
    return NextResponse.json({ error: "Paste the API key and API secret from your Upstox app." }, { status: 400 });
  }
  await (await fin()).meta.updateOne(
    { _id: "upstox" },
    { $set: { apiKey, apiSecret: encrypt(apiSecret), token: null, expires: null, lastError: null } },
    { upsert: true },
  );
  return NextResponse.json({ ok: true });
}

// DELETE -> disconnect: forget the token and saved credentials. Upstox holdings already pulled stay.
export async function DELETE() {
  await (await fin()).meta.updateOne({ _id: "upstox" }, { $set: { apiKey: null, apiSecret: null, token: null, expires: null } });
  return NextResponse.json({ ok: true });
}
