import { NextResponse, type NextRequest } from "next/server";
import { appOrigin } from "@/lib/origin";
import { fin } from "@/lib/finance/db";
import { cleanHolding, refreshNavs, toHolding, upstoxCreds } from "@/lib/finance/investSync";

export const maxDuration = 60;

// GET -> { holdings, upstox: {configured, connected, expires, lastSyncAt, lastError}, navAt }
// Mutual fund / ETF NAVs are refreshed from AMFI here at most every 6 hours.
export async function GET(request: NextRequest) {
  let navError: string | null = null;
  await refreshNavs().catch((e) => void (navError = (e as Error).message));
  const { holdings, meta } = await fin();
  const [list, up, inv] = await Promise.all([holdings.find({}).toArray(), meta.findOne({ _id: "upstox" }), meta.findOne({ _id: "investments" })]);
  return NextResponse.json({
    holdings: list.map(toHolding),
    upstox: {
      configured: Boolean(await upstoxCreds().catch(() => null)),
      redirectUrl: `${appOrigin(request)}/api/finance/upstox/callback`,
      connected: Boolean(up?.token && up.expires && up.expires > new Date()),
      expires: up?.expires ?? null,
      lastSyncAt: up?.lastSyncAt ?? null,
      lastError: up?.lastError ?? null,
    },
    navAt: inv?.navAt ?? null,
    statementAsOf: inv?.statementAsOf ?? null,
    navError,
  });
}

// PUT { holding } -> add or edit one holding
export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const h = cleanHolding(body?.holding);
  if (!h) return NextResponse.json({ error: "Bad holding" }, { status: 400 });
  const { id, ...rest } = h;
  const { holdings } = await fin();
  const prev = await holdings.findOne({ _id: id });
  // A hand-corrected cost on a statement/Upstox holding is remembered across later imports.
  const costEdited = prev && prev.source !== "manual" && (prev.costEdited || (prev.invested ?? null) !== (rest.invested ?? null));
  await holdings.updateOne({ _id: id }, { $set: { ...rest, ...(costEdited ? { costEdited: true } : {}) } }, { upsert: true });
  return NextResponse.json({ ok: true });
}

// DELETE ?id=...
export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!/^[a-z0-9]{1,40}$/.test(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  await (await fin()).holdings.deleteOne({ _id: id });
  return NextResponse.json({ ok: true });
}
